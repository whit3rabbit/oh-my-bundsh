/**
 * @bundsh/git-settings: Settings > Git, for identity, directory-scoped profiles, SSH keys, multi-source tokens
 * (CLI, saved PAT, opt-in env vars), and common Git settings. Starts no program until the user opens the page,
 * and writes only what the page showed before a click. The model gets no tool.
 */
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { GitAuthManager, localCliHosts, type Credentials, type GitAuthService } from './auth.ts'
import { readEffective, readFile, RefusedError, repositoryFile, userFile, write } from './git-config.ts'
import { deleteProfile, keepProfilesLast, listProfiles, profilesFolder, saveProfile } from './profiles.ts'
import { programs, type Programs } from './run.ts'
import {
  AUTH_ENV_ROUTE, AUTH_LOGOUT_ROUTE, AUTH_PAT_ROUTE, AUTH_STATUS_ROUTE, CONFIG_ROUTE, HOSTS_ROUTE, KEY_ROUTE, KEYS,
  PROFILE_DELETE_ROUTE, PROFILE_SAVE_ROUTE, STATE_ROUTE, TEST_ROUTE, TOKEN_ROUTE,
  type Changes, type ForgeKind, type HostKey, type SavedAccount, type State, type TokenMode, type Values,
} from './shared.ts'
import { allKeys, createKey, hosts, keys, saveHosts, test } from './ssh.ts'
import { importEnvToken, signIn, signOut, storeOf } from './token.ts'

export const name = 'bundsh-git-settings'

interface Services {
  connection: { fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void } }
  subprocess: { trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>> }
}
interface Registry {
  list?(): Iterable<{ defaultEnvironmentId?: string; path?: unknown; title?: unknown }>
  environments?: { mainDirectory?(id: string): unknown }
}
interface ForgeHostsService {
  list(): { github: readonly string[]; gitlab: readonly string[]; gitea: readonly string[] }
}

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const isText = (value: unknown): value is string => typeof value === 'string'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isForgeKind = (value: unknown): value is ForgeKind => value === 'github' || value === 'gitlab' || value === 'gitea'
const isTokenMode = (value: unknown): value is TokenMode => value === 'cli' || value === 'pat' || value === 'both'

/** The folders that the user opened in the app. */
function workspaces(ctx: Context): State['repositories'] {
  const registry = ctx.get('workspaceRegistry' as never) as Registry | undefined
  const found = new Map<string, string>()
  for (const { defaultEnvironmentId, path, title } of registry?.list?.() ?? []) {
    let folder = path
    try { if (defaultEnvironmentId) folder = registry?.environments?.mainDirectory?.(defaultEnvironmentId) ?? path } catch { /* Its folder is gone. */ }
    if (isText(folder) && folder !== '') found.set(resolve(folder), isText(title) && title.trim() !== '' ? title.trim() : basename(folder))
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
  forge: ForgeHostsService | undefined,
  cli: readonly SavedAccount[],
): SavedAccount[] {
  const map = new Map<string, SavedAccount>()
  const add = (entry: SavedAccount): void => {
    const key = `${entry.kind}:${entry.host.toLowerCase()}`
    if (!map.has(key)) map.set(key, entry)
  }
  for (const entry of saved) add(entry)
  const listed = forge?.list()
  if (listed) {
    for (const host of listed.github) add({ kind: 'github', host, source: 'forge' })
    for (const host of listed.gitlab) add({ kind: 'gitlab', host, source: 'forge' })
    for (const host of listed.gitea) add({ kind: 'gitea', host, source: 'forge' })
  } else {
    add({ kind: 'github', host: 'github.com', source: 'forge' })
    add({ kind: 'gitlab', host: 'gitlab.com', source: 'forge' })
    add({ kind: 'gitea', host: 'gitea.com', source: 'forge' })
  }
  for (const entry of cli) add(entry)
  return [...map.values()]
}

export function apply(ctx: Context): void {
  const stateDir = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const credentials = (): Credentials | undefined => (ctx.get as (key: string) => unknown)('credentials') as Credentials | undefined
  const auth = new GitAuthManager(stateDir, process.env, credentials)

  // Expose non-tool auth lookup service for @bundsh/forge (optional consumer).
  const authService: GitAuthService = {
    tokenFor: (kind, host) => auth.tokenFor(kind, host),
    describe: (kind, host) => auth.describe(kind, host),
  }
  ctx.provide('bundshGitAuth' as never, authService as never)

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
        ssh ? allKeys(run) : Promise.resolve({ keys: keys(run.home), sshAgent: false }),
        auth.savedHosts(),
      ])
      const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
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
        knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)),
        ...hosts(run.home),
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
      scope.effect(() => connection.fetch.register({ path, methods: [method], requestBody: 'buffered', fetch }), `bundsh-git-settings: ${path}`)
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

    route('GET', STATE_ROUTE, async request => answer(() => state(new URL(request.url).searchParams.get('folder') ?? undefined)))
    post(CONFIG_ROUTE, async ({ folder, file, changes, seen }) => {
      const [wanted, before] = [settingsIn(changes, true), settingsIn(seen, false)]
      if (!(folder === undefined || isText(folder)) || !wanted || !before) return wrong()
      const now = await target(folder)
      if (now !== file) throw new RefusedError(`The settings are in ${now} now, so nothing was saved. Try again.`)
      await write(run, now, wanted as Changes, before as Values)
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
      return hosts(run.home)
    })
    post(TEST_ROUTE, async ({ host, user, port }) => {
      if (!isText(host) || (user !== undefined && !isText(user)) || (port !== undefined && typeof port !== 'number')) return wrong()
      return test(run, host, { user, port })
    }, answer)
    post(TOKEN_ROUTE, async ({ kind, host, username, token, git, mode }) => {
      if (!(isForgeKind(kind) || kind === 'other') || !isText(host) || !isText(username) || !isText(token) || typeof git !== 'boolean' || (mode !== undefined && !isTokenMode(mode))) return wrong()
      const message = await signIn(run, { kind, host, username, token, git, mode }, auth)
      const savedAccounts = await auth.savedHosts()
      const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
      return { message, knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)) }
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
        const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
        return { message: `Saved PAT for ${host}${saved.login ? ` (@${saved.login})` : ''}.`, knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)) }
      }
      if (action === 'forget') {
        await auth.forgetPat(kind, host)
        const savedAccounts = await auth.savedHosts()
        const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
        return { message: `Removed saved PAT for ${host}.`, knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)) }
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
        const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
        return { message, knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)) }
      }
      return wrong()
    })
    post(AUTH_LOGOUT_ROUTE, async ({ kind, host, cli, gitHelper, pat }) => {
      if (!isForgeKind(kind) || !isText(host) || typeof cli !== 'boolean' || typeof gitHelper !== 'boolean' || (pat !== undefined && typeof pat !== 'boolean')) return wrong()
      const message = await signOut(run, kind, host, { cli, gitHelper, pat }, auth)
      const savedAccounts = await auth.savedHosts()
      const forgeHosts = (ctx.get as (key: string) => unknown)('bundshForgeHosts') as ForgeHostsService | undefined
      return { message, knownHosts: mergeKnownHosts(savedAccounts, forgeHosts, localCliHosts(run.home, run.env)) }
    })
  })
}
