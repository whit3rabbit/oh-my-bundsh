/** The saved log: one file for each day, with a line for each connection. Only the user of this computer can read it. */
import { appendFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { AuditEntry, NetworkEvent } from './shared.ts'
import { belongsTo } from './store.ts'

export interface Limits { days: number; bytes: number; fileBytes: number }
export interface Filter { session?: string; text?: string; limit?: number }

const DAY_MS = 86_400_000
/** Several connections of one step are written at once. */
const DELAY_MS = 500
/** What waits while the disk is slow or full. */
const MAX_WAITING = 10_000
const FILE = /^(\d{4}-\d{2}-\d{2})\.(\d{3})\.jsonl$/u

export class Audit {
  private waiting: string[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  /** One after another, so that clearing the log cannot meet a write. */
  private work: Promise<unknown> = Promise.resolve()
  private pruned = ''

  constructor(
    private readonly directory: string,
    private readonly report: (error: string | undefined) => void,
    private readonly limits: Limits = { days: 14, bytes: 50 * 1024 * 1024, fileBytes: 5 * 1024 * 1024 },
  ) {}

  add({ id: _, ...entry }: NetworkEvent): void {
    this.waiting.push(`${JSON.stringify(entry satisfies AuditEntry)}\n`)
    if (this.waiting.length > MAX_WAITING) this.waiting.shift()
    this.timer ??= setTimeout(() => { void this.flush() }, DELAY_MS)
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    return this.queue(async () => {
      if (this.waiting.length === 0) return
      const lines = this.waiting
      this.waiting = []
      try {
        await this.write(lines.join(''))
        this.report(undefined)
      } catch (error) {
        // Tried again with the next one.
        this.waiting = [...lines, ...this.waiting].slice(-MAX_WAITING)
        this.report((error as NodeJS.ErrnoException).code ?? String(error))
      }
    })
  }

  /** The latest entries first. */
  read({ session, text, limit = Number.POSITIVE_INFINITY }: Filter = {}): Promise<AuditEntry[]> {
    const wanted = text?.trim().toLowerCase()
    return this.queue(async () => {
      const entries: AuditEntry[] = []
      for (const name of (await this.files()).reverse()) {
        const lines = (await readFile(join(this.directory, name), 'utf8')).split('\n')
        for (const line of lines.reverse()) {
          if (entries.length >= limit) return entries
          const entry = parse(line)
          if (!entry || (session && !belongsTo(entry, session))) continue
          if (wanted && ![entry.host, entry.address, entry.program, ...entry.addresses ?? []].some(value => value?.toLowerCase().includes(wanted))) continue
          entries.push(entry)
        }
      }
      return entries
    })
  }

  clear(): Promise<void> {
    this.waiting = []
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
function parse(line: string): AuditEntry | undefined {
  if (!line) return undefined
  try {
    const entry = JSON.parse(line) as AuditEntry | null
    return typeof entry?.at === 'number' && typeof entry.state === 'string' ? entry : undefined
  } catch {
    return undefined
  }
}
