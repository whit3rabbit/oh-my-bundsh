/**
 * @bundsh/dispatch: multi-agent dispatch, blocking transcript observation,
 * ancestor-only interruption, cold-parent notifications, and `@`-referenced session messaging.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-shell'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-tools'
import { registerCommands } from './commands.ts'
import { registerControlTools } from './control.ts'
import { lowerHelpersWithTheirSession } from './lowered.ts'
import type { DispatchConfig } from './services.ts'
import { registerSessionTools, SessionReferenceTracker } from './sessions.ts'
import { registerSpawnTools } from './spawn.ts'
import { registerTranscriptTool } from './transcript.ts'

export type { DispatchConfig } from './services.ts'

export const name = 'bundsh-dispatch'

export const inject = [
  'agents',
  'commands',
  'sandboxPolicy',
  'sessionProjections',
  'sessionQuery',
  'sessions',
  'shell',
  'subagents',
  'tools',
]

export const Config: z<Partial<DispatchConfig>, DispatchConfig> = z.object({
  defaultWaitSeconds: z.natural().max(300).default(30),
  maxTranscriptBytes: z.natural().min(1024).default(24 * 1024),
  maxPendingNotices: z.natural().min(1).max(256).default(32),
})

// No system prompt section: it would reach agents that do not have these tools. Each tool describes itself.
export function apply(ctx: Context, config: DispatchConfig): void {
  const tracker = new SessionReferenceTracker(ctx)
  const spawner = registerSpawnTools(ctx)
  lowerHelpersWithTheirSession(ctx)
  registerSessionTools(ctx, tracker)
  registerTranscriptTool(ctx, config, tracker)
  registerControlTools(ctx, config)
  registerCommands(ctx, tracker, spawner)
}
