/** What survives a restart. Intercept is not part of it, so that nothing waits for a user who forgot about it. */
import { randomBytes } from 'node:crypto'
import { isIPv6 } from 'node:net'
import { join } from 'node:path'
import { readOwnFile, replaceFile } from './files.ts'

const MAX_HOSTS = 200
const MAX_RETIRED = 10

export interface Saved {
  saved: boolean
  autoStart: boolean
  port: number
  untouched: readonly string[]
  interceptHosts: readonly string[]
  retired: readonly string[]
  /** Only while the authority is saved too. Otherwise each start has a new one. */
  password?: string
}

export const isPort = (value: unknown): value is number => Number.isInteger(value) && (value === 0 || ((value as number) >= 1024 && (value as number) <= 65_535))

/** A host name, an address, or `*.` before a name. Undefined for anything else. */
export function hostPattern(text: string): string | undefined {
  const host = text.trim().toLowerCase().replaceAll(/^\[|\]$|\.$/gu, '')
  return isIPv6(host) || /^(?:\*\.)?[a-z\d_](?:[a-z\d._-]{0,251}[a-z\d_])?$/u.test(host) ? host : undefined
}

const list = (value: unknown): string[] => Array.isArray(value) ? value.filter(item => typeof item === 'string') : []
const hosts = (value: unknown): string[] => [...new Set(list(value).flatMap(item => hostPattern(item) ?? []))].slice(0, MAX_HOSTS)

export class Settings {
  now: Saved
  private readonly file: string
  private unsaved = randomBytes(24).toString('hex')

  constructor(directory: string) {
    this.file = join(directory, 'state.json')
    this.now = this.read()
  }

  /** Read again first, because another bundsh can have changed something else. */
  set(change: Partial<Saved>): void {
    const next = { ...this.read(), ...change }
    if (next.saved) next.password ??= this.unsaved
    else delete next.password
    this.now = { ...next, untouched: hosts(next.untouched), interceptHosts: hosts(next.interceptHosts), retired: list(next.retired).slice(-MAX_RETIRED) }
    replaceFile(this.file, `${JSON.stringify(this.now)}\n`)
  }

  password(): string {
    return this.now.password ?? this.unsaved
  }

  renewPassword(): void {
    this.unsaved = randomBytes(24).toString('hex')
    if (this.now.saved) this.set({ password: this.unsaved })
  }

  private read(): Saved {
    let found: Record<string, unknown> = {}
    try {
      found = JSON.parse(readOwnFile(this.file) ?? '{}') as Record<string, unknown> ?? {}
    } catch { /* Off is the default, and also what a damaged file means. */ }
    const { saved, autoStart, port, untouched, interceptHosts, retired, password } = found
    return {
      saved: saved === true, autoStart: autoStart === true, port: isPort(port) ? port : 0,
      untouched: hosts(untouched), interceptHosts: hosts(interceptHosts), retired: list(retired),
      ...typeof password === 'string' && /^[\da-f]{48}$/u.test(password) && { password },
    }
  }
}
