/** What survives a restart: the two switches, and which hosts were contacted before. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Draft } from './store.ts'
import { isLocal } from './view.ts'

const MAX_HOSTS = 5_000
/** Several new hosts are written at once, so that a request does not wait for the disk. */
const SAVE_MS = 250

export class Settings {
  audit = false
  content = false
  private hosts = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined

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
    if (this.audit) this.timer ??= setTimeout(this.flush, SAVE_MS)
    return true
  }

  /** Writes new hosts that still wait for it. */
  flush = (): void => {
    if (this.timer === undefined) return
    try { this.write(this) } catch (error) { this.failed(error) }
  }

  forget(): void {
    this.hosts.clear()
    if (existsSync(this.directory)) this.write(this)
  }

  private write({ audit, content }: { audit: boolean; content: boolean }): void {
    clearTimeout(this.timer)
    this.timer = undefined
    const path = join(this.directory, 'state.json')
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    writeFileSync(`${path}.tmp`, `${JSON.stringify({ audit, content, hosts: [...this.hosts] })}\n`, { mode: 0o600 })
    renameSync(`${path}.tmp`, path)
  }
}
