/**
 * The auto-compact limit for other plugins, as the service `bundshCompact`. Plugins may not import each other, so
 * `@bundsh/context` asks for it by name and does without it when this plugin is off.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { SmartCompactionEngine } from './engine.ts'
import { computeBudgets, type BudgetInput, type CompactBudgets } from './policy.ts'
import { MAX_WINDOW_TOKENS, type ResolvedSettings } from './settings.ts'

/** Distance between two offered windows. */
export const WINDOW_STEP_TOKENS = 100_000

export interface AutoCompactStatus {
  /** `overflow`: this plugin waits until the model refuses a request. `off`: it never compacts by itself. */
  mode: 'window' | 'overflow' | 'off'
  /** The chosen window, or null for the model's own. */
  window: number | null
  /** What the context may fill: the chosen window, but never more than the model has. */
  limit: number
  /** Where a compaction starts, or null when nothing starts one. */
  trigger: number | null
  /** Windows that have an effect with this model, smallest first. */
  choices: number[]
  /** The environment variable that decides, so that a choice would do nothing. */
  lockedBy?: string
}

export interface CompactService {
  /** Undefined for a session without a running agent, or a model whose window is unknown. */
  status(sessionId: string): Promise<AutoCompactStatus | undefined>
  /** Saves one of `choices`, or null for the model's own window, for all sessions. */
  setWindow(sessionId: string, window: number | null): Promise<void>
}

/** The windows that the engine lets through: past its own threshold it compacts first, so a larger one does nothing. */
export function offeredWindows(input: BudgetInput): number[] {
  const windows: number[] = []
  const limit = Math.min(input.modelContextWindow, MAX_WINDOW_TOKENS)
  for (let window = WINDOW_STEP_TOKENS; window <= limit; window += WINDOW_STEP_TOKENS) {
    const settings = { ...input.settings, compactDisabled: false, autoCompactEnabled: true, autoCompactWindow: window }
    if (computeBudgets({ ...input, settings }).clampedByEngine) break
    windows.push(window)
  }
  return windows
}

function lockedBy({ sources }: ResolvedSettings): string | undefined {
  if (sources.enabled.startsWith('DISABLE_')) return sources.enabled
  return sources.window === 'CLAUDE_CODE_AUTO_COMPACT_WINDOW' ? sources.window : undefined
}

export function describeAutoCompact(input: BudgetInput, budgets: CompactBudgets): AutoCompactStatus {
  const { settings } = input
  const mode = !settings.autoCompactEnabled ? 'off' : budgets.reactiveOnly ? 'overflow' : 'window'
  const window = typeof settings.autoCompactWindow === 'number' ? settings.autoCompactWindow : null
  const locked = lockedBy(settings)
  return {
    mode,
    window,
    limit: mode === 'window' ? budgets.window : input.modelContextWindow,
    // The engine's own compaction cannot be switched off without a handoff, so it still acts then.
    trigger: mode === 'window' ? budgets.threshold : input.clampToStockBasic ? budgets.stockThreshold : null,
    choices: offeredWindows(input),
    ...(locked === undefined ? {} : { lockedBy: locked }),
  }
}

export function createCompactService(ctx: Context, engine: SmartCompactionEngine): CompactService {
  const agentOf = (sessionId: string): Agent | undefined => ctx.agents.get(sessionId as SessionId)
  const status = async (sessionId: string): Promise<AutoCompactStatus | undefined> => {
    const agent = agentOf(sessionId)
    if (agent === undefined) return undefined
    const resolved = await engine.resolveBudgets(agent, agent.session.requestHeader())
    return resolved === null ? undefined : describeAutoCompact(resolved.input, resolved.budgets)
  }
  return {
    status,
    async setWindow(sessionId, window) {
      const current = await status(sessionId)
      if (current === undefined) throw new Error('The model of this session is not known yet.')
      if (current.lockedBy !== undefined) throw new Error(`${current.lockedBy} decides this.`)
      if (window !== null && !current.choices.includes(window)) throw new Error('This window has no effect with this model.')
      await engine.settings.update({ autoCompactWindow: window ?? undefined, autoCompactEnabled: true })
    },
  }
}
