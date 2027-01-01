/** The latest requests of programs that use the proxy, in memory only. */
import { Captures } from './capture.ts'
import { Originals } from './originals.ts'
import type { Answer, Outgoing } from './intercept.ts'
import type { Detail, Exchange } from './shared.ts'

type Draft = Pick<Exchange, 'protocol' | 'host' | 'port'> & Partial<Exchange>

/** As much of a path as the list has. The details have all of it. */
const MAX_PATH = 2_000

export class Log {
  /**
   * Moves with every change of the state, also those that only the plugin knows of. It starts with the time, in steps that
   * are finer than changes can come, so that a page that stayed open over a restart does not take the new state for the
   * one that it has.
   */
  revision = Date.now() * 1_000
  /** What is inside them. Nothing leaves it unmasked. */
  private captures = new Captures()
  /** The same with their keys, to send one again. */
  readonly originals = new Originals()
  /** A page that saw less has rows that are gone now. */
  private begun = this.revision
  private readonly exchanges = new Map<number, { exchange: Exchange; changed: number; sent?: number; received?: number }>()
  private last = 0

  constructor(private readonly limit = 1_000) {}

  open(draft: Draft): Exchange {
    const exchange: Exchange = { id: ++this.last, at: Date.now(), sent: 0, received: 0, state: 'open', ...draft }
    this.exchanges.set(exchange.id, { exchange, changed: this.touch() })
    if (this.exchanges.size > this.limit) {
      const oldest = this.exchanges.keys().next().value!
      this.exchanges.delete(oldest)
      this.originals.delete(oldest)
    }
    return exchange
  }

  /** Something changed that is not in the list. */
  touch(): number { return ++this.revision }

  /** One that ended stays as it was. */
  update(exchange: Exchange, change: Partial<Omit<Exchange, 'id' | 'at'>>): void {
    if (exchange.state !== 'open') return
    Object.assign(exchange, change)
    if (exchange.state !== 'open') exchange.ms = Math.max(0, Date.now() - exchange.at)
    this.mark(exchange)
  }

  /** What goes to the server. Its body follows with `add()`. */
  ask(exchange: Exchange, url: string, { method, headers, hidden = [] }: Outgoing): void {
    const entry = this.exchanges.get(exchange.id)
    if (entry) entry.sent = headers.length
    this.captures.start(exchange.id, exchange.at, method, url, [...headers, ...hidden])
  }

  /** What the program gets. Again when the user changed it. */
  respond(exchange: Exchange, { headers, hidden = [] }: Pick<Answer, 'headers' | 'hidden'>): void {
    const entry = this.exchanges.get(exchange.id)
    if (entry) entry.received = headers.length
    this.captures.respond(exchange.id, [...headers, ...hidden])
    this.originals.answered(exchange.id, headers)
  }

  /** A body that went to nobody, so that it does not count. */
  keep(exchange: Exchange, side: 'sent' | 'received', body: Uint8Array): void {
    this.captures.add(exchange.id, side, body)
  }

  /** What is inside, without the headers that are only there to mask them elsewhere. */
  detail(id: number, at: number): Detail | undefined {
    const { sent, received } = this.exchanges.get(id) ?? {}
    const detail = this.captures.detail(id, at)
    if (!detail || sent === undefined) return undefined
    const { responseHeaders } = detail
    return { ...detail, requestHeaders: detail.requestHeaders.slice(0, sent), ...responseHeaders && { responseHeaders: responseHeaders.slice(0, received) } }
  }

  add(exchange: Exchange, side: 'sent' | 'received', chunk: Uint8Array): void {
    exchange[side] += chunk.length
    this.captures.add(exchange.id, side, chunk)
    this.mark(exchange)
  }

  /** The path for the list, masked as in the details. Again with the answer, whose headers can hold a key that is in the path. */
  describe(exchange: Exchange, { path, headers, hidden = [] }: Outgoing, given?: Pick<Answer, 'headers' | 'hidden'>): void {
    const answer = given && [...given.headers, ...given.hidden ?? []]
    const host = 'http://host'
    const captures = new Captures(0, 0)
    captures.start(0, 0, '', `${host}${path}`, [...headers, ...hidden])
    if (answer) captures.respond(0, answer)
    const type = /^[\w.+-]{1,60}\/[\w.+-]{1,60}/u.exec(answer?.find(([name]) => name.toLowerCase() === 'content-type')?.[1].trim() ?? '')?.[0]
    // Masked first, so that a cut cannot leave the start of a key.
    this.update(exchange, { path: captures.detail(0, 0)!.url.slice(host.length, host.length + MAX_PATH), ...type && { type: type.toLowerCase() } })
  }

  /** The latest first. */
  latest(count: number): Exchange[] {
    return [...this.exchanges.values()].slice(-count).reverse().map(({ exchange }) => exchange)
  }

  /** What changed after a revision, or all when a page with that revision cannot go on from there. `oldest` is the first that is still kept. */
  since(revision: number | undefined): { exchanges: Exchange[]; whole: boolean; oldest: number } {
    const whole = revision === undefined || !(revision >= this.begun && revision <= this.revision)
    const rows = [...this.exchanges.values()]
    return { whole, oldest: rows[0]?.exchange.id ?? this.last + 1, exchanges: rows.filter(({ changed }) => whole || changed > revision!).reverse().map(({ exchange }) => exchange) }
  }

  clear(): void {
    this.exchanges.clear()
    this.captures = new Captures()
    this.originals.clear()
    this.begun = this.touch()
  }

  private mark(exchange: Exchange): void {
    const changed = this.touch()
    const entry = this.exchanges.get(exchange.id)
    if (entry) entry.changed = changed
  }
}
