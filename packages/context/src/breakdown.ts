/**
 * What fills the context, sorted by where it came from. Pure, so that both the engine's half and the page can use it.
 * Everything here is linear in the size of the session, because it runs in the engine's only thread.
 */

const toolLengthCache = new WeakMap<object, number>()
function toolJsonLength(tool: object): number {
  let length = toolLengthCache.get(tool)
  if (length === undefined) {
    length = JSON.stringify(tool).length
    toolLengthCache.set(tool, length)
  }
  return length
}

/** In the order of the popup, and of the parts of its bar. */
export const ROWS = [
  { id: 'messages', label: 'Messages' },
  { id: 'mcpTools', label: 'MCP tools' },
  { id: 'systemTools', label: 'System tools' },
  { id: 'systemPrompt', label: 'System prompt' },
  { id: 'mcpInstructions', label: 'MCP server instructions' },
  { id: 'skills', label: 'Skills' },
  { id: 'memory', label: 'Memory files' },
] as const

export type RowId = typeof ROWS[number]['id']
export type Rows = Record<RowId, number>

export interface Item {
  name: string
  /** Undefined when the file's part of a longer message could not be found. */
  tokens?: number
  /** Declared to the provider, but not in the context until the model looks for it. */
  deferred?: true
}

/** Estimates. They are too low for JSON and for Chinese, so the page scales them to the provider's total. */
export interface Breakdown {
  rows: Rows
  /** Outside the context, so in none of the rows. */
  deferred: { mcpTools: number; systemTools: number }
  mcpTools: Item[]
  memoryFiles: Item[]
  skills: Item[]
}

interface Block { type: string; text?: string; toolName?: string }

/** The part of an engine message that is read here. */
export interface SourcedMessage {
  role: string
  content: readonly Block[]
  source?: unknown
}

export interface PricedMessage {
  tokens: number
  message: SourcedMessage | null
}

export interface Tool {
  name: string
  deferLoading?: true
}

/** The engine's own rule for text and JSON. */
const priceOf = (characters: number): number => Math.ceil(characters / 4)

const isMcpSection = (name: unknown): boolean => typeof name === 'string' && (name.startsWith('mcp:') || name === 'mcp-resource-servers')

function mcpShare(message: SourcedMessage, source: Record<string, unknown>): number {
  const own = new Set<number>()
  for (const section of Array.isArray(source.sections) ? source.sections as Record<string, unknown>[] : []) {
    if (!isMcpSection(section.name)) continue
    if (typeof section.contentIndex === 'number') own.add(section.contentIndex)
    for (const index of Array.isArray(section.noticeIndex) ? section.noticeIndex as number[] : []) own.add(index)
  }
  let [all, mcp] = [0, 0]
  for (const [index, { text = '' }] of message.content.entries()) {
    all += text.length
    if (own.has(index)) mcp += text.length
  }
  return all === 0 ? 0 : mcp / all
}

/** One message can hold several files, each under a heading with its path. */
function addMemoryFiles(files: Map<string, Item>, message: SourcedMessage, tokens: number, source: Record<string, unknown>): void {
  const changes = (Array.isArray(source.changes) ? source.changes as Record<string, unknown>[] : [])
    .filter((change): change is { path: string; action: string } => typeof change.path === 'string')
  const text = message.content.map(block => block.text ?? '').join('\n')
  const findHeading = (path: string): number => {
    const marker = `nstructions from: ${path}`
    let from = 0
    while (from <= text.length - marker.length) {
      const at = text.indexOf(marker, from)
      if (at < 0) return -1
      const after = text[at + marker.length]
      if (after === undefined || after === '\n' || after === '\r') return at
      from = at + 1
    }
    return -1
  }
  const starts = changes
    .filter(({ action }) => action !== 'remove')
    .map(({ path }) => ({ path, at: findHeading(path) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
  const sizes = new Map(starts.map(({ path, at }, index) => {
    // What precedes the first file is the message's introduction. The files are the reason that it is there.
    const from = index === 0 ? 0 : at
    return [path, Math.round(tokens * ((starts[index + 1]?.at ?? text.length) - from) / text.length)]
  }))
  for (const { path, action } of changes) {
    if (action === 'remove') {
      files.delete(path)
      continue
    }
    // An earlier version of a changed file stays in the context.
    const size = sizes.get(path)
    const before = files.get(path)?.tokens
    files.set(path, { name: path, ...(size === undefined && before === undefined ? {} : { tokens: (size ?? 0) + (before ?? 0) }) })
  }
}

/** Deferral counts only for a model that can load tools later. Every other one gets the whole list. */
function deferredTools(messages: readonly PricedMessage[], tools: readonly Tool[], canDefer: boolean): Set<string> {
  const waiting = new Set(canDefer ? tools.filter(tool => tool.deferLoading === true).map(tool => tool.name) : [])
  if (waiting.size === 0) return waiting
  const deferred = new Set(waiting)
  for (const { message } of messages) {
    if (message?.role !== 'developer') continue
    for (const { type, toolName } of message.content) {
      if (toolName === undefined) continue
      if (type === 'tool-addition') waiting.delete(toolName)
      else if (type === 'tool-removal' && deferred.has(toolName)) waiting.add(toolName)
    }
  }
  return waiting
}

const largestFirst = (items: Iterable<Item>): Item[] => [...items].sort((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0) || (a.name < b.name ? -1 : 1))

export function breakDown(messages: readonly PricedMessage[], tools: readonly Tool[], canDefer: boolean): Breakdown {
  const rows: Rows = { messages: 0, mcpTools: 0, systemTools: 0, systemPrompt: 0, mcpInstructions: 0, skills: 0, memory: 0 }
  const deferred = { mcpTools: 0, systemTools: 0 }
  const memoryFiles = new Map<string, Item>()
  let skills: Item[] = []

  for (const { tokens, message } of messages) {
    const source = (typeof message?.source === 'object' && message.source !== null ? message.source : {}) as Record<string, unknown>
    if (message?.role === 'system') {
      const mcp = Math.round(tokens * mcpShare(message, source))
      rows.mcpInstructions += mcp
      rows.systemPrompt += tokens - mcp
    } else if (message !== null && source.kind === 'agent-instructions') {
      rows.memory += tokens
      addMemoryFiles(memoryFiles, message, tokens, source)
    } else if (source.kind === 'bundsh-memory') {
      // The list of notes, which is no file.
      rows.memory += tokens
    } else if (source.kind === 'skill-catalog') {
      rows.skills += tokens
      // Each catalog replaces the one before it.
      skills = (Array.isArray(source.entries) ? source.entries as { name?: unknown; description?: unknown }[] : [])
        .filter((entry): entry is { name: string; description?: unknown } => typeof entry.name === 'string')
        .map(({ name, description }) => ({ name, tokens: priceOf(name.length + (typeof description === 'string' ? description.length : 0)) }))
    } else if (source.kind === 'skill-invocation') {
      rows.skills += tokens
    } else {
      rows.messages += tokens
    }
  }

  const waiting = deferredTools(messages, tools, canDefer)
  const mcpTools: Item[] = []
  for (const tool of tools) {
    const row = tool.name.startsWith('mcp__') ? 'mcpTools' : 'systemTools'
    const tokens = priceOf(toolJsonLength(tool))
    const later = waiting.has(tool.name)
    if (later) deferred[row] += tokens
    else rows[row] += tokens
    if (row === 'mcpTools') mcpTools.push({ name: tool.name, tokens, ...(later ? { deferred: true as const } : {}) })
  }
  return { rows, deferred, mcpTools: largestFirst(mcpTools), memoryFiles: largestFirst(memoryFiles.values()), skills: largestFirst(skills) }
}

/** Scale the rows to `total` in whole tokens. What rounding leaves over goes to the rows that lost the most by it. */
export function scaleRows(rows: Rows, total: number): Rows {
  const sum = ROWS.reduce((all, { id }) => all + rows[id], 0)
  if (sum === 0) return { ...rows, messages: total }
  const exact = ROWS.map(({ id }) => ({ id, value: rows[id] * total / sum }))
  const scaled = Object.fromEntries(exact.map(({ id, value }) => [id, Math.floor(value)])) as Rows
  const left = total - ROWS.reduce((all, { id }) => all + scaled[id], 0)
  for (const { id } of exact.sort((a, b) => b.value % 1 - a.value % 1).slice(0, left)) scaled[id] += 1
  return scaled
}

export function formatTokens(tokens: number): string {
  const short = (value: number): string => String(Number(value.toFixed(1)))
  if (tokens < 1_000) return String(Math.round(tokens))
  // 999,960 would become 1000K.
  if (tokens < 999_950) return `${short(tokens / 1_000)}K`
  return `${short(tokens / 1_000_000)}M`
}

export function formatPercent(part: number, whole: number): string {
  const percent = whole <= 0 ? 0 : part / whole * 100
  return percent > 0 && percent < 0.1 ? '<0.1%' : `${Number(percent.toFixed(1))}%`
}
