/**
 * @bundsh/git: unified Git plugin combining Settings > Git (identity, folder profiles, SSH keys,
 * multi-source tokens, common Git settings), safe Git worktrees (`retainOnArchive: true`, on by default),
 * and GitHub, GitLab & Gitea forge integration (off by default, live toggle in Settings > Git).
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ForgeProvider, ForgeRegistrationHandle } from '@deepseek-ai/dsh-experimental-forge/types'
import * as worktreeTools from '@deepseek-ai/dsh-experimental-tool-worktree'
import z from '@deepseek-ai/schemastery'
import { Bot, type Credentials } from './bot.ts'
import { GitAuthManager, localCliHosts, type GitAuthService } from './auth.ts'
import { eventReader, type EventSource } from './events.ts'
import { readEffective, readFile, RefusedError, repositoryFile, userFile, write } from './git-config.ts'
import { gtRunner, type GitAuthLookup } from './gitea/gt.ts'
import { giteaProvider } from './gitea/provider.ts'
import { deleteProfile, keepProfilesLast, listProfiles, profilesFolder, saveProfile } from './profiles.ts'
import { Requests, type Changes } from './requests.ts'
import { programs, type Programs } from './run.ts'
import {
  AUTH_ENV_ROUTE, AUTH_LOGOUT_ROUTE, AUTH_PAT_ROUTE, AUTH_STATUS_ROUTE, CONFIG_ROUTE, FORGE_HOST, HOSTS_ROUTE,
  KEY_ROUTE, KEYS, PROFILE_DELETE_ROUTE, PROFILE_SAVE_ROUTE, PROGRAMS, PROGRAMS_ROUTE, served, STATE_ROUTE,
  TEST_ROUTE, TOKEN_ROUTE,
  type AuthSummaryEntry, type Changes as GitChanges, type ForgeKind, type HostKey, type Hosts,
  type Installed, type ProgramsResponse, type SavedAccount, type State, type TokenMode, type Values,
} from './shared.ts'
import { allKeys, createKey, hosts as sshHosts, keys as sshKeys, saveHosts, test as testSsh } from './ssh.ts'
import { importEnvToken, signIn, signOut, storeOf } from './token.ts'
import { registerTools } from './tools.ts'

export const name = 'bundsh-git'
export const inject = ['loader']

/** The part of the engine's loader that we use. */
interface Loader {
  create(entry: { name: string; config?: unknown }): Promise<string>
  resolve(id: string): { fiber?: unknown; update(options: { config: unknown }): Promise<void> }
  remove(id: string): void
  store: Record<string, unknown>
}

interface Services {
  connection: { fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void } }
  forge: { register(provider: ForgeProvider): ForgeRegistrationHandle } & EventSource
  subprocess: { trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>> }
}

interface Registry {
  list?(): Iterable<{ defaultEnvironmentId?: string; path?: unknown; title?: unknown }>
  environments?: { mainDirectory?(id: string): unknown }
}

interface Disposable {
  dispose(): Promise<void> | void
}

/** Volatile, so toggling worktrees/forge or saving hosts works without a restart. */
const hostList = () => z.array(z.string().pattern(FORGE_HOST)).default([]).volatile()
export const Config = z.object({
  worktrees: z.boolean().default(true).volatile(),
  forge: z.boolean().default(false).volatile(),
  githubHosts: hostList(),
  gitlabHosts: hostList(),
  giteaHosts: hostList(),
})

interface Settings {
  worktrees: { get(): boolean }
  forge: { get(): boolean }
  githubHosts: { get(): string[] }
  gitlabHosts: { get(): string[] }
  giteaHosts: { get(): string[] }
}

type EngineProvider = Exclude<keyof Hosts, 'gitea'>

/**
 * In the order they need each other. The engine's `forge-bundle` has them too, but also a worktree service, which would
 * clash with our safe `worktrees` mount and remove checkouts when a session is archived.
 */
const PARTS: readonly { name: string; provider?: EngineProvider }[] = [
  { name: '@deepseek-ai/dsh-experimental-forge' },
  { name: '@deepseek-ai/dsh-experimental-forge-session' },
  { name: '@deepseek-ai/dsh-experimental-forge-github', provider: 'github' },
  { name: '@deepseek-ai/dsh-forge-gitlab', provider: 'gitlab' },
  { name: '@deepseek-ai/dsh-experimental-client-ui-forge' },
]

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const isText = (value: unknown): value is string => typeof value === 'string'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isForgeKind = (value: unknown): value is ForgeKind => value === 'github' || value === 'gitlab' || value === 'gitea'
const isTokenMode = (value: unknown): value is TokenMode => value === 'cli' || value === 'pat' || value === 'both'
const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((value, index) => value === b[index])

/** The folders that the user opened in the app. */
function workspaces(ctx: Context): State['repositories'] {
  const registry = ctx.get('workspaceRegistry' as never) as Registry | undefined
  const found = new Map<string, string>()
  for (const { defaultEnvironmentId, path, title } of registry?.list?.() ?? []) {
    let folder = path
    try { if (defaultEnvironmentId) folder = registry?.environments?.mainDirectory?.(defaultEnvironmentId) ?? path } catch { /* Its folder is gone. */ }
    if (isText(folder) && folder !== '') found.set(resolve(folder), isText(title) && title.trim() !== '' ? title.trim() : folder.split(/[/\\]/u).filter(Boolean).at(-1) ?? folder)
  }
  return [...found].map(([path, label]) => ({ path, label }))
}

/** Only settings that the page offers. */
function settingsIn(value: unknown, removable: boolean): Record<string, string | null> | undefined {
  if (!isRecord(value)) return undefined
  const fine = Object.entries(value).every(([key, entry]) => (KEYS as readonly string[]).includes(key) && (isText(entry) || (removable && entry === null)))
  return fine ? value as Record<string, string | null> : undefined
}

function mergeKnownHosts(
  saved: readonly SavedAccount[],
  currentHosts: Hosts,
  cli: readonly SavedAccount[],
): SavedAccount[] {
  const map = new Map<string, SavedAccount>()
  const add = (entry: SavedAccount): void => {
    const key = `${entry.kind}:${entry.host.toLowerCase()}`
    if (!map.has(key)) map.set(key, entry)
  }
  for (const entry of saved) add(entry)
  for (const host of currentHosts.github) add({ kind: 'github', host, source: 'forge' })
  for (const host of currentHosts.gitlab) add({ kind: 'gitlab', host, source: 'forge' })
  for (const host of currentHosts.gitea) add({ kind: 'gitea', host, source: 'forge' })
  for (const entry of cli) add(entry)
  return [...map.values()]
}

export async function apply(ctx: Context, config: Settings): Promise<void> {
  const { loader } = ctx as Context & { loader: Loader }
  const stateDir = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const credentials = (): Credentials | undefined => (ctx.get as (key: string) => unknown)('credentials') as Credentials | undefined
  const auth = new GitAuthManager(stateDir, process.env, credentials)
  const hosts = (): Hosts => served({ github: config.githubHosts.get(), gitlab: config.gitlabHosts.get(), gitea: config.giteaHosts.get() })

  // Always expose non-tool auth lookup and configured host list services (optional consumers like @bundsh/inbox).
  const authService: GitAuthService = {
    tokenFor: (kind, host) => auth.tokenFor(kind, host),
    describe: (kind, host) => auth.describe(kind, host),
  }
  const authLookup: GitAuthLookup = authService
  ctx.provide('bundshGitAuth' as never, authService as never)
  ctx.provide('bundshForgeHosts' as never, { list: hosts } as never)

  // Dynamic Worktrees tools mount (on by default). @bundsh/project-picker owns the safe `worktrees` service
  // (`retainOnArchive: true`); these tools wait for it instead of starting a second conflicting service.
  let worktreeFork: Disposable | undefined
  const syncWorktrees = async (): Promise<void> => {
    if (disposed) return
    const wanted = config.worktrees.get()
    if (wanted && worktreeFork === undefined) {
      const handle = ctx.use({
        name: 'bundsh-git-worktrees',
        apply: (scope: Context) => {
          scope.inject(['worktrees'], async (inner) => {
            await inner.use(worktreeTools)
          })
        },
      })
      worktreeFork = handle
      try {
        await handle
        if (disposed) {
          if (worktreeFork === handle) worktreeFork = undefined
          await handle.dispose().catch(() => {})
        }
      } catch (error) {
        if (worktreeFork === handle) worktreeFork = undefined
        throw error
      }
    } else if (!wanted && worktreeFork !== undefined) {
      const old = worktreeFork
      worktreeFork = undefined
      await old.dispose()
    }
  }

  // Dynamic Forge mount (off by default to preserve zero outbound requests at startup).
  let disposed = false
  let forgeFork: Disposable | undefined
  const providers = new Map<EngineProvider, string>()
  let gitea: { serve(hosts: readonly string[]): void } | undefined
  let applied: Hosts = hosts()

  const applyHostDiff = async (): Promise<void> => {
    const now = hosts()
    if (sameList(applied.github, now.github) && sameList(applied.gitlab, now.gitlab) && sameList(applied.gitea, now.gitea)) return
    const serve = async (provider: EngineProvider, list: readonly string[]): Promise<void> => {
      const id = providers.get(provider)
      if (!id) return
      await loader.resolve(id).update({ config: { hosts: [...list] } })
      applied = { ...applied, [provider]: list }
    }
    const setGitea = (list: readonly string[]): void => {
      if (!gitea) return
      gitea.serve(list)
      applied = { ...applied, gitea: list }
    }
    // Shrink first: keep every host that stays in the same provider online, and release only hosts that leave.
    const giteaKeep = applied.gitea.filter(host => now.gitea.includes(host))
    if (!sameList(applied.gitea, giteaKeep)) setGitea(giteaKeep)
    for (const provider of ['github', 'gitlab'] as const) {
      const keep = applied[provider].filter(host => now[provider].includes(host))
      if (!sameList(applied[provider], keep)) await serve(provider, keep)
    }
    // Then grow each provider to its full new list.
    for (const provider of ['github', 'gitlab'] as const) {
      if (!sameList(applied[provider], now[provider])) await serve(provider, now[provider])
    }
    if (!sameList(applied.gitea, now.gitea)) setGitea(now.gitea)
  }

  const syncForge = async (): Promise<void> => {
    if (disposed) return
    const wanted = config.forge.get()
    if (wanted && forgeFork === undefined) {
      const handle = ctx.use({
        name: 'bundsh-git-forge',
        apply: async (scope: Context) => {
          const initialHosts = hosts()
          applied = initialHosts
          for (const { name: part, provider } of PARTS) {
            // The engine sends the browser half of a package only if the package has a loader entry, so `ctx.use()` is not
            // enough. An entry made here is kept in memory and never written to a configuration file.
            await scope.effect(async () => {
              const id = await loader.create({ name: part, ...provider && { config: { hosts: initialHosts[provider] } } })
              const remove = (): void => {
                if (provider && providers.get(provider) === id) providers.delete(provider)
                if (loader.store[id]) loader.remove(id)
              }
              if (loader.resolve(id).fiber === undefined) {
                remove()
                throw new Error(`cannot load ${part}`)
              }
              if (provider) providers.set(provider, id)
              return remove
            }, `bundsh-git: ${part}`)
          }

          // Of this package only the engine has a copy, so it is loaded no earlier than the parts above.
          const engine = await import('@deepseek-ai/dsh-experimental-forge')
          if (disposed) return
          scope.inject(['forge', 'subprocess'] as never, (inner) => {
            const { forge, subprocess } = inner as unknown as Services
            const path = async (): Promise<string> => (await subprocess.trustedPathEnv([])).PATH ?? ''
            const gt = gtRunner(path)
            const provider = (list: readonly string[]): ForgeProvider => giteaProvider(gt, list, engine, () => authLookup)
            const registration = forge.register(provider(hosts().gitea))
            const own = { serve: (list: readonly string[]) => { registration.replace(provider(list)) } }
            gitea = own
            inner.effect(() => () => { if (gitea === own) gitea = undefined }, 'bundsh-git: Gitea')
            // For @bundsh/inbox, which asks for it by name and does without it when forge is off.
            const reader = eventReader(forge, path, () => authLookup)
            inner.provide('bundshForgeEvents' as never, reader as never)
            // What the inbox may send as the separate account. The token stays on this side.
            inner.inject(['credentials'] as never, (withCreds) => {
              const { credentials: creds } = withCreds as unknown as { credentials: Credentials }
              withCreds.provide('bundshForgeBot' as never, new Bot(forge, creds, (repository, signal) => reader.own(repository, signal)) as never)
            })
          })

          scope.inject(['forge', 'forge:status', 'forge:code', 'forge:review', 'forge:discussion', 'forge:actions', 'forgePanel', 'sandboxPolicy', 'tools'] as never[], (inner) => {
            const requests = new Requests(inner)
            registerTools(inner, requests)
            // For `/review 123` of @bundsh/code-review, which asks for it by name and does without it when forge is off.
            const changes = { changes: (...args: Parameters<Requests['changes']>): Promise<Changes> => requests.changes(...args) }
            inner.provide('bundshForge' as never, changes as never)
          })
        },
      })
      forgeFork = handle
      try {
        await handle
        if (disposed) {
          if (forgeFork === handle) {
            forgeFork = undefined
            gitea = undefined
            providers.clear()
          }
          await handle.dispose().catch(() => {})
        }
      } catch (error) {
        if (forgeFork === handle) {
          forgeFork = undefined
          gitea = undefined
          providers.clear()
        }
        throw error
      }
    } else if (!wanted && forgeFork !== undefined) {
      const old = forgeFork
      forgeFork = undefined
      gitea = undefined
      providers.clear()
      await old.dispose()
    } else if (wanted && forgeFork !== undefined) {
      await applyHostDiff()
    }
  }

  ctx.effect(() => async () => {
    disposed = true
    const [oldForge, oldWorktrees] = [forgeFork, worktreeFork]
    forgeFork = undefined
    worktreeFork = undefined
    gitea = undefined
    providers.clear()
    await Promise.allSettled([oldForge?.dispose(), oldWorktrees?.dispose()])
  }, 'bundsh-git: sub-mounts')

  // Only the signed-in owner gets through `connection.fetch`. A profile without a Web UI has none.
  ctx.inject(['connection', 'subprocess'] as never, (scope) => {
    const { connection, subprocess } = scope as unknown as Services
    const run: Programs = programs(async () => (await subprocess.trustedPathEnv([])).PATH ?? '')

    /** Only workspaces that are valid Git repositories. */
    const gitRepositories = async (): Promise<State['repositories']> => {
      const all = workspaces(ctx)
      const checked = await Promise.all(all.map(async (repo) => {
        try {
          await repositoryFile(run, repo.path)
          return repo
        } catch {
          return undefined
        }
      }))
      return checked.filter((repo): repo is NonNullable<typeof repo> => repo !== undefined)
    }

    /** The file that a change goes to. `folder` must be one that the user opened. */
    const target = async (folder: string | undefined): Promise<string> => {
      if (folder === undefined) return userFile(run)
      if (!workspaces(ctx).some(({ path }) => path === folder)) throw new RefusedError('This folder is not open in bundsh.')
      return repositoryFile(run, folder)
    }

    async function state(folder?: string): Promise<State> {
      const [git, ssh, gh, glab, gt] = await Promise.all(
        (['git', 'ssh', 'gh', 'glab', 'gt'] as const).map(async program => await run.find(program) !== undefined),
      ) as [boolean, boolean, boolean, boolean, boolean]
      const file = git ? await target(folder) : ''
      const [own, effective, store, repositories, profiles, keyResult, savedAccounts] = await Promise.all([
        git ? readFile(run, file) : Promise.resolve({}),
        git ? readEffective(run, folder) : Promise.resolve({}),
        git ? storeOf(run) : Promise.resolve(null),
        git ? gitRepositories() : Promise.resolve([]),
        git ? listProfiles(run, stateDir) : Promise.resolve([]),
        ssh ? allKeys(run) : Promise.resolve({ keys: sshKeys(run.home), sshAgent: false }),
        auth.savedHosts(),
      ])
      return {
        git,
        ssh,
        gh,
        glab,
        gt,
        home: run.home,
        userConfigFile: git ? userFile(run) : '',
        profilesFolder: profilesFolder(stateDir),
        file,
        own,
        effective,
        store,
        repositories,
        keys: keyResult.keys,
        sshAgent: keyResult.sshAgent,
        profiles,
        envTokens: auth.detectEnv(),
        knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)),
        ...sshHosts(run.home),
      }
    }

    /** One change after the other, because two pages can be open. */
    let work: Promise<unknown> = Promise.resolve()
    const answer = (task: () => Promise<object>): Promise<Response> =>
      task().then(body => reply(200, body), (error: unknown) => reply(error instanceof RefusedError ? 400 : 500, { error: error instanceof Error ? error.message : String(error) }))
    const inTurn = (task: () => Promise<object>): Promise<Response> => {
      const done = work.then(() => answer(task))
      work = done
      return done
    }
    const route = (method: 'GET' | 'POST', path: string, fetch: (request: Request) => Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({ path, methods: [method], requestBody: 'buffered', fetch }), `bundsh-git: ${path}`)
    }
    const post = (path: string, task: (body: Record<string, unknown>) => Promise<object>, start = inTurn): void => {
      route('POST', path, async (request) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        const body = await request.json().catch(() => undefined) as unknown
        return isRecord(body) ? start(() => task(body)) : reply(400, { error: 'Expected an object.' })
      })
    }
    const wrong = (): never => { throw new RefusedError('The page sent something unexpected. Reload it.') }

    route('GET', PROGRAMS_ROUTE, async () => {
      const { PATH = '' } = await subprocess.trustedPathEnv([])
      const gitInstalled = await run.find('git') !== undefined
      const nodeInstalled = Bun.which('node', { PATH }) !== null
      const installed = Object.fromEntries(PROGRAMS.map(program => [program, Bun.which(program, { PATH }) !== null])) as Installed
      const current = hosts()
      const authSummary: AuthSummaryEntry[] = await Promise.all(
        (['github', 'gitlab', 'gitea'] as const).flatMap(kind => current[kind].map(async host => ({ kind, host, ...await auth.describe(kind, host) }))),
      )
      return reply(200, { git: gitInstalled, node: nodeInstalled, ...installed, authSummary } satisfies ProgramsResponse)
    })

    route('GET', STATE_ROUTE, async request => answer(() => state(new URL(request.url).searchParams.get('folder') ?? undefined)))
    post(CONFIG_ROUTE, async ({ folder, file, changes, seen }) => {
      const [wanted, before] = [settingsIn(changes, true), settingsIn(seen, false)]
      if (!(folder === undefined || isText(folder)) || !wanted || !before) return wrong()
      const now = await target(folder)
      if (now !== file) throw new RefusedError(`The settings are in ${now} now, so nothing was saved. Try again.`)
      await write(run, now, wanted as GitChanges, before as Values)
      if (folder === undefined) await keepProfilesLast(run, stateDir)
      return state(folder)
    })
    post(KEY_ROUTE, async ({ name: key, comment }) => {
      if (!isText(key) || !isText(comment)) return wrong()
      await createKey(run, key, comment)
      const keyResult = await allKeys(run)
      return { keys: keyResult.keys, sshAgent: keyResult.sshAgent }
    })
    post(HOSTS_ROUTE, async ({ hosts: wanted, revision }) => {
      if (!Array.isArray(wanted) || !wanted.every(entry =>
        isRecord(entry) && isText(entry.host) && isText(entry.key)
        && (entry.hostName === undefined || isText(entry.hostName))
        && (entry.user === undefined || isText(entry.user))
        && (entry.port === undefined || typeof entry.port === 'number'),
      ) || !isText(revision)) return wrong()
      saveHosts(run.home, wanted as HostKey[], revision)
      return sshHosts(run.home)
    })
    post(TEST_ROUTE, async ({ host, user, port }) => {
      if (!isText(host) || (user !== undefined && !isText(user)) || (port !== undefined && typeof port !== 'number')) return wrong()
      return testSsh(run, host, { user, port })
    }, answer)
    post(TOKEN_ROUTE, async ({ kind, host, username, token, git, mode }) => {
      if (!(isForgeKind(kind) || kind === 'other') || !isText(host) || !isText(username) || !isText(token) || typeof git !== 'boolean' || (mode !== undefined && !isTokenMode(mode))) return wrong()
      const message = await signIn(run, { kind, host, username, token, git, mode }, auth)
      const savedAccounts = await auth.savedHosts()
      return { message, knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)) }
    })
    post(PROFILE_SAVE_ROUTE, async ({ id, label, directory, values, create }) => {
      if (!isText(id) || !isText(label) || !isText(directory) || typeof create !== 'boolean') return wrong()
      const checked = settingsIn(values, false)
      if (!checked) return wrong()
      const profiles = await saveProfile(run, stateDir, { id, label, directory, values: checked as Values, create })
      return { profiles }
    })
    post(PROFILE_DELETE_ROUTE, async ({ id }) => {
      if (!isText(id)) return wrong()
      return { profiles: await deleteProfile(run, stateDir, id) }
    })
    post(AUTH_STATUS_ROUTE, async ({ kind, host }) => {
      if (!isForgeKind(kind) || !isText(host)) return wrong()
      return auth.checkStatus(run, kind, host)
    }, answer)
    post(AUTH_PAT_ROUTE, async ({ action, kind, host, token }) => {
      if (!isForgeKind(kind) || !isText(host)) return wrong()
      if (action === 'save' && isText(token)) {
        const saved = await auth.savePat(kind, host, token, true)
        const savedAccounts = await auth.savedHosts()
        return { message: `Saved PAT for ${host}${saved.login ? ` (@${saved.login})` : ''}.`, knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)) }
      }
      if (action === 'forget') {
        await auth.forgetPat(kind, host)
        const savedAccounts = await auth.savedHosts()
        return { message: `Removed saved PAT for ${host}.`, knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)) }
      }
      return wrong()
    })
    post(AUTH_ENV_ROUTE, async ({ action, kind, allowed, host, mode, git }) => {
      if (!isForgeKind(kind)) return wrong()
      if (action === 'allow' && typeof allowed === 'boolean') {
        return { envTokens: auth.setAllowEnv(kind, allowed) }
      }
      if (action === 'import' && isText(host) && (mode === undefined || isTokenMode(mode)) && typeof git === 'boolean') {
        const message = await importEnvToken(run, auth, { kind, host, mode: mode ?? 'cli', git })
        const savedAccounts = await auth.savedHosts()
        return { message, knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)) }
      }
      return wrong()
    })
    post(AUTH_LOGOUT_ROUTE, async ({ kind, host, cli, gitHelper, pat }) => {
      if (!isForgeKind(kind) || !isText(host) || typeof cli !== 'boolean' || typeof gitHelper !== 'boolean' || (pat !== undefined && typeof pat !== 'boolean')) return wrong()
      const message = await signOut(run, kind, host, { cli, gitHelper, pat }, auth)
      const savedAccounts = await auth.savedHosts()
      return { message, knownHosts: mergeKnownHosts(savedAccounts, hosts(), localCliHosts(run.home, run.env)) }
    })
  })

  /** One change after the other. What fails must not take Settings > Git with it, where the user turns it off. */
  let last = Promise.resolve()
  const sync = (): Promise<void> => {
    last = last.then(async () => {
      for (const [part, start] of [['worktree tools', syncWorktrees], ['GitHub, GitLab & Gitea', syncForge]] as const) {
        try {
          await start()
        } catch (error) {
          ctx.logger.warn(`bundsh-git: could not apply the settings of ${part}: ${String(error)}`)
        }
      }
    })
    return last
  }
  ctx.on('loader/volatile-update' as never, (() => { void sync() }) as never)
  // The first messages must already have the tools.
  await sync()
}
