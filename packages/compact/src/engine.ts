/**
 * SmartCompactionEngine: orchestrates manual /compact, proactive auto-compact
 * (with reactive tail retention and clamping ahead of stock compaction-basic),
 * model-switch pressure checks, and overflow/cut-reply recovery.
 */
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection, PreStepDecision, RequestFinishAction, RequestFinishPayload } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandId } from '@deepseek-ai/dsh-commands'
import {
  compactCheckpointSource,
  ManualCompactionError,
  type CompactionId,
  type CompactionResult,
} from '@deepseek-ai/dsh-compaction'
import type { ToolResultPruner } from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import {
  CONTEXT_WINDOW_EXCEEDED_CODE,
  createUserMessage,
  errorChain,
  LlmError,
  type LlmCallConfig,
  type ToolResultMessage,
  type UserMessage,
} from '@deepseek-ai/dsh-llm'
import type { EpochHeader, Session, SessionEvent, SessionSeq } from '@deepseek-ai/dsh-session'
import type { TokenMeasurement } from '@deepseek-ai/dsh-token-meter'
import type {} from '@deepseek-ai/dsh-tools'
import { runPostCompactHooks, runPreCompactHooks, type HookTrigger } from './hooks.ts'
import { computeBudgets, SessionGuard, TRIM_TARGET_RATIO, userMessageBudget, type BudgetInput, type CompactBudgets } from './policy.ts'
import { buildCompactPrompt, frameCheckpoint } from './prompt.ts'
import {
  assertNoActiveCompaction,
  buildReplayInput,
  collectUserMessages,
  collectWorkState,
  DEFAULT_TOOL_RESULT_LIMITS,
  estimateToolsTokens,
  inspectCompactionEntryState,
  OMISSION_NOTE_TOKENS,
  oldestToOmit,
  planTrim,
  quoteRecentDialogue,
  quoteUserMessages,
  selectCompactRange,
  shortenedResultMessage,
  systemHead,
  validateSurfaceRegion,
  type SurfaceRangeSelection,
  type ToolResultLimits,
  type ToolResultTrim,
} from './range.ts'
import { formatTokens, type CompactConfigDefaults, type ResolvedSettings, type SettingsStore } from './settings.ts'
import {
  isSummarySizeFailure,
  OMISSION_NOTE,
  summarizeConversation,
  SummaryCutError,
  SummarySpend,
  SummaryTooLargeError,
  type SummarizationInput,
  type SummaryConfig,
  type SummaryResult,
  type SummaryRoute,
} from './summarizer.ts'

export interface EngineConfig extends CompactConfigDefaults, SummaryConfig {
  maxSummaryOmissions?: number
  maxOverflowRetries?: number
  toolResultLimits?: Partial<ToolResultLimits>
}

interface PreparedCompaction extends SurfaceRangeSelection {
  readonly measurement: TokenMeasurement
  readonly selectedNodes: TokenMeasurement['nodes']
  readonly shadowedTokenCount: number
  readonly shadowedRouteTokenCount: number
  readonly omittedSeqs: readonly SessionSeq[]
  readonly toolResultLimits?: ToolResultLimits
  readonly inputSeqs: readonly SessionSeq[]
  readonly nodeTokens: readonly number[]
  readonly fixedTokens: number
  readonly inputScale: number
  readonly input: SummarizationInput
}

interface TransactionOptions {
  readonly owner: 'current-turn' | null
  readonly stability: 'whole-surface' | 'selected-span'
  readonly trigger: HookTrigger
  readonly customInstructions?: string
  readonly hookInstructions?: string
  readonly sourceCommandId?: CommandId
  readonly quoteTokens: number
  readonly userMessageTokens: number
  readonly checkpointLimitTokens?: number
  readonly maxSummaryOmissions: number
  readonly toolResultLimits: ToolResultLimits
  readonly flush?: () => Promise<void>
}

interface TransactionFailure {
  readonly error: unknown
  readonly stage: 'summary' | 'commit'
}

function completeRoute(route: { provider?: string; model?: string } | undefined): SummaryRoute | undefined {
  if (!route?.provider || !route.model) return undefined
  return { provider: route.provider, model: route.model }
}

function routedTarget(session: Session): SummaryRoute | undefined {
  return completeRoute(session.requestHeader()?.config)
}

function lastAnsweredRoute(session: Session): SummaryRoute | undefined {
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(seq as SessionSeq)
    if (event?.type === 'assistant/message') {
      const route = completeRoute(event.data.message.source)
      if (route) return route
    }
  }
  return undefined
}

function modelSteps(session: Session): number {
  let steps = 0
  for (let seq = 0; seq < session.seq; seq += 1) {
    if (session.eventAt(seq as SessionSeq)?.type === 'assistant/message') steps += 1
  }
  return steps
}

function conversationTarget(agent: Agent): SummaryRoute | undefined {
  return lastAnsweredRoute(agent.session) ?? routedTarget(agent.session) ?? completeRoute(agent.options)
}

function switchedHeader(previous: EpochHeader | undefined, selection: Readonly<ModelSelection>): EpochHeader | undefined {
  if (previous === undefined || completeRoute(previous.config) === undefined) return undefined
  if (previous.config.provider === selection.provider && previous.config.model === selection.model) return undefined
  const config: LlmCallConfig = { ...previous.config, ...selection }
  if (selection.reasoningEffort === undefined) delete config.reasoningEffort
  if (previous.adapterDefaults?.maxTokens === true) delete config.maxTokens
  const header: EpochHeader = { ...previous, config }
  delete header.adapterDefaults
  return header
}

function reservedCompletionTokens(header: EpochHeader, defaultMaxTokens: number | undefined): number {
  return header.config.maxTokens ?? defaultMaxTokens ?? 0
}

function inputLimit(error: unknown, prepared: PreparedCompaction): number | undefined {
  if (error instanceof SummaryTooLargeError) return error.inputBudgetTokens
  if (error instanceof SummaryCutError && error.roomHelps) {
    // Half of the messages. The prompt and the tools stay, and in a small window they can be most of the input.
    const fixed = prepared.inputScale * prepared.fixedTokens
    return Math.floor(fixed + (prepared.input.inputTokens - fixed) / 2)
  }
  if (error instanceof LlmError && error.code === CONTEXT_WINDOW_EXCEEDED_CODE) {
    return Math.floor(prepared.input.inputTokens / 2)
  }
  return undefined
}

/**
 * Whether the agent has the engine's tools for reading earlier events, which `@bundsh/session-search` turns on and the user
 * can turn off. The tools of a request do not tell: in Agent Mode they are only `run_code`, whose programs call the others.
 */
function canReadEvents(agent: Agent): boolean {
  return ['session_event_search', 'session_event_read'].every(name => agent.ctx.tools.getRegistration(name, agent) !== undefined)
}

function throwManualFailure(failure: TransactionFailure): never {
  if (failure.stage === 'commit') {
    throw new ManualCompactionError('commit', 'manual compaction did not commit cleanly', { cause: failure.error })
  }
  if (failure.error instanceof SurfaceChangedError) {
    throw new ManualCompactionError('changed', 'the compacted history changed during manual compaction', { cause: failure.error })
  }
  throw new ManualCompactionError('summary', 'manual compaction could not produce a smaller summary', { cause: failure.error })
}

class SurfaceChangedError extends Error {}

export class SmartCompactionEngine {
  readonly guard = new SessionGuard<Agent>()
  private readonly overflowRetries = new WeakMap<Agent, number>()
  private readonly overflowAgents = new WeakMap<Session, Agent>()
  private readonly warnedThreshold = new WeakMap<Agent, number>()
  private readonly toolResultLimits: ToolResultLimits
  private readonly maxSummaryOmissions: number
  private readonly maxOverflowRetries: number
  /** Becomes true automatically if the engine emits the compaction/before-auto handoff event. */
  engineSupportsHandoff = false

  constructor(
    private readonly ctx: Context,
    readonly settings: SettingsStore,
    private readonly config: EngineConfig = {},
  ) {
    this.toolResultLimits = {
      thresholdChars: config.toolResultLimits?.thresholdChars ?? DEFAULT_TOOL_RESULT_LIMITS.thresholdChars,
      headChars: config.toolResultLimits?.headChars ?? DEFAULT_TOOL_RESULT_LIMITS.headChars,
      tailChars: config.toolResultLimits?.tailChars ?? DEFAULT_TOOL_RESULT_LIMITS.tailChars,
    }
    this.maxSummaryOmissions = config.maxSummaryOmissions ?? 3
    this.maxOverflowRetries = config.maxOverflowRetries ?? 1
  }

  resolveSettings(): ResolvedSettings {
    return this.settings.resolve(process.env, {
      ...(this.config.autoCompactEnabled === undefined ? {} : { autoCompactEnabled: this.config.autoCompactEnabled }),
      ...(this.config.mode === undefined ? {} : { mode: this.config.mode }),
    })
  }

  markEngineHandoff(): void {
    this.engineSupportsHandoff = true
  }

  private prunerFor(agent: Agent): ToolResultPruner | undefined {
    try {
      const presets = this.ctx.get('agentPresets') as {
        serviceFor?: (a: Agent, name: string) => ToolResultPruner | undefined
      } | undefined
      return presets?.serviceFor?.(agent, 'toolResultPruner')
    } catch {
      return undefined
    }
  }

  async resolveBudgets(
    agent: Agent,
    header: EpochHeader | undefined,
    signal?: AbortSignal,
  ): Promise<{ input: BudgetInput; budgets: CompactBudgets; target: SummaryRoute; settings: ResolvedSettings } | null> {
    const target = header ? completeRoute(header.config) : conversationTarget(agent)
    if (!target) return null
    const info = await this.ctx.llm.resolveModelInfo(target.provider, target.model, signal)
    if (info.context === undefined) return null
    const settings = this.resolveSettings()
    const reserved = header ? reservedCompletionTokens(header, info.defaultMaxTokens) : (info.defaultMaxTokens ?? 0)
    const input: BudgetInput = {
      modelContextWindow: info.context.contextWindow,
      reservedOutputTokens: reserved,
      settings,
      clampToStockBasic: !this.engineSupportsHandoff,
    }
    return { input, budgets: computeBudgets(input), target, settings }
  }

  onAgentStatus(agent: Agent, status: string): void {
    if (status === 'idle') this.overflowRetries.delete(agent)
  }

  onSessionEvent(session: Session, event: SessionEvent): void {
    if (event.type !== 'assistant/message') return
    const agent = this.overflowAgents.get(session)
    if (agent !== undefined) this.overflowRetries.delete(agent)
  }

  async handlePreStep(
    payload: { agent: Agent; signal: AbortSignal; modelSelection: Readonly<ModelSelection> },
    next: () => Promise<PreStepDecision>,
  ): Promise<PreStepDecision> {
    const { agent, signal, modelSelection } = payload
    if (signal.aborted) return next()

    const switched = switchedHeader(agent.session.requestHeader(), modelSelection)
    if (switched !== undefined) {
      const settings = this.resolveSettings()
      if (!settings.compactDisabled && settings.autoCompactEnabled) {
        try {
          const result = await this.runPressureCheck(agent, switched, signal, true)
          if (result !== null) this.logResult(result, 'model switch')
        } catch (error) {
          signal.throwIfAborted()
          const message = error instanceof Error ? error.message : String(error)
          throw new LlmError(
            `Cannot switch to ${modelSelection.provider}/${modelSelection.model}: context compaction failed: ${message}. `
            + 'The previous request model is preserved; retry or select a model with a larger context window.',
            'MODEL_SWITCH_COMPACTION_FAILED',
            { cause: error },
          )
        }
      }
      return next()
    }

    const header = agent.session.requestHeader()
    if (header !== undefined && routedTarget(agent.session) !== undefined) {
      try {
        const result = await this.runPressureCheck(agent, header, signal, false)
        if (result !== null) this.logResult(result, 'auto')
      } catch (error) {
        if (signal.aborted) throw error
        const message = error instanceof Error ? error.message : String(error)
        this.ctx.logger.warn(`compact: automatic compaction failed: ${message}; continuing the turn`)
      }
    }
    return next()
  }

  /** The engine's protocol for a cut: the price of the replaced event, then its replacement right after it. */
  private commitTrims(session: Session, trims: readonly ToolResultTrim[]): void {
    for (const { seq, event, original, message } of trims) {
      session.append('compaction/prune', {
        shadowedRange: { start: seq, end: seq },
        shadowedSeqs: [seq],
        shadowedTokenCount: this.ctx.tokenMeter.estimateMessage(original),
      })
      session.append('tool/result', { ...event.data, message }, {
        surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq },
        sourceEventSeqs: [seq],
      })
    }
  }

  private userMessageTokens(session: Session, settings: ResolvedSettings): number {
    const window = session.requestContext()?.contextWindow
    const chosen = settings.autoCompactWindow
    return userMessageBudget(typeof chosen === 'number' && window !== undefined ? Math.min(chosen, window) : window)
  }

  private async runPressureCheck(
    agent: Agent,
    header: EpochHeader,
    signal: AbortSignal,
    requireBelowThreshold: boolean,
  ): Promise<CompactionResult | null> {
    const resolved = await this.resolveBudgets(agent, header, signal)
    if (!resolved) return null
    const { budgets, target, settings } = resolved
    const targetKey = `${target.provider}/${target.model}`

    if (settings.compactDisabled || !settings.autoCompactEnabled) return null
    if (budgets.reactiveOnly && !requireBelowThreshold) return null

    const meter = this.ctx.tokenMeter
    let measurement = meter.measure(agent.session, header)

    if (measurement.totalTokens >= budgets.warnThreshold && measurement.totalTokens < budgets.threshold) {
      const lastWarn = this.warnedThreshold.get(agent)
      if (lastWarn !== budgets.warnThreshold) {
        this.warnedThreshold.set(agent, budgets.warnThreshold)
        this.ctx.logger.warn(
          `compact: context at ~${formatTokens(measurement.totalTokens)} tokens `
          + `(auto-compact fires at ~${formatTokens(budgets.threshold)}, blocks at ~${formatTokens(budgets.blockThreshold)})`,
        )
      }
    }

    if (measurement.totalTokens < budgets.threshold) return null

    assertNoActiveCompaction(agent.session, 'automatic compaction')

    const roomy = Math.floor(budgets.threshold * TRIM_TARGET_RATIO)
    const leftAfter = (selected: SurfaceRangeSelection): number => measurement.totalTokens - selected.tokens
    let range = selectCompactRange(agent.session, measurement, {
      retainTokens: requireBelowThreshold ? 0 : budgets.retainTokens,
      keepUnread: true,
    })
    // In a small window, kept turns would fill it again within a few replies.
    if (range?.strategy === 'reactive' && leftAfter(range) > roomy) {
      range = selectCompactRange(agent.session, measurement, { retainTokens: 0, keepUnread: true }) ?? range
    }
    const pruner = this.prunerFor(agent)
    const paused = this.guard.isPaused(agent, targetKey)

    // Cutting old results ends the provider's cache reuse from the first one on, and a summary should read them whole.
    // So cut only when that leaves enough room to be worth it. If a summary would not either, or a pause means that
    // this plugin will not write one, any room will do.
    if (range !== null && pruner !== undefined) {
      const { trims, freedTokens } = planTrim(
        agent.session,
        measurement.nodes,
        range.shadowedSeqs,
        pruner.config,
        message => meter.estimateMessage(message),
        canReadEvents(agent),
      )
      const target = leftAfter(range) > roomy || (paused !== null && !requireBelowThreshold) ? budgets.threshold - 1 : roomy
      if (trims.length > 0 && measurement.totalTokens - freedTokens <= target) {
        this.commitTrims(agent.session, trims)
        this.ctx.logger.info(`compact: cut ${trims.length} old tool results (~${formatTokens(freedTokens)} tokens), no summary needed`)
        return null
      }
    }

    if (paused !== null && !requireBelowThreshold) {
      this.ctx.logger.warn(
        paused === 'thrashing'
          ? 'compact: autocompact is thrashing (3 rapid refills in a row); pausing automatic summaries until /compact or model switch'
          : 'compact: circuit breaker open after 3 consecutive failures; pausing automatic summaries until /compact or model switch',
      )
      return null
    }

    const hook = await runPreCompactHooks(this.ctx, { agent, trigger: 'auto', signal })
    if (hook.blocked) {
      this.ctx.logger.warn(
        `compact: Compaction blocked by PreCompact hook${hook.reason ? `: ${hook.reason}` : ''}`,
      )
      return null
    }

    if (range === null) {
      pruner?.pruneSession(agent.session)
      measurement = meter.measure(agent.session, header)
      if (!requireBelowThreshold || measurement.totalTokens < budgets.threshold) return null
      throw new Error(
        `no safe compaction range can reduce context below threshold (${measurement.totalTokens} >= ${budgets.threshold})`,
      )
    }

    const hookInstructions = hook.additionalInstructions.join('\n\n')
    const quoteTokens = range.strategy === 'full' ? budgets.quoteTokens : 0

    let outcome: { result: CompactionResult; summaryText: string }
    try {
      outcome = await this.runTransaction(agent, range, {
        owner: 'current-turn',
        stability: 'whole-surface',
        trigger: 'auto',
        ...(hookInstructions ? { hookInstructions } : {}),
        quoteTokens,
        userMessageTokens: userMessageBudget(budgets.window),
        checkpointLimitTokens: budgets.threshold - (measurement.totalTokens - range.tokens),
        maxSummaryOmissions: this.maxSummaryOmissions,
        toolResultLimits: this.toolResultLimits,
      }, signal)
    } catch (error) {
      if (!signal.aborted) {
        const opened = this.guard.recordFailure(agent, targetKey, isSummarySizeFailure(error))
        if (opened) {
          this.ctx.logger.warn(
            `compact: circuit breaker opened for ${targetKey} after repeated failures; `
            + 'run /compact or switch models to resume automatic summaries',
          )
        }
      }
      throw error
    }

    await this.firePostCompact(agent, 'auto', outcome.summaryText, signal)

    measurement = meter.measure(agent.session, header)
    if (measurement.totalTokens >= budgets.threshold && pruner !== undefined) {
      // What is left are the kept turns and unread results, which only a cut can make smaller.
      pruner.pruneSession(agent.session)
      measurement = meter.measure(agent.session, header)
    }
    if (measurement.totalTokens >= budgets.threshold) {
      if (!signal.aborted) {
        const opened = this.guard.recordFailure(agent, targetKey, false)
        if (opened) {
          this.ctx.logger.warn(
            `compact: circuit breaker opened for ${targetKey} after repeated failures; `
            + 'run /compact or switch models to resume automatic summaries',
          )
        }
      }
      throw new Error(
        `compaction still above threshold (${measurement.totalTokens} estimated tokens >= threshold ${budgets.threshold})`,
      )
    }

    const thrashing = this.guard.recordSuccess(agent, targetKey, 'auto', modelSteps(agent.session))
    if (thrashing) {
      this.ctx.logger.warn(
        'compact: Autocompact is thrashing (3 compactions in a row refilled within 3 model replies); '
        + 'pausing automatic summaries until /compact or model switch',
      )
    }
    this.warnedThreshold.delete(agent)

    return outcome.result
  }

  async handleRequestFinish(
    payload: RequestFinishPayload,
    next: () => Promise<RequestFinishAction>,
  ): Promise<RequestFinishAction> {
    const { agent, reason, signal } = payload
    const cut = reason.kind === 'max-tokens' && reason.maxTokens !== undefined
    const overflowed = (reason.kind === 'error' || reason.kind === 'aborted')
      && reason.failure.code === CONTEXT_WINDOW_EXCEEDED_CODE
    if ((!cut && !overflowed) || signal.aborted) return next()

    const settings = this.resolveSettings()
    if (settings.compactDisabled) return next()

    this.overflowAgents.set(agent.session, agent)
    const target = routedTarget(agent.session)
    if (!target) return next()

    const retries = this.overflowRetries.get(agent) ?? 0
    if (retries >= this.maxOverflowRetries) return next()

    const recover = async (): Promise<boolean> => {
      const generation = agent.session.surface.replaceGeneration
      let outcome: { result: CompactionResult; summaryText: string } | null = null
      try {
        const hook = await runPreCompactHooks(this.ctx, { agent, trigger: 'overflow', signal })
        if (hook.blocked) {
          this.ctx.logger.warn(
            `compact: Compaction blocked by PreCompact hook${hook.reason ? `: ${hook.reason}` : ''}`,
          )
          return false
        }
        this.prunerFor(agent)?.pruneSession(agent.session)
        const measurement = this.ctx.tokenMeter.measure(agent.session)
        const range = selectCompactRange(agent.session, measurement, { retainTokens: 0, keepUnread: false })
        if (range === null) return !signal.aborted && agent.session.surface.replaceGeneration > generation
        const hookInstructions = hook.additionalInstructions.join('\n\n')
        outcome = await this.runTransaction(agent, range, {
          owner: 'current-turn',
          stability: 'whole-surface',
          trigger: 'overflow',
          ...(hookInstructions ? { hookInstructions } : {}),
          quoteTokens: 0,
          userMessageTokens: this.userMessageTokens(agent.session, settings),
          maxSummaryOmissions: this.maxSummaryOmissions,
          toolResultLimits: this.toolResultLimits,
        }, signal)
        const targetKey = `${target.provider}/${target.model}`
        this.guard.recordSuccess(agent, targetKey, 'overflow', modelSteps(agent.session))
        this.logResult(outcome.result, 'context overflow recovery')
        await this.firePostCompact(agent, 'overflow', outcome.summaryText, signal)
        return true
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (!signal.aborted && agent.session.surface.replaceGeneration > generation) {
          this.ctx.logger.warn(`compact: overflow compaction failed after partial progress (${message}); retrying`)
          return true
        }
        this.ctx.logger.warn(`compact: overflow compaction failed (${message})`)
        return false
      }
    }

    if (cut) {
      if (selectCompactRange(agent.session, this.ctx.tokenMeter.measure(agent.session), { retainTokens: 0, keepUnread: false }) === null) {
        return next()
      }
      this.overflowRetries.set(agent, retries + 1)
      return { kind: 'retry', beforeResend: async () => { await recover() } }
    }
    if (!await recover()) return next()
    this.overflowRetries.set(agent, retries + 1)
    return { kind: 'retry' }
  }

  async compactManual(
    agent: Agent,
    signal: AbortSignal,
    sourceCommandId?: CommandId,
    customInstructions?: string,
  ): Promise<CompactionResult | null> {
    const settings = this.resolveSettings()
    if (settings.compactDisabled) {
      throw new ManualCompactionError('cancelled', 'Compaction is disabled by DISABLE_COMPACT.')
    }
    signal.throwIfAborted()
    let pending: Promise<{ result: CompactionResult; summaryText: string } | null>
    try {
      pending = agent.runMaintenance(async (agentSignal) => {
        const operationSignal = AbortSignal.any([agentSignal, signal])
        try {
          operationSignal.throwIfAborted()
          const measurement = this.ctx.tokenMeter.measure(agent.session)
          const range = selectCompactRange(agent.session, measurement, { retainTokens: 0, keepUnread: true })
          if (range === null) {
            assertNoActiveCompaction(agent.session, 'manual compaction')
            return null
          }
          const hook = await runPreCompactHooks(this.ctx, {
            agent,
            trigger: 'manual',
            ...(customInstructions ? { customInstructions } : {}),
            signal: operationSignal,
          })
          if (hook.blocked) {
            throw new ManualCompactionError(
              'cancelled',
              `Compaction blocked by PreCompact hook${hook.reason ? `: ${hook.reason}` : ''}`,
            )
          }
          const hookInstructions = hook.additionalInstructions.join('\n\n')
          const result = await this.runTransaction(agent, range, {
            owner: null,
            stability: 'selected-span',
            trigger: 'manual',
            ...(customInstructions ? { customInstructions } : {}),
            ...(hookInstructions ? { hookInstructions } : {}),
            ...(sourceCommandId === undefined ? {} : { sourceCommandId }),
            quoteTokens: 0,
            userMessageTokens: this.userMessageTokens(agent.session, settings),
            maxSummaryOmissions: this.maxSummaryOmissions,
            toolResultLimits: this.toolResultLimits,
            flush: async () => { await this.ctx.sessions.flush(agent.session) },
          }, operationSignal)
          const target = conversationTarget(agent)
          this.guard.recordSuccess(agent, target ? `${target.provider}/${target.model}` : 'manual', 'manual', 0)
          this.warnedThreshold.delete(agent)
          await this.firePostCompact(agent, 'manual', result.summaryText, operationSignal)
          return result
        } catch (error) {
          if (agentSignal.aborted && operationSignal.reason === agentSignal.reason) {
            throw new ManualCompactionError('cancelled', 'manual compaction was cancelled', { cause: error })
          }
          operationSignal.throwIfAborted()
          throw error
        }
      })
    } catch (error) {
      if (error instanceof ManualCompactionError || signal.aborted) throw error
      throw new ManualCompactionError(
        'busy',
        'manual compaction requires an idle agent with no waking queued work',
        { cause: error },
      )
    }
    const outcome = await pending
    return outcome?.result ?? null
  }

  private async firePostCompact(agent: Agent, trigger: HookTrigger, summary: string, signal: AbortSignal): Promise<void> {
    try {
      await runPostCompactHooks(this.ctx, { agent, trigger, summary, signal })
    } catch (error) {
      this.ctx.logger.warn(`compact: PostCompact hook failed: ${String(error)}`)
    }
  }

  private logResult(result: CompactionResult, trigger: string): void {
    this.ctx.logger.info(
      `compact (${trigger}): shadowed ${result.shadowedSeqs.length} surface nodes `
      + `(seqs ${result.shadowedRange.start}-${result.shadowedRange.end}, ~${result.shadowedTokenCount} tokens)`,
    )
  }

  private prepareCompaction(
    session: Session,
    selection: Omit<SurfaceRangeSelection, 'tokens' | 'strategy'> & { strategy: 'reactive' | 'full'; tokens: number },
    previous: Partial<Pick<PreparedCompaction, 'omittedSeqs' | 'toolResultLimits' | 'inputScale'>> = {},
  ): PreparedCompaction {
    const measurement = this.ctx.tokenMeter.measure(session)
    const selectedNodes = measurement.nodes.slice(selection.startIdx, selection.endIdx + 1)
    if (selectedNodes.length !== selection.shadowedSeqs.length
      || selectedNodes.some((node, index) => node.seq !== selection.shadowedSeqs[index])) {
      throw new SurfaceChangedError('compact: selected surface changed before summarization began')
    }
    const omittedSeqs = previous.omittedSeqs ?? []
    const omitted = new Set(omittedSeqs)
    const inputSeqs = selection.shadowedSeqs.filter(seq => !omitted.has(seq))
    const shortened = new Map<SessionSeq, ToolResultMessage>()
    const nodeTokens = selectedNodes.map((node) => {
      const cut = previous.toolResultLimits === undefined || omitted.has(node.seq)
        ? undefined
        : shortenedResultMessage(session, node.seq, previous.toolResultLimits)
      if (cut === undefined) return node.tokens
      shortened.set(node.seq, cut)
      return node.tokens - node.heuristicTokens + this.ctx.tokenMeter.estimateMessage(cut)
    })
    const toolsTokens = estimateToolsTokens(session.requestHeader())
    const head = measurement.nodes[0]!
    const fixedTokens = toolsTokens + (systemHead(session, head.seq) === undefined ? 0 : head.tokens)
    const inputScale = previous.inputScale
      ?? Math.max(1, measurement.totalTokens / Math.max(1, toolsTokens + measurement.surfaceTokens))
    const replay = buildReplayInput(session, inputSeqs, shortened)
    const regionAt = replay.messages[0]?.role === 'system' ? 1 : 0
    const noted = omittedSeqs.length > 0 && replay.messages[regionAt]?.role !== 'user'
    const keptNodeTokens = selectedNodes.reduce(
      (total, node, index) => total + (omitted.has(node.seq) ? 0 : (nodeTokens[index] ?? 0)),
      noted ? OMISSION_NOTE_TOKENS : 0,
    )
    return {
      ...selection,
      measurement,
      selectedNodes,
      shadowedTokenCount: selectedNodes.reduce((total, node) => total + node.heuristicTokens, 0),
      shadowedRouteTokenCount: selectedNodes.reduce((total, node) => total + node.tokens, 0),
      omittedSeqs,
      ...(shortened.size === 0 ? {} : { toolResultLimits: previous.toolResultLimits }),
      inputSeqs,
      nodeTokens,
      fixedTokens,
      inputScale,
      input: {
        ...replay,
        ...(noted ? { messages: [...replay.messages.slice(0, regionAt), OMISSION_NOTE, ...replay.messages.slice(regionAt)] } : {}),
        inputTokens: Math.ceil(inputScale * (fixedTokens + keptNodeTokens)),
      },
    }
  }

  private assertStable(session: Session, prepared: PreparedCompaction, wholeSurface: boolean): void {
    if (wholeSurface) {
      const current = this.ctx.tokenMeter.measure(session)
      if (!isDeepStrictEqual(current.nodes, prepared.measurement.nodes)) {
        throw new SurfaceChangedError('compact: session surface changed during summarization')
      }
      return
    }
    let current: Omit<SurfaceRangeSelection, 'tokens' | 'strategy'>
    try {
      current = validateSurfaceRegion(session, prepared.start, prepared.end)
    } catch (error) {
      throw new SurfaceChangedError('compact: the selected span is no longer a valid replacement target', { cause: error })
    }
    if (!isDeepStrictEqual([...current.shadowedSeqs], [...prepared.shadowedSeqs])) {
      throw new SurfaceChangedError('compact: the selected span changed during summarization')
    }
    const measured = this.ctx.tokenMeter.measure(session).nodes.slice(current.startIdx, current.endIdx + 1)
    if (!isDeepStrictEqual(measured, prepared.selectedNodes)) {
      throw new SurfaceChangedError('compact: the selected span was rewritten during summarization')
    }
  }

  private async runTransaction(
    agent: Agent,
    selection: SurfaceRangeSelection,
    options: TransactionOptions,
    signal: AbortSignal,
  ): Promise<{ result: CompactionResult; summaryText: string }> {
    const { session } = agent
    if (options.owner === null) signal.throwIfAborted()
    validateSurfaceRegion(session, selection.start, selection.end)
    const entryState = inspectCompactionEntryState(session)
    assertNoActiveCompaction(session, 'compaction')

    let owner: number | null
    if (options.owner === null) {
      if (entryState.openTurn !== null) {
        throw new ManualCompactionError('busy', 'manual compaction: the session already has an open turn')
      }
      owner = null
    } else {
      if (entryState.openTurn === null) {
        throw new Error('compact: no open turn — automatic compaction events must be enclosed in a turn')
      }
      owner = entryState.openTurn
    }

    const compactionId = brandString<CompactionId>(randomUUID())
    const lifecycle = {
      compactionId,
      ...(options.sourceCommandId === undefined ? {} : { sourceCommandId: options.sourceCommandId }),
      turn: owner,
    }
    const startEvent = session.append('compaction/start', lifecycle)
    const wholeSurface = options.stability === 'whole-surface'
    const compactPrompt = buildCompactPrompt({
      ...(options.customInstructions ? { customInstructions: options.customInstructions } : {}),
      ...(options.hookInstructions ? { hookInstructions: options.hookInstructions } : {}),
    })

    let failure: TransactionFailure | undefined
    let flushFailure: unknown
    let output: { result: CompactionResult; summaryText: string } | undefined
    let closed = false
    let closing = false
    let stage: TransactionFailure['stage'] = 'summary'

    try {
      let prepared = this.prepareCompaction(session, selection)
      let toolResultLimits: ToolResultLimits | undefined = options.toolResultLimits
      let omissionsLeft = options.maxSummaryOmissions
      let summaryResult: SummaryResult
      const spend = new SummarySpend()

      for (;;) {
        signal.throwIfAborted()
        try {
          summaryResult = await summarizeConversation(
            this.ctx,
            this.config,
            prepared.input,
            compactPrompt,
            agent,
            conversationTarget(agent),
            spend,
            signal,
          )
          break
        } catch (error) {
          if (signal.aborted) throw error
          this.assertStable(session, prepared, wholeSurface)
          const recovered = await this.ctx.waterfall('compaction/summary-error', {
            session,
            sourceEventSeqs: prepared.inputSeqs,
            error,
            signal,
          }, () => false)
          if (recovered) {
            const nextSel = { ...validateSurfaceRegion(session, prepared.start, prepared.end), strategy: selection.strategy, tokens: selection.tokens }
            prepared = this.prepareCompaction(session, nextSel, prepared)
            continue
          }
          const limitTokens = inputLimit(error, prepared)
          if (limitTokens === undefined) throw error
          let smaller: PreparedCompaction | undefined
          if (toolResultLimits !== undefined) {
            const nextSel = { ...validateSurfaceRegion(session, prepared.start, prepared.end), strategy: selection.strategy, tokens: selection.tokens }
            const shortened = this.prepareCompaction(session, nextSel, { ...prepared, toolResultLimits })
            toolResultLimits = undefined
            if (shortened.input.inputTokens < prepared.input.inputTokens) smaller = shortened
          }
          if (smaller === undefined && omissionsLeft > 0) {
            omissionsLeft -= 1
            const omittedSeqs = oldestToOmit(
              session,
              prepared.selectedNodes,
              prepared.nodeTokens,
              prepared.fixedTokens,
              prepared.inputScale,
              limitTokens,
            )
            if (omittedSeqs !== undefined && omittedSeqs.length > prepared.omittedSeqs.length) {
              const nextSel = { ...validateSurfaceRegion(session, prepared.start, prepared.end), strategy: selection.strategy, tokens: selection.tokens }
              smaller = this.prepareCompaction(session, nextSel, { ...prepared, omittedSeqs })
            }
          }
          if (smaller === undefined) throw error
          prepared = smaller
        }
      }

      const source = compactCheckpointSource(compactionId, options.sourceCommandId)
      const fileText = (ref: Parameters<typeof this.ctx.llm.fileRequestText>[0]): string => this.ctx.llm.fileRequestText(ref)
      const recoverable = canReadEvents(agent)
      const workState = collectWorkState(session, prepared.shadowedSeqs, session.surface.nodes.slice(prepared.endIdx + 1))
      const written = collectUserMessages(session, prepared.shadowedSeqs, fileText)
      const replaced = buildReplayInput(session, prepared.shadowedSeqs).messages
      const frame = (quoteTokens: number, userTokens: number, withState: boolean = keepsState): { message: UserMessage; tokens: number } => {
        const recent = quoteRecentDialogue(
          replaced,
          quoteTokens,
          message => this.ctx.tokenMeter.estimateMessage(message),
          fileText,
          options.toolResultLimits,
        )
        const unquoted = written.filter(({ text }) => !recent?.userTexts.has(text))
        const userMessages = quoteUserMessages(unquoted, userTokens)
        const message = createUserMessage({
          content: frameCheckpoint(summaryResult.summaryText, recent?.text, {
            ...(userMessages === undefined ? {} : { userMessages }),
            ...(withState ? workState : {}),
            recoverable,
          }),
          source,
        })
        return { message, tokens: this.ctx.tokenMeter.estimateMessage(message) }
      }
      const wanted = options.checkpointLimitTokens ?? Number.POSITIVE_INFINITY
      // The tasks and skills are a help. They must never be why a compaction fails.
      const keepsState: boolean = frame(0, 0, true).tokens < Math.min(prepared.shadowedRouteTokenCount, wanted)
      const bare = frame(0, 0)
      // If even the summary alone is over the trigger, giving up the user's messages would not help either.
      const reachable = bare.tokens < wanted
      const limitTokens = reachable ? Math.min(prepared.shadowedRouteTokenCount, wanted) : prepared.shadowedRouteTokenCount
      const quoteTokens = reachable ? options.quoteTokens : 0
      // The user's words are worth more than the quote, so the quote gives way first.
      const smaller = [
        () => frame(quoteTokens, options.userMessageTokens),
        () => {
          const { tokens } = frame(0, options.userMessageTokens)
          return frame(Math.min(quoteTokens, Math.floor((limitTokens - tokens) / 2)), options.userMessageTokens)
        },
        () => frame(0, options.userMessageTokens),
        () => frame(0, Math.min(options.userMessageTokens, Math.floor((limitTokens - bare.tokens) / 2))),
      ]
      let checkpoint = bare
      for (const attempt of smaller) {
        const candidate = attempt()
        if (candidate.tokens >= limitTokens) continue
        checkpoint = candidate
        break
      }
      const { message: checkpointMessage, tokens: framedTokens } = checkpoint
      if (framedTokens >= prepared.shadowedRouteTokenCount) {
        throw new Error(
          `summary is not smaller than the shadowed content (${framedTokens} estimated framed tokens >= ${prepared.shadowedRouteTokenCount})`,
        )
      }

      if (options.owner === null) signal.throwIfAborted()
      this.assertStable(session, prepared, wholeSurface)
      stage = 'commit'

      const singleCacheCall = summaryResult.mode === 'cache-prefix' && spend.requests === 1
      const summaryEvent = session.append('compaction/summary', {
        compactionId,
        ...(options.sourceCommandId === undefined ? {} : { sourceCommandId: options.sourceCommandId }),
        summary: summaryResult.summaryBlocks,
        rawOutput: summaryResult.rawOutput,
        ...(singleCacheCall ? { llmStreamCall: true as const } : {}),
        shadowedRange: { start: prepared.start, end: prepared.end },
        shadowedSeqs: [...prepared.shadowedSeqs],
        ...(prepared.omittedSeqs.length === 0 ? {} : { omittedSeqs: [...prepared.omittedSeqs] }),
        ...(prepared.toolResultLimits === undefined ? {} : { toolResultLimits: { ...prepared.toolResultLimits } }),
        shadowedTokenCount: prepared.shadowedTokenCount,
        provider: summaryResult.provider,
        model: summaryResult.model,
        maxTokens: summaryResult.maxTokens,
        ...(summaryResult.usage === undefined ? {} : { usage: summaryResult.usage }),
      })
      session.append('user/message', checkpointMessage, {
        surfaceOp: { op: 'replace', startSeq: prepared.start, endSeq: prepared.end },
        sourceEventSeqs: [startEvent.seq, summaryEvent.seq, ...prepared.shadowedSeqs],
      })
      closing = true
      const endEvent = session.append('compaction/end', lifecycle)
      closed = true
      output = {
        summaryText: summaryResult.summaryText,
        result: {
          compactionId,
          ...(options.sourceCommandId === undefined ? {} : { sourceCommandId: options.sourceCommandId }),
          startSeq: startEvent.seq,
          summarySeq: summaryEvent.seq,
          endSeq: endEvent.seq,
          summary: summaryResult.summaryBlocks,
          shadowedRange: { start: prepared.start, end: prepared.end },
          shadowedSeqs: [...prepared.shadowedSeqs],
          shadowedTokenCount: prepared.shadowedTokenCount,
        },
      }
    } catch (error) {
      failure = { error, stage: closing ? 'commit' : stage }
      if (!closing) {
        closing = true
        try {
          session.append('compaction/end', { ...lifecycle, error: errorChain(error) })
          closed = true
        } catch (closeError) {
          failure = { error: closeError, stage: 'commit' }
        }
      }
    }

    if (closed && options.flush !== undefined) {
      try {
        await options.flush()
      } catch (error) {
        flushFailure = error
      }
    }

    if (options.owner === null) signal.throwIfAborted()
    if (failure !== undefined) {
      if (options.owner === null) throwManualFailure(failure)
      throw failure.error
    }
    if (flushFailure !== undefined) {
      throw new ManualCompactionError('persistence', 'manual compaction durability checkpoint failed', { cause: flushFailure })
    }
    return output!
  }
}
