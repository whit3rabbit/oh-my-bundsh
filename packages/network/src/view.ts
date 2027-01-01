/** What the page shows, worked out from the events. */
import type { Detail, NetworkEvent, StreamMessage } from './shared.ts'

/** As many as the engine keeps. */
const MAX_KEPT = 5_000

/** Takes in one message of the stream. */
export function receive(events: ReadonlyMap<number, NetworkEvent>, message: StreamMessage): ReadonlyMap<number, NetworkEvent> {
  if (!message.reset && message.events.length === 0) return events
  const next = new Map(message.reset ? [] : events)
  for (const event of message.events) next.set(event.id, event)
  for (const id of next.keys()) {
    if (next.size <= MAX_KEPT) break
    next.delete(id)
  }
  return next
}

/** The page's words, in the language of the user. Without them, as in the tests, it is English. */
export type Words = (key: 'sizeBytes' | 'sizeKb' | 'sizeMb' | 'durMs' | 'durS' | 'durMin' | 'durH' | 'unknownHost', params?: Record<string, string | number>) => string

/** What to call the other end. */
export const nameOf = ({ host, address }: Pick<NetworkEvent, 'host' | 'address'>, tr?: Words): string => host ?? address ?? tr?.('unknownHost') ?? 'unknown'

/** With the port, except where the protocol says it, or where it is ours. */
export function targetOf(event: NetworkEvent, tr?: Words): string {
  const name = nameOf(event, tr)
  const usual = { http: 80, https: 443, tcp: undefined, udp: undefined }[event.protocol]
  if (event.port === undefined || event.port === usual || event.incoming) return name
  return `${name.includes(':') ? `[${name}]` : name}:${event.port}`
}

/** Whether it stays on this computer. The address counts more than the name, because anyone can point a name here. */
export function isLocal({ host, address }: Pick<NetworkEvent, 'host' | 'address'>): boolean {
  if (address !== undefined) return /^(?:::ffff:)?127\.|^::1$/u.test(address)
  return host !== undefined && /^(?:127\.[\d.]+|::1|localhost|.+\.localhost)$/u.test(host)
}

export interface Filter { text: string; local: boolean }

/** `text` is looked for in the same places as in a search of the saved log. */
export function matches(event: NetworkEvent, { text, local }: Filter): boolean {
  if (!local && isLocal(event)) return false
  const wanted = text.trim().toLowerCase()
  return !wanted || [event.host, event.address, ...event.addresses ?? []].some(value => value?.toLowerCase().includes(wanted))
}

/** How many the filter leaves out only because they stay on this computer. */
export function hiddenIn(events: Iterable<NetworkEvent>, filter: Filter): number {
  if (filter.local) return 0
  let count = 0
  for (const event of events) if (isLocal(event) && matches(event, { ...filter, local: true })) count++
  return count
}

export interface Lookup { name: string; addresses: string[]; count: number; failed: number; last: number; error?: string }

const DNS_ERRORS = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'EAI_NODATA', 'EAI_FAIL'])

/** One row for each name that was looked up, the latest first. A connection that was used again asked for nothing. */
export function lookups(events: Iterable<NetworkEvent>): Lookup[] {
  const rows = new Map<string, Lookup>()
  for (const { host, addresses, error, at } of events) {
    const failed = error !== undefined && DNS_ERRORS.has(error)
    if (host === undefined || (!addresses?.length && !failed)) continue
    const row = rows.get(host) ?? { name: host, addresses: [], count: 0, failed: 0, last: 0 }
    rows.set(host, row)
    row.count++
    if (failed) row.failed++
    for (const address of addresses ?? []) if (!row.addresses.includes(address)) row.addresses.push(address)
    if (at >= row.last) {
      row.last = at
      if (failed) row.error = error
      else delete row.error
    }
  }
  return [...rows.values()].sort((a, b) => b.last - a.last)
}

/** What deserves a second look in an audit. */
export const isUnusual = ({ first, unreported, incoming }: NetworkEvent): boolean => !!(first || unreported || incoming)

export interface Outcome { text: string; tone: 'open' | 'done' | 'failed' }

export function outcomeOf({ state, status, error }: NetworkEvent): Outcome {
  if (state === 'failed') return { text: error ?? 'failed', tone: 'failed' }
  if (state === 'open') return { text: status === undefined ? 'open' : `${status}, open`, tone: 'open' }
  if (status !== undefined) return { text: String(status), tone: status >= 400 ? 'failed' : 'done' }
  return { text: 'closed', tone: 'done' }
}

/** A size: 840 bytes, 12.5 KB, 1.2 MB. */
export function size(bytes: number, tr?: Words): string {
  if (bytes < 1_024) return tr?.('sizeBytes', { size: bytes }) ?? `${bytes} bytes`
  const kilo = (bytes / 1_024).toFixed(1)
  const mega = (bytes / 1_048_576).toFixed(1)
  return bytes < 1_048_576 ? tr?.('sizeKb', { size: kilo }) ?? `${kilo} KB` : tr?.('sizeMb', { size: mega }) ?? `${mega} MB`
}

export function duration(ms: number, tr?: Words): string {
  if (ms < 1_000) return tr?.('durMs', { count: Math.round(ms) }) ?? `${Math.round(ms)} ms`
  const seconds = (ms / 1_000).toFixed(1)
  if (ms < 60_000) return tr?.('durS', { count: seconds }) ?? `${seconds} s`
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return tr?.('durMin', { count: minutes }) ?? `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return tr?.('durH', { hours, minutes: minutes % 60 }) ?? `${hours} h ${minutes % 60} min`
}

/** Who made the connection. `title` gives the name of a session, or nothing for one that the page does not know. */
export function ownerOf({ session, parents }: NetworkEvent, title: (id: string) => string | undefined): string {
  if (session === undefined) return 'No session'
  if (!parents?.length) return title(session) ?? session
  const boss = parents.at(-1)!
  return `Subagent of ${title(boss) ?? boss}`
}

const quoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`

/** The request as a command for bash or zsh, still masked. Undefined when what was sent is not known as it was sent. */
export function curlOf({ method, url, requestHeaders, sent }: Detail): string | undefined {
  if (!sent || sent.cut || (sent.bytes > 0 && sent.text === undefined)) return undefined
  if (requestHeaders.some(([name]) => name.toLowerCase() === 'content-encoding')) return undefined
  return [
    // Without `-g`, curl takes `[masked]` for a range. With `--compressed` it asks for what it can unpack itself.
    `curl -g --compressed -X ${quoted(method)} ${quoted(url)}`,
    ...requestHeaders.filter(([name]) => !/^(?:accept-encoding|content-length|host)$/iu.test(name)).map(([name, value]) => `-H ${quoted(`${name}: ${value}`)}`),
    ...sent.text ? [`--data-raw ${quoted(sent.text)}`] : [],
  ].join(' ')
}
