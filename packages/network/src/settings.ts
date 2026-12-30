/** What survives a restart: the two switches, and which hosts were contacted before. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Draft } from './store.ts'
import { isLocal } from './view.ts'

const MAX_HOSTS = 5_000
/** Many hosts can be new at once, and the request that this is about must go on. */
const SAVE_MS = 250

export class Settings {
  audit = false
  content = false
  private hosts = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private saving: Promise<void> = Promise.resolve()
  private files = 0
  /** How often the switches or the whole list were saved. */
  private changes = 0

  constructor(private readonly directory: string, private readonly failed: (error: unknown) => void) {
    try {
      const saved = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8')) as { audit?: unknown; content?: unknown; hosts?: unknown } | null
      this.audit = saved?.audit === true
      this.content = this.audit && saved?.content === true
      if (Array.isArray(saved?.hosts)) this.hosts = new Set(saved.hosts.filter(host => typeof host === 'string').slice(-MAX_HOSTS))
    } catch { /* Off is the default, and also what a damaged file means. */ }
  }

  set(change: { audit?: boolean; content?: boolean }): void {
    const next = { audit: this.audit, content: this.content, ...change }
    next.content &&= next.audit
    this.write(next)
    Object.assign(this, next)
  }

  /** Whether nobody contacted this host before. Without the log that means since the start, because nothing is saved. */
  first = (draft: Draft): boolean => {
    const host = draft.host ?? draft.address
    if (!host || draft.incoming || isLocal(draft) || this.hosts.has(host)) return false
    this.hosts.add(host)
    if (this.hosts.size > MAX_HOSTS) this.hosts.delete(this.hosts.values().next().value!)
    if (this.audit) {
      this.timer ??= setTimeout(() => { void this.flush() }, SAVE_MS)
      this.timer.unref()
    }
    return true
  }

  forget(): void {
    this.hosts.clear()
    if (existsSync(this.directory)) this.write(this)
  }

  /** Save the hosts that wait for it. */
  flush(): Promise<void> {
    if (this.timer === undefined) return this.saving
    this.stopWaiting()
    this.saving = this.saving.then(async () => {
      const next = this.nextFile()
      const { changes } = this
      try {
        await mkdir(this.directory, { recursive: true, mode: 0o700 })
        await writeFile(next, this.text(this), { mode: 0o600 })
        // A switch was saved in the meantime, with these hosts. This older state must not undo it.
        if (changes === this.changes) renameSync(next, this.file())
        else await rm(next, { force: true })
      } catch (error) {
        await rm(next, { force: true }).catch(() => {})
        this.failed(error)
      }
    })
    return this.saving
  }

  private stopWaiting(): void {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private file(): string { return join(this.directory, 'state.json') }

  private nextFile(): string { return `${this.file()}.${process.pid}.${++this.files}.tmp` }

  private text({ audit, content }: { audit: boolean; content: boolean }): string {
    return `${JSON.stringify({ audit, content, hosts: [...this.hosts] })}\n`
  }

  /** At once, so that a switch never says something that is not saved. */
  private write(state: { audit: boolean; content: boolean }): void {
    this.stopWaiting()
    this.changes++
    const next = this.nextFile()
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    writeFileSync(next, this.text(state), { mode: 0o600 })
    renameSync(next, this.file())
  }
}
