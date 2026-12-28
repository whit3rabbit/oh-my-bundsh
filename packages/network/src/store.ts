/** The latest connections, in memory. */
import type { NetworkEvent } from './shared.ts'

export type Draft = Omit<NetworkEvent, 'id' | 'at' | 'state' | 'first'>
type Change = Partial<Omit<NetworkEvent, 'id' | 'at'>>

export class Store {
  private readonly events = new Map<number, NetworkEvent>()
  private readonly listeners = new Set<(event: NetworkEvent) => void>()
  private readonly settled = new Set<(event: NetworkEvent) => void>()
  private last = 0

  /** `first` says whether this is the first contact with a host. */
  constructor(private readonly limit = 5_000, private readonly first: (draft: Draft) => boolean = () => false) {}

  open(draft: Draft): NetworkEvent {
    const event: NetworkEvent = { id: ++this.last, at: Date.now(), state: 'open', ...draft, ...this.first(draft) && { first: true } }
    this.events.set(event.id, event)
    if (this.events.size > this.limit) {
      const [id, oldest] = this.events.entries().next().value!
      this.events.delete(id)
      // Nobody hears of it again, so the log must have it now.
      if (oldest.state === 'open') this.tell(this.settled, oldest)
    }
    this.tell(this.listeners, event)
    return event
  }

  update(event: NetworkEvent, change: Change): void {
    if (event.state !== 'open') return
    Object.assign(event, change)
    if (event.state !== 'open') event.ms = Math.max(0, Date.now() - event.at)
    // It may have been dropped to make room, and its settling was told then.
    if (!this.events.has(event.id)) return
    this.tell(this.listeners, event)
    if (event.state !== 'open') this.tell(this.settled, event)
  }

  /** Oldest first. */
  all(): NetworkEvent[] {
    return [...this.events.values()]
  }

  /** Called for each new event and each change of one. */
  onChange(listener: (event: NetworkEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Called once for each event, when nothing more will change. */
  onSettled(listener: (event: NetworkEvent) => void): () => void {
    this.settled.add(listener)
    return () => { this.settled.delete(listener) }
  }

  private tell(listeners: Set<(event: NetworkEvent) => void>, event: NetworkEvent): void {
    for (const listener of listeners) listener(event)
  }
}

/** Whether an event belongs to a session or to one of its subagents. */
export const belongsTo = (event: Pick<NetworkEvent, 'session' | 'parents'>, session: string): boolean =>
  event.session === session || (event.parents?.includes(session) ?? false)
