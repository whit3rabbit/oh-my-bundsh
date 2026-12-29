/** Turns on the engine's own Statistics tab, beside Chat and Trajectory. The engine ships it switched off. */
import type { Context } from '@deepseek-ai/cordis'

/** The part of the engine's loader that we use. */
interface Loader {
  create(entry: { name: string }): Promise<string>
  resolve(id: string): { fiber?: unknown }
  remove(id: string): void
  store: Record<string, unknown>
}

const TAB = '@deepseek-ai/dsh-experimental-client-ui-stats'

export const name = 'bundsh-session-info-statistics'
export const inject = ['loader']

export async function apply(ctx: Context): Promise<void> {
  const { loader } = ctx as Context & { loader: Loader }
  // The engine sends the browser half of a package only if the package has a loader entry, so `ctx.plugin()` is not
  // enough. An entry made here is kept in memory and never written to a configuration file.
  try {
    await ctx.effect(async () => {
      const id = await loader.create({ name: TAB })
      const remove = (): void => { if (loader.store[id]) loader.remove(id) }
      if (loader.resolve(id).fiber === undefined) {
        remove()
        throw new Error(`cannot load ${TAB}`)
      }
      return remove
    }, 'bundsh-session-info: statistics tab')
  } catch (error) {
    // The engine calls this tab experimental. Without it, Session info still works.
    ctx.logger.warn(`session-info: no Statistics tab: ${String(error)}`)
  }
}
