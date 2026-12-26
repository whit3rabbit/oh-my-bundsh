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
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-working-directory'
import { registerCommands } from './commands.ts'
import { registerControlTools } from './control.ts'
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
  'systemPrompt',
  'tools',
  'workingDirectory',
]

export const Config: z<Partial<DispatchConfig>, DispatchConfig> = z.object({
  defaultWaitSeconds: z.natural().max(300).default(30),
  maxTranscriptBytes: z.natural().min(1024).default(24 * 1024),
  maxPendingNotices: z.natural().min(1).max(256).default(32),
})

const DISPATCH_GUIDANCE = [
  'Multi-agent dispatch and session communication tools are available:',
  '- Use `dispatch_task` for read-only non-code work (research, analysis, planning). It cannot edit files even when this session has full access.',
  '- Use `dispatch_code_task` for code changes, tests, or bug fixes. When the worktree plugin is enabled it runs in an isolated Git worktree without moving this session.',
  '- Pass `fork: true` to `dispatch_task` or `dispatch_code_task` to fork this conversation through its last completed turn (for shared context and KV-cache reuse); the child reports back automatically when finished.',
  '- Use `read_transcript` to wait for a running child/session (default 30s) and get a compact progress summary while running, or bounded recent turns when inactive or with `format: "full"`.',
  '- Use `interrupt_agent` to ask a descendant subagent to stop its current turn.',
  '- Use `list_sessions` and `talk_to_session` to inspect or message same-workspace sessions or sessions explicitly `@`-referenced by the user.',
].join('\n')

export function apply(ctx: Context, config: DispatchConfig): void {
  const tracker = new SessionReferenceTracker(ctx)
  const spawner = registerSpawnTools(ctx)
  registerSessionTools(ctx, tracker)
  registerTranscriptTool(ctx, config, tracker)
  registerControlTools(ctx, config)
  registerCommands(ctx, tracker, spawner)

  ctx.systemPrompt.section({
    name: 'tool:dispatch',
    order: ctx.systemPrompt.getSectionOrder('TOOL_SUBAGENT') + 1,
    text: DISPATCH_GUIDANCE,
  })
}
