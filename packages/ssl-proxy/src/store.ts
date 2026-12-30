/** The latest requests, in memory. */
import type { ProxyEvent } from './shared.ts'

type Draft = Omit<ProxyEvent, 'id' | 'at' | 'state' | 'sent' | 'received'>

export class Store {
  private readonly events = new Map<number, ProxyEvent>()
  private readonly listeners = new Set<(event: ProxyEvent) => void>()
  private last = 0

  constructor(private readonly limit = 5_000) {}

  open(draft: Draft): ProxyEvent {
    const event: ProxyEvent = { id: ++this.last, at: Date.now(), state: 'open', sent: 0, received: 0, ...draft }
    this.events.set(event.id, event)
    if (this.events.size > this.limit) this.events.delete(this.events.keys().next().value!)
    this.tell(event)
    return event
  }

  /** What settled stays as it is. */
  update(event: ProxyEvent, change: Partial<Omit<ProxyEvent, 'id' | 'at'>>): void {
    if (event.state !== 'open') return
    Object.assign(event, change)
    if (event.state !== 'open') event.ms = Math.max(0, Date.now() - event.at)
    this.tell(event)
  }

  /** Oldest first. */
  all(): ProxyEvent[] {
    return [...this.events.values()]
  }

  onChange(listener: (event: ProxyEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private tell(event: ProxyEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}
