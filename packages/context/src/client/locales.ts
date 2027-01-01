/**
 * UI copy for `@bundsh/context`: zh first, en typed to its keys. The client
 * apply registers both into the host's locale service (`ctx.locale`), so the
 * Language setting switches the gauges live. Without the service — the tests,
 * standalone compositions — `t()` reads the browser language, English by
 * default. A key a language lacks falls back to English, like the host's own
 * chain.
 */

export const NS = 'bundsh-context'

export const zh = {
  tooltipUsed: '已使用 {used} 的上下文',
  contextAria: '上下文',
  contextTitle: '上下文',
  usedAmount: '已用 {used}',
  autoCompactLabel: '自动压缩阈值',
  autoOption: '自动',
  overflowOption: '仅在溢出时',
  offOption: '关闭',
  bufferLabel: '自动压缩缓冲区',
  freeLabel: '剩余空间',
  mcpToolsDeferred: 'MCP 工具（未加载）',
  systemToolsDeferred: '系统工具（未加载）',
  listMcpTools: 'MCP 工具',
  listMemoryFiles: '记忆文件',
  listSkills: '技能',
  itemDeferred: '未加载',
  notInContext: '不在上下文中',
  rowMessages: '消息',
  rowMcpTools: 'MCP 工具',
  rowSystemTools: '系统工具',
  rowSystemPrompt: '系统提示词',
  rowMcpInstructions: 'MCP 服务器说明',
  rowSkills: '技能',
  rowMemory: '记忆文件',
  rowTools: '工具',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  tooltipUsed: '{used} of context used',
  contextAria: 'Context',
  contextTitle: 'Context',
  usedAmount: '{used} used',
  autoCompactLabel: 'Auto-compact at',
  autoOption: 'Auto',
  overflowOption: 'On overflow only',
  offOption: 'Off',
  bufferLabel: 'Autocompact buffer',
  freeLabel: 'Free space',
  mcpToolsDeferred: 'MCP tools (deferred)',
  systemToolsDeferred: 'System tools (deferred)',
  listMcpTools: 'MCP tools',
  listMemoryFiles: 'Memory files',
  listSkills: 'Skills',
  itemDeferred: 'deferred',
  notInContext: 'not in the context',
  rowMessages: 'Messages',
  rowMcpTools: 'MCP tools',
  rowSystemTools: 'System tools',
  rowSystemPrompt: 'System prompt',
  rowMcpInstructions: 'MCP server instructions',
  rowSkills: 'Skills',
  rowMemory: 'Memory files',
  rowTools: 'Tools',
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
 * `t` is its bound function, so the Language setting switches the gauges
 * live. Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  effect?: (task: () => () => void, name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, { zh, en }), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
