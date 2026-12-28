/** Looks at the sockets of programs once a second, but only while someone wants to know. */
import { programName } from './observe.ts'
import type { Processes } from './processes.ts'
import type { NetworkEvent } from './shared.ts'
import type { Reader } from './sockets.ts'
import type { Store } from './store.ts'

export class Poll {
  private readonly open = new Map<string, NetworkEvent>()
  private readonly wanted = new Set<object>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | undefined

  constructor(
    private readonly reader: Reader,
    private readonly processes: Processes,
    private readonly store: Store,
    private readonly engine: number,
    private readonly report: (error: string | undefined) => void,
    private readonly every = 1_000,
  ) {}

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

  private next(delay: number): void {
    if (this.timer !== undefined || this.running || this.wanted.size === 0) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.running = this.look().then(() => { this.report(undefined) }, (error: unknown) => { this.report(error instanceof Error ? error.message : String(error)) })
        .finally(() => {
          this.running = undefined
          if (this.wanted.size === 0) this.forget()
          else this.next(this.every)
        })
    }, delay)
    // It must not keep the engine alive.
    this.timer.unref()
  }

  /** Nobody looks any more, so nobody will see these end. */
  private forget(): void {
    for (const event of this.open.values()) this.store.update(event, { state: 'done' })
    this.open.clear()
  }

  private async look(): Promise<void> {
    const table = await this.reader.processes()
    const owned = this.processes.owned(table)
    const connections = await this.reader.connections([...owned.keys()])
    // They stopped wanting it while we looked.
    if (this.wanted.size === 0) return
    // The engine's own are reported as they happen. What is left was made in a way that Bun does not report.
    const reported = new Set(this.store.all().flatMap(({ source, address, port }) => source === 'engine' && address ? [`${address} ${port}`] : []))
    const seen = new Set<string>()
    for (const { pid, protocol, address, port, localPort } of connections) {
      if (pid === this.engine && reported.has(`${address} ${port}`)) continue
      const key = `${pid} ${protocol} ${address} ${port} ${localPort}`
      // Two processes can share one, such as a shell and its child.
      if (seen.has(key)) continue
      seen.add(key)
      if (this.open.has(key)) continue
      this.open.set(key, this.store.open({ ...owned.get(pid), source: 'program', program: programName(table.get(pid)?.name ?? ''), protocol, address, port }))
    }
    for (const [key, event] of this.open) {
      if (seen.has(key)) continue
      this.open.delete(key)
      this.store.update(event, { state: 'done' })
    }
  }
}
