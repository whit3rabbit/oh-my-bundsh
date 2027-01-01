/**
 * Measures the speed of a session's replies from its events. While a reply arrives nobody has counted its tokens yet, so
 * they are estimated from its text. Once it is complete, the provider's own count is used. Pure, so that it can be tested
 * without a page.
 */
import type { Translate } from './client/locales.ts'

export interface Block { type: string; text?: string; arguments?: string }
export interface Chunk { type: string; text?: string; argumentsDelta?: string; name?: string }

/** One record of the stream that the engine saves with a reply: some pieces in a row, or one other chunk. */
export interface StreamRecord { type: string; time0?: number; dt?: readonly number[]; texts?: readonly string[]; args?: readonly string[]; name?: string; time?: number; chunk?: Chunk }

/** The parts of the engine's session events that matter here. */
export interface SpeedEvent {
  type: string
  /** When the engine got it, in milliseconds. Its clock can differ from the page's. */
  time: number
  data: unknown
}

export interface Entry { event: SpeedEvent }

/** The engine's window of a session's events, and what changed in it last. */
export interface EventWindow {
  /** Expensive to read: the engine builds it on demand. */
  readonly entries: readonly Entry[]
  readonly revision: number
  readonly change: { readonly kind: string; readonly entries?: readonly Entry[]; readonly entry?: Entry }
}

/** A complete reply. */
export interface Reply {
  tokens: number
  /** From the first token to the end. */
  ms: number
  /** From the start of the request to the first token. Unknown when that start is not loaded, or after a failed attempt. */
  waitMs: number | undefined
  model: string | undefined
  /** The provider sent no count. */
  estimated: boolean
}

/** What to show. `live` is the estimate for the reply that is arriving. */
export interface Reading { live: number | undefined; last: Reply | undefined }

/** The live speed covers this much time: long enough to be steady, short enough to follow a change. */
const WINDOW_MS = 5_000
/** Less than this says more about how the network cut the reply into pieces than about the model. */
const MIN_LIVE_MS = 1_000
const MIN_REPLY_MS = 200
const MIN_REPLY_TOKENS = 5
/** A silence of this length counts as part of the reply's time. Slow models pause between two tokens as well. */
const SILENCE_MS = 1_000

/** About 4 characters for a token, as the engine counts, but 1.5 in Chinese, Japanese and Korean. */
export function estimateTokens(text: string): number {
  let wide = 0
  for (let index = 0; index < text.length; index++) if (text.charCodeAt(index) >= 0x2e80) wide++
  return (text.length - wide) / 4 + wide / 1.5
}

export function formatSpeed(speed: number): string {
  return speed >= 9.95 ? String(Math.round(speed)) : String(Math.round(speed * 10) / 10)
}

export function formatSeconds(ms: number, tr: Translate): string {
  if (ms < 9_950) return tr('seconds', { seconds: Math.round(ms / 100) / 10 })
  const seconds = Math.round(ms / 1_000)
  return seconds < 60 ? tr('seconds', { seconds }) : tr('minutes', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
}

export const speedOf = ({ tokens, ms }: Reply): number => tokens / ms * 1_000

/** What the reading means, in one line. */
export function describe({ live, last }: Reading, tr: Translate): string {
  const lines = live === undefined ? [] : [tr('speedNow', { speed: formatSpeed(live) })]
  if (last !== undefined) {
    const params = { tokens: Math.round(last.tokens), time: formatSeconds(last.ms, tr), speed: formatSpeed(speedOf(last)) }
    lines.push(last.model === undefined
      ? tr(last.estimated ? 'lastReplyAbout' : 'lastReply', params)
      : tr(last.estimated ? 'lastReplyOfAbout' : 'lastReplyOf', { ...params, model: last.model }))
    if (last.waitMs !== undefined) lines.push(tr('firstToken', { time: formatSeconds(last.waitMs, tr) }))
  }
  return lines.length === 0 ? '' : lines.reduce((first, second) => tr('facts', { first, second }))
}

/** When the first token of a saved stream came. */
function firstTokenAt(stream: readonly StreamRecord[]): number | undefined {
  for (const record of stream) {
    if (record.type === 'chunk') {
      if (record.chunk !== undefined && isToken(record.chunk)) return record.time
      continue
    }
    if (record.name !== undefined) return record.time0
    let time = record.time0 ?? 0
    for (const [index, piece] of (record.texts ?? record.args ?? []).entries()) {
      if (index > 0) time += record.dt?.[index - 1] ?? 0
      if (piece !== '') return time
    }
  }
  return undefined
}

const pieceOf = (chunk: Chunk): string =>
  (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta' ? chunk.text : chunk.type === 'tool-call-delta' ? chunk.argumentsDelta : undefined) ?? ''
const isToken = (chunk: Chunk): boolean => pieceOf(chunk) !== '' || (chunk.type === 'tool-call-delta' && chunk.name !== undefined)

interface Message {
  message: { content: readonly Block[]; source?: { model?: string } }
  stream: readonly StreamRecord[]
  usage?: { outputTokens?: number; reasoningTokens?: number }
}
interface Step { turn: number; step: number }

/** `reply` is missing when its speed cannot be told. `scale` is how many tokens the provider counts for one that we estimate. */
function measure(event: SpeedEvent, startedAt: number | undefined): { reply?: Reply; scale?: number } {
  const { message, stream, usage } = event.data as Message
  const first = firstTokenAt(stream)
  const estimate = message.content.reduce((sum, block) => sum + estimateTokens(block.text ?? block.arguments ?? ''), 0)
  let counted = usage?.outputTokens ?? 0
  // Some providers think in secret, and only then send the first token. Those tokens are not part of the time after it.
  const thought = message.content.some(block => block.type === 'reasoning' && block.text)
  if (!thought) counted = Math.max(0, counted - (usage?.reasoningTokens ?? 0))
  const estimated = counted === 0
  const tokens = estimated ? estimate : counted
  const scale = estimated || estimate < 20 ? undefined : counted / estimate
  if (first === undefined || event.time - first < MIN_REPLY_MS || tokens < MIN_REPLY_TOKENS) return { scale }
  return {
    scale,
    reply: { tokens, ms: event.time - first, waitMs: startedAt === undefined ? undefined : Math.max(0, first - startedAt), model: message.source?.model, estimated },
  }
}

interface Live {
  attempt: string
  /** The estimated tokens until each time, by the engine's clock. The first one is where counting starts. */
  samples: { time: number; tokens: number }[]
  /** When the newest one arrived, by the page's clock. */
  arrived: number
}

export class Meter {
  private revision = -1
  private step: (Step & { startedAt: number | undefined }) | undefined
  private live: Live | undefined
  private last: Reply | undefined
  private scale = 1

  /** Whether a reply is arriving, so that the reading changes by itself. */
  get isLive(): boolean {
    return this.live !== undefined
  }

  /** Take in what changed. `now` is the page's clock. */
  update(window: EventWindow, now: number): void {
    const { change, revision } = window
    const missed = revision !== this.revision + 1
    if (revision === this.revision) return
    this.revision = revision
    if (missed || change.kind === 'replace') return this.restart(window.entries, now)
    if (change.kind === 'append') for (const { event } of change.entries ?? []) this.add(event, now)
    else if (change.kind === 'settle-assistant') {
      this.live = undefined
      if (change.entry !== undefined) this.add(change.entry.event, now)
    } else if (change.kind === 'prepend' && this.last === undefined && change.entries !== undefined) {
      // Older events, such as when the newest reply was too short to measure. The reply that arrives now is not among them.
      const { live, step } = this
      this.restart(change.entries, now)
      this.live = live
      this.step = step
    }
  }

  /** From the newest reply that can be measured on. A session can hold thousands of events before it. */
  private restart(entries: readonly Entry[], now: number): void {
    this.live = this.step = this.last = undefined
    this.scale = 1
    let from = entries.length
    while (from > 0) {
      const { event } = entries[--from]!
      if (event.type === 'assistant/message' && measure(event, undefined).reply !== undefined) break
    }
    // Its request started a few events before it.
    while (from > 0 && entries[from]!.event.type !== 'step/start') from--
    for (const { event } of entries.slice(from)) this.add(event, now)
  }

  private add(event: SpeedEvent, now: number): void {
    switch (event.type) {
      case 'step/start': {
        const { turn, step } = event.data as Step
        this.step = { turn, step, startedAt: event.time }
        this.live = undefined
        return
      }
      case 'assistant/live-chunk': {
        const { attemptId, chunk } = event.data as { attemptId: string; chunk: Chunk }
        if (isToken(chunk)) this.addPiece(attemptId, event.time, pieceOf(chunk), now)
        return
      }
      case 'assistant/attempt':
        // It failed. The wait for the next one includes this one.
        this.live = undefined
        if (this.step !== undefined) this.step.startedAt = undefined
        return
      case 'assistant/message': {
        this.live = undefined
        const { turn, step } = event.data as Step
        const { reply, scale } = measure(event, this.step?.turn === turn && this.step.step === step ? this.step.startedAt : undefined)
        // Far from 1, the count covers something that we do not see.
        if (scale !== undefined) this.scale = scale >= 0.4 && scale <= 2.5 ? scale : 1
        this.last = reply ?? this.last
        return
      }
      case 'step/end':
      case 'turn/end':
        this.live = undefined
    }
  }

  private addPiece(attempt: string, time: number, text: string, now: number): void {
    if (this.live?.attempt !== attempt) {
      // How long the first piece took is unknown, so only what follows it counts.
      this.live = { attempt, samples: [{ time, tokens: 0 }], arrived: now }
      return
    }
    const { samples } = this.live
    this.live.arrived = now
    const newest = samples.at(-1)!
    const tokens = newest.tokens + estimateTokens(text)
    if (time <= newest.time) newest.tokens = tokens
    else samples.push({ time, tokens })
    // The one just before the window stays: the time since then is known.
    let old = 0
    while (samples[old + 1] !== undefined && samples[old + 1]!.time <= time - WINDOW_MS) old++
    if (old > 0) samples.splice(0, old)
  }

  read(now: number): Reading {
    return { live: this.liveSpeed(now), last: this.last }
  }

  private liveSpeed(now: number): number | undefined {
    if (this.live === undefined) return undefined
    const { samples, arrived } = this.live
    const [first, newest] = [samples[0]!, samples.at(-1)!]
    const ms = newest.time - first.time + Math.max(0, now - arrived - SILENCE_MS)
    return ms < MIN_LIVE_MS ? undefined : (newest.tokens - first.tokens) * this.scale / ms * 1_000
  }
}
