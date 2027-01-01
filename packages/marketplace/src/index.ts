/**
 * /marketplace and /skills. Both are for the user only: a tool would let a web page talk the model into installing code.
 * At startup nothing is downloaded. Only the MCP servers that the user allowed start.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-commands'
import z from '@deepseek-ai/schemastery'
import { createMarketplaceBridge } from './bridge.ts'
import { runHooks } from './hooks.ts'
import { registerMarketplaceCommand } from './marketplace.ts'
import { Servers } from './mcp.ts'
import { readPlugin, type Plugin } from './plugin.ts'
import { Projects } from './project.ts'
import type { Shared } from './shared.ts'
import { registerSkillsCommand, Skills } from './skills.ts'
import { allowedIn, Store } from './state.ts'
import { inVm } from './vm.ts'

export const name = 'bundsh-marketplace'

export const inject = ['agents', 'commands', 'sandboxPolicy', 'shell', 'skills', 'subprocess', 'tools', 'userQuestions', 'workingDirectory']

export interface Config {
  /** Where GitHub's archives come from. */
  archives: string
}

export const Config: z<Partial<Config>, Config> = z.object({ archives: z.string().default('https://codeload.github.com') })

export async function apply(ctx: Context, { archives }: Config): Promise<void> {
  const store = new Store(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  // Before anything can start a plugin or install one.
  try { await store.moveOldData(message => { ctx.logger.warn(`marketplace: ${message}`) }) } catch (error) { ctx.logger.warn(`marketplace: ${String(error)}`) }
  const skills = new Skills(ctx)
  const servers = new Servers(ctx)
  const projects = new Projects(ctx, store)
  const listeners = new Set<() => void>()
  /** Those whose hooks and MCP servers the user allowed. */
  let allowed: Plugin[] = []

  /** Returns the servers that it started. */
  async function load(): Promise<string[]> {
    const state = store.read()
    const plugins: Plugin[] = []
    allowed = []
    // The oldest first, so that a new plugin cannot rename the skills of another.
    for (const [id, record] of Object.entries(state.plugins).sort(([, a], [, b]) => a.installed < b.installed ? -1 : 1)) {
      const { digest, enabled, extras } = record
      if (!enabled) continue
      try {
        const plugin = readPlugin(id, store.folder(id, digest), store.data(id), extras)
        plugins.push(plugin)
        const where = allowedIn(record, digest)
        if (where !== undefined) allowed.push(where === 'vm' ? inVm(plugin) : plugin)
      } catch (error) { ctx.logger.warn(`marketplace: ${id}: ${String(error)}`) }
    }
    skills.update(plugins, state.disabledSkills)
    const started = await servers.sync(allowed)
    for (const listener of listeners) {
      try { listener() } catch { /* listener failure must not break marketplace refresh */ }
    }
    return started
  }

  // The next message may already need the tools of a new server.
  const refresh = async (): Promise<void> => servers.settled(await load())

  const shared: Shared = { ctx, store, archives, refresh }
  const onChange = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  const bridge = createMarketplaceBridge(shared, skills, servers, onChange)
  ctx.provide('bundshMarketplace' as never, bridge as never)
  registerMarketplaceCommand(shared, skills, servers, projects)
  registerSkillsCommand(shared, skills, process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents'))
  runHooks(ctx, () => allowed, projects)
  // Those that may run only in the VM start once it is there: after this plugin, or after its setup.
  ctx.inject(['bundshVm' as never], () => { void load().catch((error: unknown) => { ctx.logger.warn(`marketplace: ${String(error)}`) }) })
  // Without waiting for the servers, which would hold up the start of bundsh.
  try { await load() } catch (error) { ctx.logger.warn(`marketplace: ${String(error)}`) }
}
