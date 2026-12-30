/**
 * @bundsh/forge: starts the engine's own GitHub and GitLab parts, with the hosts the user added. `src/client` has the
 * settings page and the label beside the message box.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { HOST, PUBLIC, served, type Hosts } from './shared.ts'

/** The part of the engine's loader that we use. */
interface Loader {
  create(entry: { name: string; config?: unknown }): Promise<string>
  resolve(id: string): { fiber?: unknown; update(options: { config: unknown }): Promise<void> }
  remove(id: string): void
  store: Record<string, unknown>
}

/** Volatile, so that a saved host works without a restart. */
const hostList = () => z.array(z.string().pattern(HOST)).default([]).volatile()
export const Config = z.object({ githubHosts: hostList(), gitlabHosts: hostList() })

interface Settings {
  githubHosts: { get(): string[] }
  gitlabHosts: { get(): string[] }
}

/**
 * In the order they need each other. The engine's `forge-bundle` has them too, but also a worktree service, which would
 * clash with our `worktree` plugin and remove checkouts when a session is archived.
 */
const PARTS: readonly { name: string; provider?: keyof Hosts }[] = [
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
  const hosts = (): Hosts => served({ github: config.githubHosts.get(), gitlab: config.gitlabHosts.get() })
  const providers = new Map<keyof Hosts, string>()

  for (const { name: part, provider } of PARTS) {
    // The engine sends the browser half of a package only if the package has a loader entry, so `ctx.plugin()` is not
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

  let last = Promise.resolve()
  ctx.on('loader/volatile-update' as never, (() => {
    // One after the other: a host that moves from one list to the other must be free before the next provider takes it.
    last = last.then(async () => {
      const serve = (provider: keyof Hosts, list: readonly string[]): Promise<void> => loader.resolve(providers.get(provider)!).update({ config: { hosts: [...list] } })
      const now = hosts()
      await serve('gitlab', [PUBLIC.gitlab])
      await serve('github', now.github)
      await serve('gitlab', now.gitlab)
    }).catch((error: unknown) => { ctx.logger.warn(`forge: the new hosts are not in use: ${String(error)}`) })
  }) as never)
}
