/**
 * A session's requests beside its trace. Nothing records which call made a request, so they are matched by time: a
 * request belongs to the calls that were open when it started. With tools that run at the same time that can be several,
 * and then all of them are named. Pure, so that both halves and the tests can use it.
 */
import type { Words } from './format.ts'
import { REQUESTS_MAX, type HostUse, type Network, type NetworkEvent, type Run, type Span } from './shared.ts'

/** A row of the trace that ran for some time. */
export type CallSpan = Exclude<Span, { kind: 'marker' }>

/** A request with where it belongs. */
export interface Placed {
  event: NetworkEvent
  key: string
  /** The index of its run, or null when it is older than the loaded entries. */
  run: number | null
  /** The calls that may have made it. */
  calls: readonly CallSpan[]
}

export const keyOf = ({ id, at }: Pick<NetworkEvent, 'id' | 'at'>): string => `${id}-${at}`

/** What to call the other end. */
export const hostOf = ({ host, address }: NetworkEvent, tr?: Words): string => host ?? address ?? tr?.('unknownHost') ?? 'unknown'

export const isFailed = ({ state, status }: NetworkEvent): boolean => state === 'failed' || (status !== undefined && status >= 400)

/** How it went, in a word. */
export function outcomeOf({ state, status, error }: NetworkEvent, tr?: Words): string {
  if (state === 'failed') return error ?? tr?.('outcomeFailed') ?? 'failed'
  if (status !== undefined) return state === 'open' ? tr?.('outcomeStatusOpen', { status }) ?? `${status}, open` : String(status)
  return state === 'open' ? tr?.('outcomeOpen') ?? 'open' : tr?.('outcomeClosed') ?? 'closed'
}

const plus = (sum: number | null, more: number | undefined): number | null => more === undefined ? sum : (sum ?? 0) + more

/** `events`, oldest first, with their figures. */
export function networkOf(events: readonly NetworkEvent[]): Network {
  const hosts = new Map<string, HostUse>()
  for (const event of events) {
    const host = hostOf(event)
    const use = hosts.get(host) ?? { host, requests: 0, failed: 0, sent: null, received: null, first: false }
    hosts.set(host, {
      host, requests: use.requests + 1, failed: use.failed + (isFailed(event) ? 1 : 0),
      sent: plus(use.sent, event.sent), received: plus(use.received, event.received), first: use.first || event.first === true,
    })
  }
  const all = [...hosts.values()].sort((a, b) => (b.received ?? -1) - (a.received ?? -1) || b.requests - a.requests)
  const sum = (of: (use: HostUse) => number | null): number => all.reduce((total, use) => total + (of(use) ?? 0), 0)
  return { events: events.slice(-REQUESTS_MAX), requests: events.length, failed: sum((use) => use.failed), sent: sum((use) => use.sent), received: sum((use) => use.received), hosts: all }
}

/** The calls of `run` that were open at `at`. */
function callsAt(run: Run, at: number): CallSpan[] {
  const open = run.spans.filter((span): span is CallSpan =>
    span.kind !== 'marker' && span.start <= at && (at <= span.end || (span.kind === 'waiting' && !run.ended)))
  // A reply that came at the second try spans the first one too, so the one that ended first is the one that was at work.
  const models = open.filter((span) => span.kind === 'model').sort((a, b) => a.end - b.end).slice(0, 1)
  const isSub = (span: CallSpan): boolean => span.kind === 'sub' || (span.kind === 'waiting' && span.sub)
  const tools = open.filter((span) => span.kind !== 'model' && !isSub(span))
  const subs = open.filter(isSub)
  // One tool around a call that a program made is that program, not another candidate.
  return [...models, ...subs.length > 0 && tools.length === 1 ? subs : [...tools, ...subs]]
}

/** Each of `events` with its run and the calls of `session` that may have made it. A subagent's calls are in its own trace. */
export function placeAll(events: readonly NetworkEvent[], runs: readonly Run[], session: string): Placed[] {
  return events.map((event) => {
    const run = runs.findLastIndex(({ start }) => start <= event.at)
    return { event, key: keyOf(event), run: run < 0 ? null : run, calls: run < 0 || event.session !== session ? [] : callsAt(runs[run]!, event.at) }
  })
}

/** A bar of the timeline. */
export interface Bar { start: number; end: number }

/** Puts bars that overlap into lanes of their own, `most` at most. What does not fit shares the last. */
export function lanesOf<T extends Bar>(bars: readonly T[], most: number): T[][] {
  const lanes: T[][] = []
  for (const bar of [...bars].sort((a, b) => a.start - b.start)) {
    const free = lanes.find((lane) => lane.at(-1)!.end <= bar.start)
    if (free !== undefined) free.push(bar)
    else if (lanes.length < most) lanes.push([bar])
    else lanes.at(-1)!.push(bar)
  }
  return lanes
}

/** Where the timeline of a run ends. A connection that stays open for hours must not press the run into a corner. */
export function endOf(run: Run, placed: readonly Placed[], now: number | null): number {
  let end = Math.max(run.end, now ?? 0)
  for (const { event } of placed) end = Math.max(end, event.at + (event.method === undefined ? 0 : event.ms ?? 0))
  return Math.max(end, run.start + 1)
}

/** Round marks for an axis of `width` milliseconds, six at most. */
export function marksOf(width: number): number[] {
  const rough = width / 5
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, [1, 2, 5, 10].map((times) => times * unit).find((size) => size >= rough)!)
  return Array.from({ length: Math.floor(width / step) + 1 }, (_, index) => index * step)
}

/** Which subagent made it, or null for the session itself. `names` are those it started, by id. */
export function subagentOf(event: NetworkEvent, session: string, names: ReadonlyMap<string, string>, tr?: Words): string | null {
  if (event.session === undefined || event.session === session) return null
  for (const id of [event.session, ...event.parents ?? []]) if (names.get(id)) return names.get(id)!
  return tr?.('aSubagent') ?? 'a subagent'
}
