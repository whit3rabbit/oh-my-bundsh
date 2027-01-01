/** Turns what the engine reports into the lines and numbers of the popup. Pure. */
import { ROWS, scaleRows, type RowId } from './breakdown.ts'
import type { AutoCompactStatus, Usage } from './shared.ts'
import type { Translate } from './client/locales.ts'

/** The engine's own `contextPressure`. Its fields arrive one by one, after the first reply. */
export interface Pressure {
  pressureTokens?: number
  projectedTokens?: number
  contextWindow?: number
}

/** The engine's own `contextBreakdown`. */
export interface EngineBreakdown {
  systemTokens: number
  toolsTokens: number
  messageTokens: number
}

export interface Row {
  /** Also names the color, so a row keeps its color whichever others are there. */
  id: RowId
  label: string
  tokens: number
}

export interface View {
  used: number
  limit: number
  percent: number
  /** Without the empty ones. They add up to `used`. */
  rows: Row[]
  /** Kept free by auto-compact, which starts before the limit. */
  buffer: number
  free: number
  /** What one estimated token of the lists stands for. */
  scale: number
}

export function viewOf(pressure: Pressure | undefined, breakdown: EngineBreakdown | undefined, usage: Usage | undefined): View | null {
  const rawUsed = pressure?.projectedTokens ?? pressure?.pressureTokens
  if (rawUsed === undefined || pressure?.contextWindow === undefined) return null
  const limit = usage?.autoCompact?.limit ?? pressure.contextWindow
  if (!Number.isFinite(limit) || limit <= 0) return null
  const used = Math.max(0, rawUsed)
  const trigger = usage?.autoCompact?.trigger ?? limit
  const buffer = Math.max(0, Math.min(limit - trigger, limit - used))
  let rows: Row[]
  let estimated: number
  if (usage === undefined) {
    // A session that is not open in the engine: only the three sums that came with it.
    const { systemTokens = 0, toolsTokens = 0, messageTokens = 0 } = breakdown ?? {}
    const scaled = scaleRows({ messages: messageTokens, mcpTools: 0, systemTools: toolsTokens, systemPrompt: systemTokens, mcpInstructions: 0, skills: 0, memory: 0 }, used)
    estimated = systemTokens + toolsTokens + messageTokens
    rows = ROWS.map(({ id, label }) => ({ id, label: id === 'systemTools' ? 'Tools' : label, tokens: scaled[id] }))
  } else {
    const scaled = scaleRows(usage.rows, used)
    estimated = ROWS.reduce((sum, { id }) => sum + usage.rows[id], 0)
    rows = ROWS.map(({ id, label }) => ({ id, label, tokens: scaled[id] }))
  }
  return {
    used,
    limit,
    percent: Math.min(100, Math.round(used / limit * 100)),
    rows: rows.filter(({ tokens }) => tokens > 0),
    buffer,
    free: Math.max(0, limit - used - buffer),
    scale: estimated === 0 ? 1 : used / estimated,
  }
}

/** What stands below the choice. `tokens` writes a number as the rest of the popup does. */
export function explainAutoCompact({ mode, trigger, lockedBy }: AutoCompactStatus, tokens: (value: number) => string, tr: Translate): string {
  const first = mode === 'window' ? tr('compactsAt', { tokens: tokens(trigger ?? 0) })
    : trigger !== null ? tr('engineCompactsAt', { tokens: tokens(trigger) })
      : mode === 'off' ? tr('neverCompacts') : tr('compactsOnRefusal')
  const second = lockedBy !== undefined ? tr('setBy', { name: lockedBy }) : mode === 'window' ? tr('allSessions') : undefined
  return second === undefined ? first : tr('sentences', { first, second })
}
