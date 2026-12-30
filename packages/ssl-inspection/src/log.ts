/** The latest requests of programs that use the proxy, in memory only. */
import { Captures } from './capture.ts'
import type { Exchange } from './shared.ts'

type Draft = Pick<Exchange, 'protocol' | 'host' | 'port'> & Partial<Exchange>

export class Log {
  /** Moves with every change. */
  revision = 0
  /** What is inside them. Nothing leaves it unmasked. */
  captures = new Captures()
  private readonly exchanges = new Map<number, Exchange>()
  private last = 0

  constructor(private readonly limit = 1_000) {}

  open(draft: Draft): Exchange {
    const exchange: Exchange = { id: ++this.last, at: Date.now(), sent: 0, received: 0, state: 'open', ...draft }
    this.exchanges.set(exchange.id, exchange)
    if (this.exchanges.size > this.limit) this.exchanges.delete(this.exchanges.keys().next().value!)
    this.revision++
    return exchange
  }

  /** One that ended stays as it was. */
  update(exchange: Exchange, change: Partial<Omit<Exchange, 'id' | 'at'>>): void {
    if (exchange.state !== 'open') return
    Object.assign(exchange, change)
    if (exchange.state !== 'open') exchange.ms = Math.max(0, Date.now() - exchange.at)
    this.revision++
  }

  add(exchange: Exchange, side: 'sent' | 'received', chunk: Uint8Array): void {
    exchange[side] += chunk.length
    this.captures.add(exchange.id, side, chunk)
    this.revision++
  }

  /** The latest first. */
  latest(count: number): Exchange[] {
    return [...this.exchanges.values()].slice(-count).reverse()
  }

  clear(): void {
    this.exchanges.clear()
    this.captures = new Captures()
    this.revision++
  }
}
