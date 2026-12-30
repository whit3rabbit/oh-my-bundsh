/** A saved log: one file for each day, with a line for each connection. Only the user of this computer can read it. */
import { appendFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { NetworkEvent } from './shared.ts'
import { belongsTo } from './store.ts'
import { isLocal } from './view.ts'

export interface Limits { days: number; bytes: number; fileBytes: number }
export interface Filter { session?: string; text?: string; before?: number; limit?: number; local?: boolean }

const DAY_MS = 86_400_000
/** Several connections of one step are written at once. */
const DELAY_MS = 500
/** What waits while the disk is slow or full, in characters. */
const MAX_WAITING = 10 * 1024 * 1024
const FILE = /^(\d{4}-\d{2}-\d{2})\.(\d{3})\.jsonl$/u

export class Audit<Entry extends NetworkEvent = NetworkEvent> {
  private waiting: string[] = []
  private size = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  /** One after another, so that clearing the log cannot meet a write. */
  private work: Promise<unknown> = Promise.resolve()
  private pruned = ''

  constructor(
    private readonly directory: string,
    private readonly report: (error: string | undefined) => void,
    private readonly limits: Limits = { days: 14, bytes: 50 * 1024 * 1024, fileBytes: 5 * 1024 * 1024 },
  ) {}

  add(entry: Entry): void {
    const line = `${JSON.stringify(entry)}\n`
    this.waiting.push(line)
    this.size += line.length
    while (this.size > MAX_WAITING) this.size -= this.waiting.shift()!.length
    this.timer ??= setTimeout(() => { void this.flush() }, DELAY_MS)
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    return this.queue(async () => {
      if (this.waiting.length === 0) return
      const lines = this.waiting
      this.waiting = []
      this.size = 0
      try {
        await this.write(lines.join(''))
        this.report(undefined)
      } catch (error) {
        // Tried again with the next one.
        const merged = [...lines, ...this.waiting]
        this.waiting = merged
        this.size = merged.reduce((sum, { length }) => sum + length, 0)
        while (this.size > MAX_WAITING) this.size -= this.waiting.shift()!.length
        this.report((error as NodeJS.ErrnoException).code ?? String(error))
      }
    })
  }

  /** The latest entries first. */
  read({ session, text, before = Number.POSITIVE_INFINITY, limit = Number.POSITIVE_INFINITY, local }: Filter = {}): Promise<Entry[]> {
    const wanted = text?.trim().toLowerCase()
    return this.queue(async () => {
      const entries: Entry[] = []
      for (const name of (await this.files()).reverse()) {
        const lines = (await readFile(join(this.directory, name), 'utf8')).split('\n')
        for (const line of lines.reverse()) {
          if (entries.length >= limit) return entries
          const entry = parse<Entry>(line)
          if (!entry || entry.at >= before || (session && !belongsTo(entry, session))) continue
          if (local === false && isLocal(entry)) continue
          if (wanted && ![entry.host, entry.address, ...entry.addresses ?? []].some(value => value?.toLowerCase().includes(wanted))) continue
          entries.push(entry)
        }
      }
      return entries
    })
  }

  /** One entry. The number alone is not enough, because it starts again with the engine. */
  find(id: number, at: number): Promise<Entry | undefined> {
    const idNeedle = `"id":${id}`
    const atNeedle = `"at":${at}`
    const targetDates = new Set([
      new Date(at).toISOString().slice(0, 10),
      new Date(at - DAY_MS).toISOString().slice(0, 10),
      new Date(at + DAY_MS).toISOString().slice(0, 10),
    ])
    return this.queue(async () => {
      const all = (await this.files()).reverse()
      const preferred = all.filter(name => targetDates.has(name.slice(0, 10)))
      const rest = all.filter(name => !targetDates.has(name.slice(0, 10)))
      for (const name of [...preferred, ...rest]) {
        for (const line of (await readFile(join(this.directory, name), 'utf8')).split('\n')) {
          // Lines can be long, so only matching ones are worth parsing.
          if (!line.includes(idNeedle) || !line.includes(atNeedle)) continue
          const entry = parse<Entry>(line)
          if (entry && entry.id === id && entry.at === at) return entry
        }
      }
      return undefined
    })
  }

  clear(): Promise<void> {
    this.waiting = []
    this.size = 0
    return this.queue(async () => {
      for (const name of await this.files()) await rm(join(this.directory, name), { force: true })
    })
  }

  private queue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.work.then(run)
    this.work = result.catch(() => {})
    return result
  }

  /** Oldest first, and only ours. */
  private async files(): Promise<string[]> {
    const names = await readdir(this.directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    return names.filter(name => FILE.test(name)).sort()
  }

  private async write(text: string): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const today = new Date().toISOString().slice(0, 10)
    const last = (await this.files()).at(-1)
    const [, day, part] = FILE.exec(last ?? '') ?? []
    let name = `${today}.001.jsonl`
    // A clock that was set back must not start a file that sorts before the last one.
    if (last && day! >= today) name = (await stat(join(this.directory, last))).size < this.limits.fileBytes ? last : `${day}.${String(Number(part) + 1).padStart(3, '0')}.jsonl`
    // It holds where someone's work connects to, so other users of this computer cannot read it.
    await appendFile(join(this.directory, name), text, { mode: 0o600 })
    if (this.pruned !== name) await this.prune()
    this.pruned = name
  }

  private async prune(): Promise<void> {
    const oldest = new Date(Date.now() - this.limits.days * DAY_MS).toISOString().slice(0, 10)
    let bytes = 0
    for (const [index, name] of (await this.files()).reverse().entries()) {
      const path = join(this.directory, name)
      // A new file will grow to its full size before this runs again.
      bytes += index === 0 ? this.limits.fileBytes : (await stat(path)).size
      if (index > 0 && (bytes > this.limits.bytes || name.slice(0, 10) < oldest)) await rm(path, { force: true })
    }
  }
}

/** Another program, or a crash in the middle of a write, may have left anything there. */
function parse<Entry extends NetworkEvent>(line: string): Entry | undefined {
  if (!line) return undefined
  try {
    const entry = JSON.parse(line) as Entry | null
    return typeof entry?.at === 'number' && typeof entry.state === 'string' ? entry : undefined
  } catch {
    return undefined
  }
}
