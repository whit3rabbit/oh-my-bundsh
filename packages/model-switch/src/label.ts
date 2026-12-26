/**
 * Format subagent model labels such as `Claude Sonnet 4 200K High`.
 */

/** Local HTTP endpoint exposing subagent labels and pre-plan models. */
export const SESSION_LABELS_ROUTE = '/_dsh/bundsh-model-switch/session-labels'

/** Local endpoint that switches a session to the model that carries out its plan. */
export const PLAN_EXECUTION_ROUTE = '/api/bundsh-model-switch/plan-execution'

export interface ModelLabelParts {
  modelName: string
  contextWindow?: number
  effortName?: string
}

/** Compact context window size: 128000 -> `128K`, 1000000 -> `1M`. */
export function formatContextWindow(tokens: number): string {
  if (tokens < 1_000) return String(tokens)
  if (tokens < 1_000_000) {
    const k = tokens / 1_000
    return Number.isInteger(k) ? `${k}K` : `${Math.round(k * 10) / 10}K`
  }
  const m = tokens / 1_000_000
  return Number.isInteger(m) ? `${m}M` : `${Math.round(m * 10) / 10}M`
}

/** Join model name, optional context window, and optional reasoning effort. */
export function formatModelLabel(parts: ModelLabelParts): string {
  const bits = [parts.modelName.trim()].filter(Boolean)
  if (parts.contextWindow !== undefined && parts.contextWindow > 0) {
    bits.push(formatContextWindow(parts.contextWindow))
  }
  if (parts.effortName !== undefined && parts.effortName.length > 0) {
    bits.push(parts.effortName)
  }
  return bits.join(' ')
}
