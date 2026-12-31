/**
 * @bundsh/forge: starts the engine's own GitHub and GitLab parts, with the hosts the user added, and gives them our
 * provider for Gitea. `src/client` has the settings page and the label beside the message box, and `tools.ts` what the
 * agent gets.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ForgeProvider, ForgeRegistrationHandle } from '@deepseek-ai/dsh-experimental-forge/types'
import z from '@deepseek-ai/schemastery'
import { Bot, type Credentials } from './bot.ts'
import { eventReader, type EventSource } from './events.ts'
import { gtRunner, type GitAuthLookup } from './gitea/gt.ts'
import { giteaProvider } from './gitea/provider.ts'
import { Requests, type Changes } from './requests.ts'
import { HOST, PROGRAMS, PROGRAMS_ROUTE, PUBLIC, served, type AuthSummaryEntry, type Hosts, type Installed, type ProgramsResponse } from './shared.ts'
import { registerTools } from './tools.ts'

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

/** Volatile, so that a saved host works without a restart. */
const hostList = () => z.array(z.string().pattern(HOST)).default([]).volatile()
export const Config = z.object({ githubHosts: hostList(), gitlabHosts: hostList(), giteaHosts: hostList() })

interface Settings {
  githubHosts: { get(): string[] }
  gitlabHosts: { get(): string[] }
  giteaHosts: { get(): string[] }
}

type EngineProvider = Exclude<keyof Hosts, 'gitea'>

/**
 * In the order they need each other. The engine's `forge-bundle` has them too, but also a worktree service, which would
 * clash with our `worktree` plugin and remove checkouts when a session is archived.
 */
const PARTS: readonly { name: string; provider?: EngineProvider }[] = [
  { name: '@deepseek-ai/dsh-experimental-forge' },
  { name: '@deepseek-ai/dsh-experimental-forge-session' },
  { name: '@deepseek-ai/dsh-experimental-forge-github', provider: 'github' },
  { name: '@deepseek-ai/dsh-forge-gitlab', provider: 'gitlab' },
  { name: '@deepseek-ai/dsh-experimental-client-ui-forge' },
]

export const name = 'bundsh-forge'
export const inject = ['loader']

export async function apply(ctx: Context, config: Settings): Promise<void> {
  const { loader } = ctx as Context & { loader: Loader }
  const hosts = (): Hosts => served({ github: config.githubHosts.get(), gitlab: config.gitlabHosts.get(), gitea: config.giteaHosts.get() })
  const providers = new Map<EngineProvider, string>()
  // Both plugins do without each other. Asked at each use, because either can be switched later.
  const auth = (): GitAuthLookup | undefined => (ctx.get as (key: string) => unknown)('bundshGitAuth') as GitAuthLookup | undefined
  ctx.provide('bundshForgeHosts' as never, { list: hosts } as never)

  for (const { name: part, provider } of PARTS) {
    // The engine sends the browser half of a package only if the package has a loader entry, so `ctx.use()` is not
    // enough. An entry made here is kept in memory and never written to a configuration file.
    await ctx.effect(async () => {
      const id = await loader.create({ name: part, ...provider && { config: { hosts: hosts()[provider] } } })
      const remove = (): void => { if (loader.store[id]) loader.remove(id) }
      if (loader.resolve(id).fiber === undefined) {
        remove()
        throw new Error(`cannot load ${part}`)
      }
      if (provider) providers.set(provider, id)
      return remove
    }, `bundsh-forge: ${part}`)
  }

  // Of this package only the engine has a copy, so it is loaded no earlier than the parts above.
  const engine = await import('@deepseek-ai/dsh-experimental-forge')
  let gitea: { serve(hosts: readonly string[]): void } | undefined
  ctx.inject(['forge', 'subprocess'] as never, (scope) => {
    const { forge, subprocess } = scope as unknown as Services
    const path = async (): Promise<string> => (await subprocess.trustedPathEnv([])).PATH ?? ''
    const gt = gtRunner(path)
    const provider = (list: readonly string[]): ForgeProvider => giteaProvider(gt, list, engine, auth)
    const handle = forge.register(provider(hosts().gitea))
    const own = { serve: (list: readonly string[]) => { handle.replace(provider(list)) } }
    gitea = own
    scope.effect(() => () => { if (gitea === own) gitea = undefined }, 'bundsh-forge: Gitea')
    // For @bundsh/inbox, which asks for it by name and does without it when this plugin is off.
    const reader = eventReader(forge, path, auth)
    scope.provide('bundshForgeEvents' as never, reader as never)
    // What the inbox may send as the separate account. The token stays on this side.
    scope.inject(['credentials'] as never, (inner) => {
      const { credentials } = inner as unknown as { credentials: Credentials }
      inner.provide('bundshForgeBot' as never, new Bot(forge, credentials, (repository, signal) => reader.own(repository, signal)) as never)
    })
  })

  // For the settings page. It only looks for them, so that opening the page starts nothing and does not go online.
  ctx.inject(['connection', 'subprocess'] as never, (scope) => {
    const { connection, subprocess } = scope as unknown as Services
    scope.effect(() => connection.fetch.register({
      path: PROGRAMS_ROUTE, methods: ['GET'], requestBody: 'buffered',
      fetch: async () => {
        const { PATH = '' } = await subprocess.trustedPathEnv([])
        const installed = Object.fromEntries(PROGRAMS.map(program => [program, Bun.which(program, { PATH }) !== null])) as Installed
        const [current, gitAuth] = [hosts(), auth()]
        const authSummary: AuthSummaryEntry[] = gitAuth === undefined
          ? []
          : await Promise.all((['github', 'gitlab', 'gitea'] as const).flatMap(kind => current[kind].map(async host => ({ kind, host, ...await gitAuth.describe(kind, host) }))))
        return Response.json({ ...installed, authSummary } satisfies ProgramsResponse, { headers: { 'cache-control': 'no-store' } })
      },
    }), 'bundsh-forge: programs')
  })

  ctx.inject(['forge', 'forge:status', 'forge:code', 'forge:review', 'forge:discussion', 'forge:actions', 'forgePanel', 'sandboxPolicy', 'tools'] as never[], (inner) => {
    const requests = new Requests(inner)
    registerTools(inner, requests)
    // For `/review 123` of @bundsh/code-review, which asks for it by name and does without it when this plugin is off.
    const changes = { changes: (...args: Parameters<Requests['changes']>): Promise<Changes> => requests.changes(...args) }
    inner.provide('bundshForge' as never, changes as never)
  })

  let last = Promise.resolve()
  let applied = hosts()
  const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((value, index) => value === b[index])
  ctx.on('loader/volatile-update' as never, (() => {
    // One after the other: a host that moves from one list to the other must be free before the next provider takes it.
    last = last.then(async () => {
      const now = hosts()
      if (sameList(applied.github, now.github) && sameList(applied.gitlab, now.gitlab) && sameList(applied.gitea, now.gitea)) return
      const serve = async (provider: EngineProvider, list: readonly string[]): Promise<void> => {
        await loader.resolve(providers.get(provider)!).update({ config: { hosts: [...list] } })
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
    }).catch((error: unknown) => { ctx.logger.warn(`forge: the new hosts are not in use: ${String(error)}`) })
  }) as never)
}
