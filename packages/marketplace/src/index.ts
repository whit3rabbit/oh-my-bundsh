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
import { runHooks } from './hooks.ts'
import { registerMarketplaceCommand } from './marketplace.ts'
import { Servers } from './mcp.ts'
import { readPlugin, type Plugin } from './plugin.ts'
import type { Shared } from './shared.ts'
import { registerSkillsCommand, Skills } from './skills.ts'
import { Store } from './state.ts'

export const name = 'bundsh-marketplace'

export const inject = ['agents', 'commands', 'sandboxPolicy', 'shell', 'skills', 'subprocess', 'userQuestions', 'workingDirectory']

export interface Config {
  /** Where GitHub's archives come from. */
  archives: string
}

export const Config: z<Partial<Config>, Config> = z.object({ archives: z.string().default('https://codeload.github.com') })

export async function apply(ctx: Context, { archives }: Config): Promise<void> {
  const store = new Store(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const skills = new Skills(ctx)
  const servers = new Servers(ctx)
  /** Those whose hooks and MCP servers the user allowed. */
  let allowed: Plugin[] = []

  async function refresh(): Promise<void> {
    const state = store.read()
    const plugins: Plugin[] = []
    allowed = []
    // The oldest first, so that a new plugin cannot rename the skills of another.
    for (const [id, { digest, enabled, approved, extras }] of Object.entries(state.plugins).sort(([, a], [, b]) => a.installed < b.installed ? -1 : 1)) {
      if (!enabled) continue
      try {
        const plugin = readPlugin(id, store.folder(id, digest), store.data(id), extras)
        plugins.push(plugin)
        if (approved === digest) allowed.push(plugin)
      } catch (error) { ctx.logger.warn(`marketplace: ${id}: ${String(error)}`) }
    }
    skills.update(plugins, state.disabledSkills)
    await servers.sync(allowed)
  }

  const shared: Shared = { ctx, store, archives, refresh }
  registerMarketplaceCommand(shared, skills, servers)
  registerSkillsCommand(shared, skills, process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents'))
  runHooks(ctx, () => allowed)
  try { await refresh() } catch (error) { ctx.logger.warn(`marketplace: ${String(error)}`) }
}
