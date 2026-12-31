/**
 * Test plugin: uses the engine's plugin manager like the Plugins page does. It turns each of our plugins the other way
 * and back, turns those in `config.leave` off for good, and writes what it saw to `config.output`. It prints each one,
 * because `until` in helpers.ts gives up when nothing is printed for a while.
 */
import { writeFileSync } from 'node:fs'

export const name = 'plugin-switcher'
export const inject = ['pluginManager', 'webServer']

export function apply(ctx, { leave, output }) {
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((result) => {
    writeFileSync(output, JSON.stringify(result))
    process.stderr.write('plugins switched\n')
  })

  async function run() {
    // The plugins of this layer may still be starting.
    await ctx.get('loader')?.await()
    const list = async () => (await ctx.pluginManager.listPlugins()).filter(plugin => plugin.moduleName.startsWith('@bundsh/'))
    const turn = async (plugin, enabled) => {
      const { application } = await ctx.pluginManager.setPluginEnabled(plugin.entryId, enabled)
      const now = (await list()).find(({ moduleName }) => moduleName === plugin.moduleName)
      return { application, enabled: now?.enabled, diagnostic: now?.diagnostic }
    }
    const plugins = await list()
    const switched = {}
    for (const plugin of plugins) {
      switched[plugin.moduleName] = [await turn(plugin, !plugin.enabled), await turn(plugin, plugin.enabled)]
      process.stderr.write(`switched ${plugin.moduleName}\n`)
    }
    for (const plugin of plugins) if (leave.includes(plugin.moduleName)) await turn(plugin, false)
    return { plugins, switched }
  }
}
