/** Finds out for which session a process runs. */
import type { Owner } from './observe.ts'

export interface Process {
  parent: number
  /** Its process group. The engine starts each program as the leader of a new one. */
  group: number
  /** When it started, in milliseconds since 1970, at least to the second. */
  start: number
  name: string
}

interface Root extends Owner { at: number; ended: boolean }

/** The clock that a process's start is read from can be off by a second or two. */
const TOLERANCE_MS = 5_000
const MAX_ROOTS = 5_000

export class Processes {
  /** What the engine started, by process id. One that ended stays, because its own children may still run. */
  private readonly roots = new Map<number, Root>()
  /** Processes that were found before, so that one stays known when the program between it and the engine ends. */
  private known = new Map<string, Owner>()

  constructor(private readonly engine: number) {}

  started(pid: number, owner: Owner): void {
    // In the order in which they started, also when the system gave a number out again.
    this.roots.delete(pid)
    this.roots.set(pid, { ...owner, at: Date.now(), ended: false })
    if (this.roots.size <= MAX_ROOTS) return
    for (const [old, { ended }] of this.roots) {
      if (!ended) continue
      this.roots.delete(old)
      return
    }
  }

  ended(pid: number): void {
    const root = this.roots.get(pid)
    if (root) root.ended = true
  }

  /** Everything in `table` that runs for the engine, with its session if that is known. The engine is in it too. */
  owned(table: ReadonlyMap<number, Process>): Map<number, Owner> {
    const found = new Map<number, Owner | undefined>([[this.engine, {}]])
    const rootOf = (pid: number, { start }: Process): Root | undefined => {
      const root = this.roots.get(pid)
      // Otherwise the system gave the number to another program.
      return root && start <= root.at + TOLERANCE_MS ? root : undefined
    }
    const rootBefore = ({ group, start }: Process): Root | undefined => {
      const root = this.roots.get(group)
      // Windows gives out the number of a parent again while its children live.
      return root && start >= root.at - TOLERANCE_MS ? root : undefined
    }
    const find = (pid: number): Owner | undefined => {
      const path: number[] = []
      let owner: Owner | undefined
      for (let at = pid; ;) {
        if (found.has(at)) { owner = found.get(at); break }
        const process = table.get(at)
        if (!process) break
        path.push(at)
        // Two processes that name each other as parents cannot exist, but the table is not read in one moment.
        found.set(at, undefined)
        const root = rootOf(at, process) ?? this.known.get(`${at} ${process.start}`)
          // Its parent ended. Its group still has the number of the program that the engine started, which nobody else gets while the group lives.
          ?? (table.has(process.group) ? undefined : rootBefore(process))
        if (root) { owner = { ...root.session && { session: root.session }, ...root.parents && { parents: root.parents } }; break }
        at = process.parent
      }
      for (const at of path) found.set(at, owner)
      return owner
    }
    const known = new Map<string, Owner>()
    const owned = new Map<number, Owner>()
    for (const [pid, process] of table) {
      const owner = find(pid)
      if (!owner) continue
      owned.set(pid, owner)
      if (pid !== this.engine) known.set(`${pid} ${process.start}`, owner)
    }
    this.known = known
    return owned
  }
}
