/** What survives a restart. That requests are paused does not, because programs would hang without anyone knowing why. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { privateFolder, writePrivate } from './files.ts'
import type { KeyMode } from './shared.ts'
import { cleanHosts } from './view.ts'

export interface Saved { autoStart: boolean; port: number; mode: KeyMode; passthrough: string[]; interceptHosts: string[] }

/** 0 lets the system choose. Lower ones need more rights. */
export const isPort = (port: unknown): port is number => Number.isInteger(port) && (port === 0 || (Number(port) >= 1_024 && Number(port) <= 65_535))

const hosts = (value: unknown): string[] => Array.isArray(value) ? cleanHosts(value.filter(host => typeof host === 'string')) : []

export class Settings {
  saved: Saved = { autoStart: false, port: 0, mode: 'memory', passthrough: [], interceptHosts: [] }

  constructor(private readonly directory: string) {
    try {
      const { autoStart, port, mode, passthrough, interceptHosts } = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8')) as Record<string, unknown>
      this.saved = {
        autoStart: autoStart === true, port: isPort(port) ? port : 0, mode: mode === 'saved' ? 'saved' : 'memory',
        passthrough: hosts(passthrough), interceptHosts: hosts(interceptHosts),
      }
    } catch { /* Off is the default, and also what a damaged file means. */ }
  }

  set(change: Partial<Saved>): void {
    const next = { ...this.saved, ...change }
    next.passthrough = cleanHosts(next.passthrough)
    next.interceptHosts = cleanHosts(next.interceptHosts)
    if (JSON.stringify(next) === JSON.stringify(this.saved)) return
    privateFolder(this.directory)
    writePrivate(join(this.directory, 'state.json'), `${JSON.stringify(next)}\n`)
    this.saved = next
  }
}
