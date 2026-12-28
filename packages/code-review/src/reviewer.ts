/**
 * Runs the reviewer: a child agent with its own history that can read and run commands, but not change files.
 * Derived from https://github.com/MichengAI/dsh-code-review (Apache-2.0). Copyright 2026 MichengAI contributors.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-shell'
import type {} from '@deepseek-ai/dsh-subagent'
import { PERSONA_PREFIX_SECTION } from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-working-directory'

/** OpenAI Codex's review instructions, unchanged. assets/source.json records where they come from. */
const RUBRIC = readFileSync(new URL('../assets/rubric.md', import.meta.url), 'utf8')

/** Everything the reviewer may call. A list of what is allowed also keeps out editing tools that are added later. */
const ALLOWED_TOOLS = ['read', 'read_image', 'glob', 'grep', 'ast_grep', 'bash', 'pwsh', 'job_output', 'job_list', 'job_kill']

/** Marks the reviewer in its own session log, which is how it is recognized after a restart. */
const LABEL = 'Code review (read-only)'

/** Reviewers that are being started. */
export type Starting = Set<SessionId>

/**
 * Runs after the engine has set the child up and before its first turn. A throw stops the child from starting.
 * Limit every reviewer when it starts, and again whenever it is woken later: the main agent can send a finished
 * reviewer another message, and the engine then sets it up from scratch.
 */
export function limitReviewers(ctx: Context): Starting {
  const starting: Starting = new Set()
  ctx.on('agent/created', ({ agent }) => {
    const isNew = starting.has(agent.id)
    if (!isNew) {
      if (agent.session.header.origin !== 'subagent') return undefined
      const subagent = ctx.sessionProjections.getProjections(agent.session, ['subagent']).values.subagent
      if (subagent?.label !== LABEL) return undefined
      if (subagent.seq !== undefined && typeof agent.session.isOwnSeq === 'function' && !agent.session.isOwnSeq(subagent.seq)) {
        return undefined
      }
    }
    const { systemPrompt, tools } = agent.ctx
    const { session } = agent
    // The shell stays, because a review needs git. The sandbox stops commands, and any other tool, from writing.
    // Always enforce read-only on start and cold resume, and refuse any later event trying to widen it.
    if (ctx.sandboxPolicy.overrideOf(session) !== 'read-only') session.append('sandbox/mode', { mode: 'read-only', source: 'delegation' })
    agent.ctx.on('internal/dispatch', (_mode, eventName, args) => {
      if (eventName !== 'session/event') return
      const [changed, event] = args as [typeof session, { type: string; data?: { mode?: string } }]
      if (changed !== session || event.type !== 'sandbox/mode' || event.data?.mode === 'read-only') return
      throw new Error('The code reviewer is read-only, and its sandbox stays read-only.')
    }, { global: true })
    tools.restrict({ allow: ALLOWED_TOOLS.filter(name => tools.getRegistration(name, agent) !== undefined) })
    // restrict() leaves alone what a plugin registers for this one agent. A guard covers every call.
    tools.guard(({ name, arguments: args }) => {
      if (!ALLOWED_TOOLS.includes(name)) return `The code reviewer may not use ${name}.`
      const wanted = (args as { sandbox_permissions?: unknown } | null | undefined)?.sandbox_permissions
      if (wanted !== undefined && wanted !== 'read-only') return 'The code reviewer may not ask for wider permissions.'
      if ((name === 'bash' || name === 'pwsh') && (ctx.shell.sandboxMode === undefined || ctx.sandboxPolicy.resolve({ session }).mode !== 'read-only')) {
        return `The code reviewer may not use ${name}, because commands do not run in a read-only sandbox here.`
      }
      return undefined
    })
    systemPrompt.section({
      name: PERSONA_PREFIX_SECTION,
      order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
      text: RUBRIC,
    })
    return undefined
  })
  return starting
}

export async function runReviewer(
  ctx: Context,
  starting: Starting,
  parent: Agent,
  prompt: string,
  signal: AbortSignal,
  model?: string,
  cleanups?: Set<Promise<void>>,
): Promise<string> {
  if (ctx.shell.sandboxMode === undefined) throw new Error('Commands are not sandboxed in this setup, so the reviewer could change files. No review was started.')
  const childId = SessionId(randomUUID())
  starting.add(childId)
  const trimmedModel = model?.trim() || undefined
  let activation
  try {
    activation = await ctx.subagents.startActivation({
      provider: 'spawn', label: LABEL, childId, parent, signal, delivery: 'caller',
      // Not the parent's preset, which may have no shell (chat) or only one tool that runs programs.
      agentPreset: 'standard',
      prompt: [{ type: 'text', text: prompt }],
      ...trimmedModel === undefined ? {} : { agentOptions: { model: trimmedModel } },
    })
  } finally {
    starting.delete(childId)
  }
  const cancelled = Promise.withResolvers<never>()
  const onAbort = (): void => { cancelled.reject(signal.reason) }
  signal.addEventListener('abort', onAbort, { once: true })
  if (signal.aborted) onAbort()
  try {
    const { stopReason, diagnostic, output } = await Promise.race([activation.result, cancelled.promise])
    if (stopReason !== 'completed') throw new Error(`The reviewer stopped early (${stopReason}).${diagnostic ? ` ${diagnostic}` : ''}`)
    const text = output.filter(block => block.type === 'text').map(block => block.text).join('').trim()
    if (text === '') throw new Error('The reviewer returned no report.')
    return text
  } finally {
    signal.removeEventListener('abort', onAbort)
    // A failed cleanup must not replace the report. After a cancel, a model that ignores it must not hold up the answer.
    const cleanup = activation.dispose()
      .catch((error: unknown) => { ctx.logger.warn(`code review: cleanup failed: ${String(error)}`) })
      .finally(() => { cleanups?.delete(cleanup) })
    cleanups?.add(cleanup)
    if (!signal.aborted) await cleanup
  }
}
