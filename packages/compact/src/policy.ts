/**
 * Threshold budgets (the engine's by default, modeled on Claude Code for a configured window) and per-session circuit breaker /
 * thrashing guard rails.
 */
import type { ResolvedSettings } from './settings.ts'

export const MAX_OUTPUT_RESERVE = 20_000
export const COMPACT_BUFFER_TOKENS = 13_000
export const WARNING_LEAD_TOKENS = 20_000
export const BLOCK_LEAD_TOKENS = 3_000
export const CIRCUIT_BREAKER_LIMIT = 3
export const THRASH_LIMIT = 3
export const THRASH_STEP_WINDOW = 3
export const MAX_REACTIVE_RETAIN_TOKENS = 24_000
export const MAX_QUOTE_TOKENS = 32_768
export const MAX_USER_MESSAGE_TOKENS = 16_000
/** For a model whose window is not known. */
export const DEFAULT_USER_MESSAGE_TOKENS = 8_000
/** A cut that lands above this share of the threshold would be due again a few steps later, and each one costs the cache. */
export const TRIM_TARGET_RATIO = 0.7
/** The defaults of `@deepseek-ai/dsh-compaction-basic`, which exports neither. */
export const STOCK_THRESHOLD_RATIO = 0.8
export const STOCK_MAX_THRESHOLD_TOKENS = 400_000

export interface BudgetInput {
  modelContextWindow: number
  reservedOutputTokens: number
  settings: ResolvedSettings
  /** When true (engines without compaction/before-auto), fire 1 token before stock compaction-basic. */
  clampToStockBasic: boolean
}

export interface CompactBudgets {
  /** Window used for threshold calculation (clamped to modelContextWindow). */
  window: number
  /** Output tokens reserved out of window. */
  outputReserve: number
  /** window - outputReserve. */
  effectiveWindow: number
  /** Claude-style trigger, used when a window or a percentage is configured. */
  claudeThreshold: number
  /** Stock compaction-basic trigger threshold with its default settings. */
  stockThreshold: number
  /** Active threshold: the stock one by default, and one token ahead of it at most while the engine compacts too. */
  threshold: number
  /** True when a configured window or percentage asks for more than the engine allows. */
  clampedByEngine: boolean
  /** Warning line threshold. */
  warnThreshold: number
  /** Hard block threshold near the end of the effective window. */
  blockThreshold: number
  /** True when autoCompactWindow === 'auto' (reactive overflow-only mode). */
  reactiveOnly: boolean
  /** Newest tokens kept intact after the checkpoint in reactive mode. */
  retainTokens: number
  /** Recent dialogue quoted as text inside the checkpoint in full mode. */
  quoteTokens: number
}

/** Room in a checkpoint for the user's own messages. */
export function userMessageBudget(window: number | undefined): number {
  return window === undefined ? DEFAULT_USER_MESSAGE_TOKENS : Math.min(MAX_USER_MESSAGE_TOKENS, Math.floor(window * 0.06))
}

export function stockBasicThreshold(modelContextWindow: number): number {
  return Math.floor(Math.min(modelContextWindow * STOCK_THRESHOLD_RATIO, STOCK_MAX_THRESHOLD_TOKENS))
}

export function computeBudgets({
  modelContextWindow,
  reservedOutputTokens,
  settings,
  clampToStockBasic,
}: BudgetInput): CompactBudgets {
  const reactiveOnly = settings.autoCompactWindow === 'auto'
  const window = typeof settings.autoCompactWindow === 'number'
    ? Math.min(settings.autoCompactWindow, modelContextWindow)
    : modelContextWindow

  const outputReserve = window >= 100_000
    ? Math.min(reservedOutputTokens > 0 ? reservedOutputTokens : MAX_OUTPUT_RESERVE, MAX_OUTPUT_RESERVE)
    : Math.min(
      reservedOutputTokens > 0 ? reservedOutputTokens : Math.floor(window * 0.15),
      Math.floor(window * 0.25),
    )

  const effectiveWindow = Math.max(1, window - outputReserve)
  const buffer = window >= 100_000
    ? COMPACT_BUFFER_TOKENS
    : Math.min(COMPACT_BUFFER_TOKENS, Math.floor(effectiveWindow * 0.15))
  const warnLead = window >= 100_000
    ? WARNING_LEAD_TOKENS
    : Math.min(WARNING_LEAD_TOKENS, Math.floor(effectiveWindow * 0.15))
  const blockLead = window >= 100_000
    ? BLOCK_LEAD_TOKENS
    : Math.min(BLOCK_LEAD_TOKENS, Math.floor(effectiveWindow * 0.05))

  let claudeThreshold = Math.max(1, effectiveWindow - buffer)
  if (settings.autoCompactPct !== undefined) {
    claudeThreshold = Math.min(
      claudeThreshold,
      Math.max(1, Math.floor(effectiveWindow * (settings.autoCompactPct / 100))),
    )
  }

  const stockThreshold = stockBasicThreshold(modelContextWindow)
  const shouldClamp = clampToStockBasic
    && settings.autoCompactEnabled
    && !settings.compactDisabled
    && !reactiveOnly
  const configured = typeof settings.autoCompactWindow === 'number' || settings.autoCompactPct !== undefined
  const wanted = configured ? claudeThreshold : stockThreshold
  const threshold = shouldClamp ? Math.min(wanted, Math.max(1, stockThreshold - 1)) : wanted
  const clampedByEngine = configured && threshold < wanted

  const warnThreshold = Math.max(1, threshold - Math.min(warnLead, Math.floor(threshold * 0.2)))
  const blockThreshold = Math.max(threshold, effectiveWindow - blockLead)
  const retainTokens = settings.mode === 'reactive'
    ? Math.min(MAX_REACTIVE_RETAIN_TOKENS, Math.floor(threshold * 0.15))
    : 0
  const quoteTokens = settings.mode === 'full'
    ? Math.min(MAX_QUOTE_TOKENS, Math.floor(window * 0.16))
    : 0

  return {
    window,
    outputReserve,
    effectiveWindow,
    claudeThreshold,
    stockThreshold,
    threshold,
    clampedByEngine,
    warnThreshold,
    blockThreshold,
    reactiveOnly,
    retainTokens,
    quoteTokens,
  }
}

export type PauseReason = 'circuit-breaker' | 'thrashing'

interface GuardState {
  target: string
  failures: number
  lastAutoStep?: number
  rapidRefills: number
  thrashing: boolean
}

/**
 * Tracks consecutive compaction failures (circuit breaker) and rapid refills
 * (thrashing guard) per agent and routed model target.
 */
export class SessionGuard<K extends object = object> {
  private readonly states = new WeakMap<K, GuardState>()

  private state(key: K, target: string): GuardState {
    const existing = this.states.get(key)
    if (existing && existing.target === target) return existing
    const fresh: GuardState = { target, failures: 0, rapidRefills: 0, thrashing: false }
    this.states.set(key, fresh)
    return fresh
  }

  isPaused(key: K, target: string): PauseReason | null {
    const current = this.states.get(key)
    if (!current || current.target !== target) return null
    if (current.failures >= CIRCUIT_BREAKER_LIMIT) return 'circuit-breaker'
    if (current.thrashing) return 'thrashing'
    return null
  }

  getStatus(key: K, target: string): { failures: number; rapidRefills: number; paused: PauseReason | null } {
    const current = this.states.get(key)
    if (!current || current.target !== target) return { failures: 0, rapidRefills: 0, paused: null }
    return {
      failures: current.failures,
      rapidRefills: current.rapidRefills,
      paused: this.isPaused(key, target),
    }
  }

  /** Record an automatic failure. `tooLarge` trips the circuit breaker immediately. Returns true if newly paused. */
  recordFailure(key: K, target: string, tooLarge = false): boolean {
    const s = this.state(key, target)
    const wasPaused = s.failures >= CIRCUIT_BREAKER_LIMIT
    s.failures = tooLarge ? CIRCUIT_BREAKER_LIMIT : s.failures + 1
    return !wasPaused && s.failures >= CIRCUIT_BREAKER_LIMIT
  }

  /**
   * Record a successful compaction. Manual compaction resets both counters.
   * `step` counts the model's replies in the session. User turns would not do: one turn can hold hundreds of replies,
   * and a context that fills every 20 of them is not thrashing.
   * Returns true if auto-compaction newly entered the thrashing state.
   */
  recordSuccess(key: K, target: string, trigger: 'manual' | 'auto' | 'overflow', step: number): boolean {
    if (trigger === 'manual') {
      this.states.delete(key)
      return false
    }
    const s = this.state(key, target)
    s.failures = 0
    if (trigger !== 'auto') return false
    const wasThrashing = s.thrashing
    if (s.lastAutoStep !== undefined && step - s.lastAutoStep <= THRASH_STEP_WINDOW) {
      s.rapidRefills += 1
    } else {
      s.rapidRefills = 0
    }
    s.lastAutoStep = step
    if (s.rapidRefills >= THRASH_LIMIT) s.thrashing = true
    return !wasThrashing && s.thrashing
  }

  reset(key: K): void {
    this.states.delete(key)
  }
}
