/**
 * What the host reads out of a session: its entries summarized, the tokens of each model, the prompt and the tools in
 * effect and the context of the next request. It reads the whole log on each call and keeps nothing between two, and
 * every pass is linear in the size of the log, because it runs in the engine's only thread.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import { costOf, withCall } from './prices.ts'
import { plus } from './trace.ts'
import { NO_COST, NO_USAGE, NO_TOTALS, PREVIEW_CHARS, type Child, type ContextMessage, type Detail, type Entry, type ModelUsage, type Overview, type Page, type Process, type Price, type PromptSection, type Totals, type Usage } from './shared.ts'

/**
 * The part of an event that is read here. The engine's own type is wider and plugins add kinds to it, so each branch
 * takes from `data` only the fields it names.
 */
export interface Seen { seq: number; time: number; type: string; data: unknown }

interface Block { type: string; text?: string; id?: string; name?: string; arguments?: string; toolName?: string }
interface Message { role: string; content: readonly Block[]; source?: { kind?: string; provider?: string; model?: string; reset?: boolean; sections?: SectionState[] }; toolCallId?: string; isError?: boolean }
interface SectionState { name: string; state: string; order?: number; contentIndex?: number; noticeIndex?: number[] }
interface Failure { message?: string; reason?: string; code?: string }
interface Data {
  turn?: number; step?: number; message?: Message; usage?: StoredUsage; stream?: Record<string, unknown>[]
  callId?: string; subCallId?: string; parentCallId?: string; name?: string; arguments?: string
  error?: Failure; isError?: boolean; reason?: { kind?: string; failure?: Failure; error?: Failure }
  retry?: number; shadowedTokenCount?: number; childId?: string; provider?: string; model?: string; mode?: string; label?: string; version?: number
  header?: { config?: Config }
  // A user message is the data itself.
  role?: string; content?: readonly Block[]; source?: Message['source']
}
interface Config { provider?: string; model?: string }

/** The tokens of one model call as the engine stores them, under the provider's names. A count that is missing was not reported. */
interface StoredUsage { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number }

/** The price of a model, or nothing when it is not known. */
export type PriceOf = (provider: string, model: string) => Price | undefined

/** What a pass over the log finds for the entries it summarizes. */
export interface Index {
  /** Each tool call by its id: when it was made, and how large its arguments are. */
  calls: Map<string, { time: number; bytes: number; name: string }>
  /** Each sub-call by its id. */
  subs: Map<string, { time: number; name: string }>
  /** When each step began, by `turn:step`. */
  steps: Map<string, number>
  /** The model of each attempt by its entry: an attempt carries no model of its own. */
  attempts: Map<number, Config>
  /** Each session this one started, by id. */
  children: Map<string, Child>
  /** Tokens by model, over the whole log. */
  models: Map<string, ModelUsage>
  /** Turns, calls and errors over the whole log. */
  turns: number
  totals: Totals
  /** The newest reply that reported tokens. */
  last: { at: number; model: string; usage: Usage } | null
  /** The newest compaction. */
  compaction: number | null
}

/** The text of the blocks of a message, with its thinking. */
function textOf(content: readonly Block[]): string {
  return content.filter((block) => block.type === 'text' || block.type === 'reasoning').map((block) => block.text ?? '').join('\n')
}

/** The start of `text` on one line, cut for display. The engine's own reminders are tagged, and the tag says nothing. */
export function preview(text: string): string {
  const line = text.replace(/<\/?system-reminder>/gu, '').replace(/\s+/gu, ' ').trim()
  return line.length <= PREVIEW_CHARS ? line : `${line.slice(0, PREVIEW_CHARS - 1)}…`
}

/** `usage` as the tab shows it. */
function usageOf(usage: StoredUsage | undefined): Usage {
  if (usage === undefined) return NO_USAGE
  return {
    input: usage.inputTokens ?? 0,
    output: usage.outputTokens ?? 0,
    cacheRead: usage.cacheReadTokens ?? 0,
    cacheWrite: usage.cacheWriteTokens ?? 0,
    reasoning: usage.reasoningTokens ?? null,
  }
}

/** Whether a block of a stream record is a token of the model's output, as the engine's own `isTokenDelta` has it. */
function chunkIsToken(chunk: Record<string, unknown>): boolean {
  if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') return chunk.text !== ''
  if (chunk.type === 'tool-call-delta') return chunk.argumentsDelta !== '' || chunk.name !== undefined
  return false
}

/** When the model's first token arrived in `stream`, counted from the stream's own times. */
function firstTokenOf(stream: readonly Record<string, unknown>[]): number | null {
  for (const record of stream) {
    if (record.type === 'chunk') {
      if (chunkIsToken(record.chunk as Record<string, unknown>)) return record.time as number
      continue
    }
    if (record.type === 'tool-call-chunks' && record.name !== undefined) return record.time0 as number
    const fragments = (record.type === 'tool-call-chunks' ? record.args : record.texts) as string[] | undefined
    if (fragments === undefined) continue
    let time = record.time0 as number
    const steps = record.dt as number[] | undefined
    for (const [index, fragment] of fragments.entries()) {
      if (index > 0) time += steps?.[index - 1] ?? 0
      if (fragment !== '') return time
    }
  }
  return null
}

/** The last chunk of a kind in `stream`. */
function lastChunk(stream: readonly Record<string, unknown>[], kind: string): Record<string, unknown> | undefined {
  for (let at = stream.length - 1; at >= 0; at -= 1) {
    const record = stream[at] as Record<string, unknown>
    const chunk = record.type === 'chunk' ? record.chunk as Record<string, unknown> : undefined
    if (chunk?.type === kind) return chunk
  }
  return undefined
}

/** Why a model call failed, or null when it did not. */
function failureOf(event: Seen, d: Data): string | null {
  const failure = (lastChunk(d.stream ?? [], 'finish')?.reason as { failure?: Failure } | undefined)?.failure
  if (failure?.message !== undefined) return failure.message
  if ((d as { interrupted?: boolean }).interrupted === true) return 'Interrupted before the reply was complete.'
  return event.type === 'assistant/attempt' ? 'The stream failed and was tried again.' : null
}

/**
 * One pass over the log, for everything that an entry needs from entries that may be on another page.
 * @param inherited - how many entries a fork copied from its parent. Their work was the parent's, so it is not counted.
 */
export function indexOf(events: readonly Seen[], priceOf: PriceOf, inherited = 0): Index {
  const index: Index = { calls: new Map(), subs: new Map(), steps: new Map(), attempts: new Map(), children: new Map(), models: new Map(), turns: 0, totals: { ...NO_TOTALS, usage: NO_USAGE }, last: null, compaction: null }
  let config: Config = {}
  // The failed calls of the turn being read, so that a turn that failed by them is not counted again.
  let failedCalls = 0
  // From the first turn of its own: before it, a fork closes the turn that it was cut out of.
  let own = inherited === 0
  const count = (provider: string, model: string, usage: Usage): void => {
    const key = `${provider}/${model}`
    const before = index.models.get(key)
    const price = before === undefined ? priceOf(provider, model) : before.price ?? undefined
    const cost = costOf(usage, price)
    index.models.set(key, { model: key, calls: (before?.calls ?? 0) + 1, usage: plus(before?.usage ?? NO_USAGE, usage), cost: withCall(before?.cost ?? NO_COST, cost), price: price ?? null })
    index.totals.cost = withCall(index.totals.cost, cost)
    index.totals.modelCalls += 1
    index.totals.usage = plus(index.totals.usage, usage)
  }
  for (const event of events) {
    const d = dataOf(event)
    if (event.type === 'turn/start' && event.seq >= inherited) own = true
    switch (event.type) {
      case 'request/header':
        config = d.header?.config ?? config
        break
      case 'turn/start':
        if (own) index.turns += 1
        failedCalls = 0
        break
      case 'turn/end': {
        const kind = d.reason?.kind ?? ''
        // A turn can fail before any call is made, as when its folder is gone.
        if ((kind === 'error' || kind === 'interrupted' || kind === 'blocked') && failedCalls === 0 && own) index.totals.errors += 1
        break
      }
      case 'step/start':
        index.steps.set(`${d.turn}:${d.step}`, event.time)
        break
      case 'tool/call':
        index.calls.set(d.callId ?? '', { time: event.time, bytes: bytesOf(d.arguments ?? ''), name: d.name ?? '' })
        break
      case 'tool/ptc-dispatch-start':
        index.subs.set(d.subCallId ?? '', { time: event.time, name: d.name ?? '' })
        break
      case 'assistant/attempt':
        index.attempts.set(event.seq, config)
        break
      case 'compaction/summary':
        index.compaction = event.seq
        // Written by a model too. `/compact` runs between turns, so the first turn of a fork does not decide here.
        if (event.seq >= inherited) count(d.provider ?? '', d.model ?? '', usageOf(d.usage))
        break
      case 'subagent/catalog':
        if (d.childId !== undefined && event.seq >= inherited) index.children.set(d.childId, { id: d.childId, name: d.name ?? d.label ?? '', mode: d.mode ?? 'external', state: null })
        break
      case 'tool/result':
        if (!own) break
        index.totals.toolCalls += 1
        if (d.message?.isError === true) {
          index.totals.errors += 1
          failedCalls += 1
        }
        break
    }
    if (event.type === 'assistant/message' || event.type === 'assistant/attempt') {
      const source = d.message?.source
      if (own) {
        count(source?.provider ?? config.provider ?? '', source?.model ?? config.model ?? '', usageOf(d.usage ?? (lastChunk(d.stream ?? [], 'usage')?.usage as StoredUsage | undefined)))
        if (failureOf(event, d) !== null) {
          index.totals.errors += 1
          failedCalls += 1
        }
      }
      if (event.type === 'assistant/message' && d.usage !== undefined) {
        index.last = { at: event.time, model: source?.model ?? config.model ?? '', usage: usageOf(d.usage) }
      }
    }
  }
  return index
}

/** The bytes of `text` in UTF-8. */
export function bytesOf(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

/** `event.data` as a record, whatever its kind. */
function dataOf(event: Seen): Data {
  return (typeof event.data === 'object' && event.data !== null ? event.data : {}) as Data
}

/** `event` as an entry. */
export function entryOf(event: Seen, index: Index, priceOf: PriceOf): Entry {
  const base = { seq: event.seq, time: event.time, type: event.type }
  const d = dataOf(event)
  switch (event.type) {
    case 'turn/start':
      return { ...base, kind: 'turn-start', turn: d.turn ?? 0 }
    case 'turn/end': {
      const kind = d.reason?.kind ?? ''
      return { ...base, kind: 'turn-end', turn: d.turn ?? 0, reason: kind, failed: kind === 'error' || kind === 'interrupted' || kind === 'blocked' }
    }
    case 'user/message': {
      // Alone of the message events, a user message is the event's data itself.
      const message = event.type === 'user/message' ? d : d.message
      const text = textOf(message?.content ?? [])
      return { ...base, kind: 'input', fromUser: message?.source?.kind === 'user', preview: preview(text), chars: text.length, images: message?.content?.filter((block) => block.type === 'image').length ?? 0 }
    }
    case 'assistant/message':
    case 'assistant/attempt': {
      const message = d.message
      const stream = d.stream ?? []
      const finish = lastChunk(stream, 'finish')
      const stepStart = index.steps.get(`${d.turn}:${d.step}`)
      const source = message?.source
      const config = index.attempts.get(event.seq)
      const blocks = message?.content ?? []
      const text = blocks.filter((block) => block.type === 'text').map((block) => block.text ?? '').join('')
      const calls = blocks.filter((block) => block.type === 'tool-call').map((block) => ({ id: block.id ?? '', name: block.name ?? '', bytes: bytesOf(block.arguments ?? '') }))
      const first = firstTokenOf(stream)
      const [provider, model] = [source?.provider ?? config?.provider ?? '', source?.model ?? config?.model ?? '']
      const usage = usageOf(d.usage ?? (lastChunk(stream, 'usage')?.usage as StoredUsage | undefined))
      return {
        ...base, kind: 'model', turn: d.turn ?? 0, step: d.step ?? 0, provider, model,
        durationMs: stepStart === undefined ? null : Math.max(0, event.time - stepStart),
        firstTokenMs: first === null || stepStart === undefined ? null : Math.max(0, first - stepStart),
        usage, cost: costOf(usage, priceOf(provider, model)),
        stopReason: (finish?.reason as { kind?: string } | undefined)?.kind ?? 'none',
        error: failureOf(event, d),
        textChars: text.length,
        thinkingChars: blocks.filter((block) => block.type === 'reasoning').reduce((sum, block) => sum + (block.text?.length ?? 0), 0),
        calls,
        preview: preview(text),
        attempt: event.type === 'assistant/attempt',
      }
    }
    case 'tool/call':
      return { ...base, kind: 'tool-call', callId: d.callId ?? '', name: d.name ?? '', bytes: bytesOf(d.arguments ?? '') }
    case 'tool/result': {
      const message = d.message
      const call = index.calls.get(message?.toolCallId ?? '')
      const text = textOf(message?.content ?? [])
      return {
        ...base, kind: 'tool-result', callId: message?.toolCallId ?? '', name: call?.name ?? '',
        durationMs: call === undefined ? null : Math.max(0, event.time - call.time), argumentBytes: call?.bytes ?? null,
        isError: message?.isError === true, error: d.error?.message ?? d.error?.reason ?? null,
        chars: text.length, images: message?.content.filter((block) => block.type === 'image').length ?? 0, preview: preview(text),
      }
    }
    case 'tool/ptc-dispatch-start':
      return { ...base, kind: 'sub-call', callId: d.subCallId ?? '', parent: d.parentCallId ?? '', name: d.name ?? '' }
    case 'tool/ptc-dispatch': {
      const call = index.subs.get(d.subCallId ?? '')
      return { ...base, kind: 'sub-result', callId: d.subCallId ?? '', name: call?.name ?? d.name ?? '', durationMs: call === undefined ? null : Math.max(0, event.time - call.time), isError: d.isError === true, error: d.error?.message ?? d.error?.reason ?? null }
    }
    case 'system/message': {
      const message = d.message
      const sections = message?.source?.sections ?? []
      return {
        ...base, kind: 'prompt',
        set: sections.filter((section) => section.state === 'active').map((section) => section.name),
        retired: sections.filter((section) => section.state === 'retired').map((section) => section.name),
        contentChars: textOf(message?.content ?? []).length,
      }
    }
    case 'developer/message': {
      const blocks = d.message?.content ?? []
      return { ...base, kind: 'tools', added: blocks.filter((block) => block.type === 'tool-addition').map((block) => block.toolName ?? ''), removed: blocks.filter((block) => block.type === 'tool-removal').map((block) => block.toolName ?? '') }
    }
    case 'compaction/summary': {
      const usage = usageOf(d.usage)
      return { ...base, kind: 'compaction', shadowedTokens: d.shadowedTokenCount ?? 0, usage, cost: costOf(usage, priceOf(d.provider ?? '', d.model ?? '')) }
    }
    case 'llm/retry':
      return { ...base, kind: 'retry', retry: d.retry ?? 0 }
    default:
      return { ...base, kind: 'other' }
  }
}

/** The entries before `before` (none: the newest), `limit` of them, oldest first. */
export function pageOf(events: readonly Seen[], index: Index, before: number | undefined, limit: number, priceOf: PriceOf): Page {
  const earlier = before === undefined ? events : events.filter((event) => event.seq < before)
  const page = earlier.slice(-limit)
  return { entries: page.map((event) => entryOf(event, index, priceOf)), more: earlier.length > page.length }
}

/** The entries after `after`, `limit` of them, oldest first: what a running session added. */
export function afterOf(events: readonly Seen[], index: Index, after: number, limit: number, priceOf: PriceOf): Page {
  const later = events.filter((event) => event.seq > after)
  const page = later.slice(0, limit)
  return { entries: page.map((event) => entryOf(event, index, priceOf)), more: later.length > page.length }
}

/** The prompt and the tools the model has now, and what the next request sends. */
export function detailOf(session: Session, events: readonly Seen[], index: Index): Detail {
  const sections = new Map<string, { order: number; text: string }>()
  let content = ''
  for (const event of events) {
    if (event.type !== 'system/message') continue
    const message = dataOf(event).message
    const source = message?.source
    const blocks = message?.content ?? []
    if (source?.sections === undefined) {
      // A whole prompt in one message: it takes the place of every section.
      sections.clear()
      content = textOf(blocks)
      continue
    }
    if (source.reset === true) {
      sections.clear()
      content = ''
    }
    // The notices of the newest change stand outside the sections.
    const named = new Set(source.sections.flatMap((section) => [section.contentIndex, ...(section.noticeIndex ?? [])]))
    content = blocks.filter((_, at) => !named.has(at)).map((block) => block.text ?? '').join('\n')
    for (const section of source.sections) {
      if (section.state === 'retired') sections.delete(section.name)
      else sections.set(section.name, { order: section.order ?? 0, text: blocks[section.contentIndex ?? -1]?.text ?? '' })
    }
  }
  const ordered: PromptSection[] = [...sections].map(([name, { order, text }]) => ({ name, order, text })).sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : 1))
  const tools = session.requestHeader()?.tools ?? []
  const messages = session.deriveMessages()
  return {
    prompt: {
      content,
      sections: ordered.map(({ name, text }) => ({ name, text })),
      tools: tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters, deferred: tool.deferLoading === true })),
    },
    context: {
      messages: messages.map((message): ContextMessage => {
        const blocks = message.content as readonly Block[]
        const call = blocks.find((block) => block.type === 'tool-call')
        return {
          role: message.role as ContextMessage['role'],
          chars: blocks.reduce((sum, block) => sum + (block.type === 'tool-call' ? (block.arguments?.length ?? 0) : (block.text?.length ?? 0)), 0),
          images: blocks.filter((block) => block.type === 'image').length,
          tool: call?.name ?? (message.role === 'tool' ? index.calls.get((message as unknown as { toolCallId?: string }).toolCallId ?? '')?.name ?? null : null),
        }
      }),
      last: index.last,
      count: messages.length,
      startsAt: index.compaction,
    },
  }
}

/** The session as the engine has it now. */
export function overviewOf(ctx: Context, session: Session, events: readonly Seen[], index: Index, pricesFrom: string): Overview {
  const header = session.header
  const config = session.requestHeader()?.config
  const state = (id: SessionId): string | null => ctx.agents.get(id)?.status ?? null
  const process: Process = { pid: globalThis.process.pid, runtime: `Bun ${globalThis.process.versions.bun ?? ''}`, uptimeMs: Math.round(globalThis.process.uptime() * 1000), memory: globalThis.process.memoryUsage().rss }
  return {
    session: {
      id: header.id, createdAt: header.createdAt, cwd: header.cwd ?? null, parent: header.parentSession ?? null,
      origin: header.origin ?? null, preset: header.agentPreset ?? null, entries: events.length,
      model: config?.model ?? null, provider: config?.provider ?? null, effort: config?.reasoningEffort ?? null,
      contextWindow: session.requestContext()?.contextWindow ?? null,
    },
    state: state(header.id),
    turns: index.turns,
    totals: index.totals,
    children: [...index.children.values()].map((child) => ({ ...child, state: state(child.id as SessionId) })),
    models: [...index.models.values()],
    pricesFrom,
    process,
  }
}
