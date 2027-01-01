/**
 * @bundsh/compact — /compact [instructions], /autocompact, reactive tail
 * retention, structured 9-section summarization, and PreCompact/PostCompact
 * event hooks.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-token-meter'
import type {} from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { registerAutoCompactCommand, registerCompactCommandForAgent } from './commands.ts'
import { SmartCompactionEngine } from './engine.ts'
import { createCompactService } from './service.ts'
import { SettingsStore, type CompactMode } from './settings.ts'

export { SmartCompactionEngine } from './engine.ts'
export {
  buildCompactPrompt,
  CHECKPOINT_PREAMBLE,
  extractSummary,
  frameCheckpoint,
  hasToolCalls,
  holdsWholeSummary,
  RETRY_SUMMARY_PROMPT,
  STRIPPED_SYSTEM_PROMPT,
} from './prompt.ts'
export {
  CIRCUIT_BREAKER_LIMIT,
  computeBudgets,
  SessionGuard,
  stockBasicThreshold,
  THRASH_LIMIT,
  THRASH_STEP_WINDOW,
  userMessageBudget,
} from './policy.ts'
export { quoteUserMessages } from './range.ts'
export {
  formatTokens,
  isTruthyEnv,
  parsePctArg,
  parseWindowArg,
  SettingsStore,
} from './settings.ts'
export { describeAutoCompact, offeredWindows, type AutoCompactStatus, type CompactService } from './service.ts'
export { serializeForStrippedFallback, SummarySpend, SummaryTooLargeError } from './summarizer.ts'
export type { HookTrigger, PostCompactPayload, PreCompactOutcome, PreCompactPayload } from './hooks.ts'

export const name = 'bundsh-compact'

export const inject = ['agents', 'agentPresets', 'commands', 'llm', 'sessions', 'tokenMeter', 'tools']

export interface Config {
  autoCompactEnabled?: boolean
  mode?: CompactMode
  maxTokens?: number
  minSummaryTokens?: number
  maxSummaryOmissions?: number
  maxOverflowRetries?: number
  summarizationProvider?: string
  summarizationModel?: string
}

export const Config: z<Config> = z.object({
  autoCompactEnabled: z.boolean(),
  mode: z.union(['reactive', 'full'] as const),
  maxTokens: z.number().step(1).min(1),
  minSummaryTokens: z.number().step(1).min(1),
  maxSummaryOmissions: z.number().step(1).min(0),
  maxOverflowRetries: z.number().step(1).min(0),
  summarizationProvider: z.string(),
  summarizationModel: z.string(),
})

export function apply(ctx: Context, config: Config = {}): void {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const store = new SettingsStore(home, message => ctx.logger.warn(message))
  const engine = new SmartCompactionEngine(ctx, store, config)

  const compactDisposers = new Map<Agent, () => void>()
  const shadowAgent = async (agent: Agent): Promise<void> => {
    if (compactDisposers.has(agent)) return
    try {
      const handle = registerCompactCommandForAgent(engine, agent)
      compactDisposers.set(agent, handle.dispose)
      await handle.ready
    } catch (error) {
      ctx.logger.warn(`compact: could not register /compact for agent ${agent.id}: ${String(error)}`)
    }
  }

  ctx.effect(() => () => {
    for (const dispose of compactDisposers.values()) dispose()
    compactDisposers.clear()
  }, 'bundsh-compact.commands')

  // Shadow /compact for any already-mounted agents as well as newly created ones.
  for (const agent of ctx.agents.list()) void shadowAgent(agent)

  ctx.on('agent/created', async ({ agent }) => {
    await shadowAgent(agent)
  })

  ctx.on('agent/disposed', ({ agent }) => {
    const dispose = compactDisposers.get(agent)
    if (dispose) {
      compactDisposers.delete(agent)
      dispose()
    }
  })

  ctx.on('agent/pre-step', (payload, next) => engine.handlePreStep(payload, next), { prepend: true })
  ctx.on('agent/request-finish', (payload, next) => engine.handleRequestFinish(payload, next), { prepend: true })
  ctx.on('agent/status', ({ agent, status }) => { engine.onAgentStatus(agent, status) })
  ctx.on('session/event', (session, event) => { engine.onSessionEvent(session, event) })

  // Future engine handoff hook: when dsh-bun emits `compaction/before-auto`,
  // SmartCompactionEngine takes full ownership and lifts stock-threshold clamping.
  const events = ctx as unknown as {
    on(event: string, listener: (...args: unknown[]) => unknown): () => void
  }
  events.on('compaction/before-auto', (_payload, next) => {
    engine.markEngineHandoff()
    return { kind: 'handled' }
  })

  registerAutoCompactCommand(ctx, engine)
  ctx.provide('bundshCompact' as never, createCompactService(ctx, engine) as never)
}
