/** What survives a restart. That requests are paused does not, because programs would hang without anyone knowing why. */
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isPrivate, privateFolder, writePrivate } from './files.ts'
import type { KeyMode } from './shared.ts'
import { cleanHosts } from './view.ts'

export interface Saved { autoStart: boolean; port: number; mode: KeyMode; passthrough: string[]; interceptHosts: string[] }

/** 0 lets the system choose. Lower ones need more rights. */
export const isPort = (port: unknown): port is number => Number.isInteger(port) && (port === 0 || (Number(port) >= 1_024 && Number(port) <= 65_535))

/** 192 random bits, in letters that an address takes as they are. */
const newPassword = (): string => randomBytes(24).toString('base64url')

/** The password is in the file only beside a saved key. With a key in memory, nothing that knew it works after a restart. */
const textOf = (saved: Saved, password: string): string => `${JSON.stringify({ ...saved, ...saved.mode === 'saved' && { password } })}\n`

const hosts = (value: unknown): string[] => Array.isArray(value) ? cleanHosts(value.filter(host => typeof host === 'string')) : []

export class Settings {
  saved: Saved = { autoStart: false, port: 0, mode: 'memory', passthrough: [], interceptHosts: [] }

  /** What a program needs to use the proxy. */
  password = newPassword()
  private readonly file: string
  private written: string

  constructor(private readonly directory: string) {
    this.file = join(directory, 'state.json')
    let stored = ''
    try {
      const { autoStart, port, mode, passthrough, interceptHosts, password } = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>
      this.saved = {
        autoStart: autoStart === true, port: isPort(port) ? port : 0, mode: mode === 'saved' ? 'saved' : 'memory',
        passthrough: hosts(passthrough), interceptHosts: hosts(interceptHosts),
      }
      // One that others could read is no secret any more.
      if (this.saved.mode === 'saved' && typeof password === 'string' && /^[\w-]{32}$/u.test(password) && isPrivate(this.file)) this.password = stored = password
    } catch { /* Off is the default, and also what a damaged file means. */ }
    // Without a usable password this differs from what `set` writes, so the next one writes it.
    this.written = textOf(this.saved, stored)
  }

  /** A new certificate gets a new password, because its programs have to be set up again anyway. */
  set(change: Partial<Saved>, renew = false): void {
    const next = { ...this.saved, ...change }
    next.passthrough = cleanHosts(next.passthrough)
    next.interceptHosts = cleanHosts(next.interceptHosts)
    const password = renew || next.mode !== this.saved.mode ? newPassword() : this.password
    const text = textOf(next, password)
    if (text !== this.written) {
      privateFolder(this.directory)
      writePrivate(this.file, text)
      this.written = text
    }
    this.saved = next
    this.password = password
  }
}
