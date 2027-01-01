/**
 * Compares the system's list of our connections with what Bun reported, once a second, but only while someone wants to
 * know. It finds who connected to us, and connections that Bun kept quiet about.
 */
import type { Ends } from './observe.ts'
import type { NetworkEvent } from './shared.ts'
import type { Reader } from './sockets.ts'
import type { Store } from './store.ts'

const MAX_REPORTED = 20_000

/** Bun and the system write the same address in different ways. */
const keyOf = ({ address, port, localPort }: Ends): string => `${address.replace(/^::ffff:(?=\d+\.)/iu, '').replace(/%.*$/u, '')} ${port} ${localPort}`

export class Poll {
  private readonly open = new Map<string, NetworkEvent>()
  private readonly reported = new Set<string>()
  /** Seen once. The report of a connection can come after the system already has it. */
  private suspects = new Set<string>()
  private readonly wanted = new Set<object>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | undefined

  constructor(
    private readonly reader: Reader,
    private readonly store: Store,
    private readonly report: (error: string | undefined) => void,
    private readonly every = 1_000,
  ) {}

  /** Bun told about this one. */
  known(ends: Ends): void {
    const key = keyOf(ends)
    // At the end again, because ports are used again.
    this.reported.delete(key)
    this.reported.add(key)
    if (this.reported.size > MAX_REPORTED) this.reported.delete(this.reported.values().next().value!)
  }

  /** Look until the returned function is called. */
  want(): () => void {
    const token = {}
    this.wanted.add(token)
    this.next(0)
    return () => {
      this.wanted.delete(token)
      if (this.wanted.size > 0) return
      clearTimeout(this.timer)
      this.timer = undefined
      this.forget()
    }
  }

  private errors = 0

  private next(delay: number): void {
    if (this.timer !== undefined || this.running || this.wanted.size === 0) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.running = this.look()
        .then(() => {
          this.errors = 0
          this.report(undefined)
        }, (error: unknown) => {
          this.errors = Math.min(this.errors + 1, 6)
          this.report(error instanceof Error ? error.message : String(error))
        })
        .finally(() => {
          this.running = undefined
          if (this.wanted.size === 0) this.forget()
          else this.next(this.errors > 0 ? Math.min(this.every * 2 ** this.errors, 60_000) : this.every)
        })
    }, delay)
    // It must not keep the engine alive.
    this.timer.unref()
  }

  /** Nobody looks any more, so nobody will see these end. */
  private forget(): void {
    for (const event of this.open.values()) this.store.update(event, { state: 'done' })
    this.open.clear()
    this.suspects.clear()
  }

  private async look(): Promise<void> {
    const connections = await this.reader(process.pid)
    // They stopped wanting it while we looked.
    if (this.wanted.size === 0) return
    const seen = new Set<string>()
    const suspects = new Set<string>()
    for (const connection of connections) {
      const { protocol, address, port, localPort, incoming } = connection
      if (!incoming && this.reported.has(keyOf(connection))) continue
      const key = `${protocol} ${keyOf(connection)}`
      seen.add(key)
      if (this.open.has(key)) continue
      if (incoming) this.open.set(key, this.store.open({ protocol, address, port: localPort, incoming: true }))
      else if (this.suspects.has(key)) this.open.set(key, this.store.open({ protocol, address, port, unreported: true }))
      else suspects.add(key)
    }
    this.suspects = suspects
    for (const [key, event] of this.open) {
      if (seen.has(key)) continue
      this.open.delete(key)
      this.store.update(event, { state: 'done' })
    }
  }
}
