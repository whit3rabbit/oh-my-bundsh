/**
 * UI copy for `@bundsh/thinking`: zh first, en typed to its keys. The
 * client apply registers both into the host's locale service (`ctx.locale`),
 * so the Language setting switches the controls live. Without the service —
 * compositions, the test environment — `t()` reads the browser language,
 * English by default. A key a language lacks falls back to English, like the
 * host's own chain. The effort names themselves (`Low`, `Provider default`)
 * come from the model catalog, so they are data here, not copy.
 */

export const NS = 'bundsh-thinking'

export const zh = {
  title: '思考强度',
  ariaLabel: '思考强度：{label}',
  tooltip: '思考强度（Shift+点击以循环切换）',
  tooltipKeys: '思考强度（Shift+点击或 {keys} 循环切换）',
  filterPlaceholder: '筛选思考强度...',
  emptyModel: '此模型没有可选的思考强度',
  noResults: '没有匹配的思考强度',
  noModel: '此会话未选择模型。',
  choiceGone: '所选的思考强度已不可用。',
  shortcutLabel: '循环切换思考强度',
  blockedNoSession: '没有活动会话',
  blockedNoModel: '此会话未选择模型',
  modelNoEffort: '当前模型不支持思考强度',
  modelOneEffort: '当前模型只有一个思考强度档位',
  modelSwitching: '正在切换模型',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  title: 'Thinking effort',
  ariaLabel: 'Thinking effort: {label}',
  tooltip: 'Thinking effort (Shift+click to cycle)',
  tooltipKeys: 'Thinking effort (Shift+click or {keys} to cycle)',
  filterPlaceholder: 'Filter thinking effort...',
  emptyModel: 'No thinking efforts available for this model',
  noResults: 'No matching effort level',
  noModel: 'No model is selected for this session.',
  choiceGone: 'The selected effort level is no longer available.',
  shortcutLabel: 'Cycle thinking effort',
  blockedNoSession: 'No active session',
  blockedNoModel: 'No model is selected for this session',
  modelNoEffort: 'Current model does not support thinking effort',
  modelOneEffort: 'Current model has only one thinking effort level',
  modelSwitching: 'Model switch in progress',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, without expanding `$&` and friends in a value. */
function fill(text: string, params?: Record<string, string | number>): string {
  if (params === undefined) return text
  let out = text
  for (const [name, value] of Object.entries(params)) out = out.replaceAll(`{${name}}`, () => String(value))
  return out
}

/** English by default, or Chinese when the browser speaks it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

function fallback(key: Key, params?: Record<string, string | number>): string {
  return fill((activeLanguage().startsWith('zh') ? zh : en)[key] ?? key, params)
}

/**
 * Register the dictionaries and return `t()`. With the host's locale service,
 * `t` is its bound function, so the Language setting switches the page live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  /** The host effect takes a task that returns the disposer of `register`. */
  effect?: (task: () => (() => void), name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, { zh, en }), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
