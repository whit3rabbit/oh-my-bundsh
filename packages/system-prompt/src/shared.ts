/** What the engine half and the settings page both need. */

export const SYSTEM_PROMPT_NS = 'bundsh-system-prompt'
export const DEFAULT_ROUTE = '/api/bundsh-system-prompt/default'

/** The persona of the engine's Standard and PTC modes. A test compares it with the engine's files. */
export const MODEL_LINE = 'You are a coding agent powered by the {{model}} model.'

const twoDigits = (value: number): string => String(value).padStart(2, '0')

/** Such as `2026-12-28 (Monday)`, in the time zone of the computer. */
export function formatDate(now: Date): string {
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' })
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())} (${weekday})`
}

/** Fills in the two names we offer. Everything else in braces stays, because the text may be about templates. */
export function render(text: string, model: string | undefined, now: Date): string {
  return text.replaceAll(/\{\{(model|date)\}\}/gu, (_, name: string) => name === 'date' ? formatDate(now) : model ?? 'unknown')
}
