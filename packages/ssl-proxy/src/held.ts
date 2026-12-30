/**
 * The requests that wait for the user, who can look at them, change them, let them go or drop them. Off until the user
 * turns it on, also after a restart. What looks like a key is replaced by a numbered mark before the page sees it, and
 * put back when the request goes on.
 */
import { randomBytes } from 'node:crypto'
import { isSecretName, maskText, secretsOf, type Headers } from './mask.ts'
import type { HeldRequest, HeldSummary } from './shared.ts'

const MAX_HELD = 100
/** A longer one can wait too, but the user can neither see nor change its content. */
export const MAX_EDITABLE = 2 * 1024 * 1024

const TOKEN = /^[!#$%&'*+.^_`|~\dA-Za-z-]+$/u

export function matchesHost(host: string, patterns: readonly string[]): boolean {
  const name = host.replaceAll(/^\[|\]$/gu, '').toLowerCase()
  return patterns.some(pattern => pattern.startsWith('*.') ? name === pattern.slice(2) || name.endsWith(pattern.slice(1)) : name === pattern)
}

export interface Waiting {
  id: number
  at: number
  protocol: 'http' | 'https'
  host: string
  port: number
  method: string
  origin: string
  path: string
  headers: Headers
  /** Undefined when it is too long. */
  body: Buffer | undefined
}

/** Only what the user changed. */
export interface Edit { method?: string; path?: string; headers?: Headers; body?: string }

export type Decision =
  | { action: 'drop'; reason: 'user' | 'gone' | 'full' }
  /** `body` only when it is another one. */
  | { action: 'forward'; method: string; path: string; headers: Headers; body?: Buffer; edited: boolean }

class BadEdit extends Error {}

/** Keeps what was hidden from the page. */
class Vault {
  private readonly kept: string[] = []
  private readonly marks = new Map<string, string>()
  private readonly start: string
  private readonly pattern: RegExp

  constructor(texts: readonly string[]) {
    let tag = ''
    // The request itself could hold such a mark, or a part of one.
    while (texts.some(text => text.includes(`masked${tag}-`))) tag = randomBytes(4).toString('hex')
    this.start = `[masked${tag}-`
    this.pattern = new RegExp(`\\[masked${tag}-(\\d{1,8})\\]`, 'gu')
  }

  hide = (secret: string): string => {
    let mark = this.marks.get(secret)
    if (mark === undefined) {
      mark = `${this.start}${this.kept.push(secret)}]`
      this.marks.set(secret, mark)
    }
    return mark
  }

  /** What is hidden can hold marks too, always with a lower number. */
  restore(text: string, below = this.kept.length + 1): string {
    return text.replaceAll(this.pattern, (mark, digits: string) => {
      const number = Number(digits)
      if (number < 1 || number >= below) throw new BadEdit(`${mark} stands for nothing in this request.`)
      return this.restore(this.kept[number - 1]!, number)
    })
  }
}

interface Entry { input: Waiting; vault: Vault; page: HeldRequest; resolve: (decision: Decision) => void }

/** Undefined for bytes that are not text. */
function textOf(body: Buffer): string | undefined {
  if (body.includes(0)) return undefined
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body) } catch { return undefined }
}

const unchanged = ({ method, path, headers }: Waiting): Decision => ({ action: 'forward', method, path, headers, edited: false })

export class Held {
  enabled = false
  hosts: readonly string[] = []
  private readonly entries = new Map<number, Entry>()

  constructor(private readonly changed: () => void = () => {}) {}

  wants(host: string): boolean {
    return this.enabled && (this.hosts.length === 0 || matchesHost(host, this.hosts))
  }

  get size(): number {
    return this.entries.size
  }

  list(): HeldSummary[] {
    return [...this.entries.values()].map(({ page: { id, at, protocol, host, port, method, url } }) => ({ id, at, protocol, host, port, method, url }))
  }

  get(id: number): HeldRequest | undefined {
    return this.entries.get(id)?.page
  }

  /** Resolves when the user decided, or when `signal` says that the client is gone. */
  hold(input: Waiting, bytes: number | undefined, signal?: AbortSignal): Promise<Decision> {
    if (signal?.aborted) return Promise.resolve({ action: 'drop', reason: 'gone' })
    // Letting it through would break the promise that everything waits.
    if (this.entries.size >= MAX_HELD) return Promise.resolve({ action: 'drop', reason: 'full' })
    const { body, headers, origin, path, ...rest } = input
    const text = body && textOf(body)
    const secrets = secretsOf(`${origin}${path}`, headers)
    const vault = new Vault([path, text ?? '', ...secrets, ...headers.map(([, value]) => value)])
    const clean = (value: string): string => maskText(value, secrets, vault.hide)
    const page: HeldRequest = {
      ...rest, path: clean(path), url: `${origin}${clean(path)}`,
      headers: headers.map(([name, value]) => [name, isSecretName(name) ? vault.hide(value) : clean(value)]),
      ...text !== undefined && { body: clean(text) }, ...bytes !== undefined && { bytes }, ...body === undefined && { long: true },
    }
    return new Promise((resolve) => {
      const gone = (): void => { this.settle(input.id, { action: 'drop', reason: 'gone' }) }
      signal?.addEventListener('abort', gone, { once: true })
      this.entries.set(input.id, { input, vault, page, resolve: (decision) => {
        signal?.removeEventListener('abort', gone)
        resolve(decision)
      } })
      this.changed()
    })
  }

  drop(id: number): boolean {
    return this.settle(id, { action: 'drop', reason: 'user' })
  }

  /** Returns what is wrong with the edit. Then the request still waits. */
  forward(id: number, edit: Edit = {}): string | undefined {
    const entry = this.entries.get(id)
    if (!entry) return 'This request does not wait any more.'
    try {
      this.settle(id, this.apply(entry, edit))
      return undefined
    } catch (error) {
      if (error instanceof BadEdit) return error.message
      throw error
    }
  }

  forwardAll(): void {
    for (const [id, { input }] of [...this.entries]) this.settle(id, unchanged(input))
  }

  dropAll(reason: 'user' | 'gone' = 'user'): void {
    for (const id of [...this.entries.keys()]) this.settle(id, { action: 'drop', reason })
  }

  /** Everything is checked here, because Bun throws for what it cannot send. */
  private apply({ input, vault, page }: Entry, edit: Edit): Decision {
    const next = unchanged(input) as Extract<Decision, { action: 'forward' }>
    if (edit.method !== undefined && edit.method !== page.method) {
      next.method = edit.method.trim().toUpperCase()
      if (!TOKEN.test(next.method) || next.method.length > 32 || next.method === 'CONNECT') throw new BadEdit('This is not a method that can be sent.')
    }
    if (edit.path !== undefined && edit.path !== page.path) {
      next.path = vault.restore(edit.path)
      if (!/^\/[\x21-\x7e]*$/u.test(next.path)) throw new BadEdit('The path must start with / and hold no spaces or special letters. Write a space as %20.')
    }
    if (edit.headers !== undefined) {
      next.headers = edit.headers.map(([name, shown]) => {
        if (!TOKEN.test(name)) throw new BadEdit(`"${name}" is not a header name that can be sent.`)
        const value = vault.restore(shown)
        if (!/^[\t\x20-\x7e\x80-\xff]*$/u.test(value)) throw new BadEdit(`The value of ${name} holds a line break or a letter that a header cannot have.`)
        return [name, value]
      })
    }
    if (edit.body !== undefined && edit.body !== page.body) {
      if (page.body === undefined) throw new BadEdit('The content of this request cannot be changed.')
      const body = Buffer.from(vault.restore(edit.body))
      if (body.length > MAX_EDITABLE) throw new BadEdit('The content is too long.')
      next.body = body
    }
    next.edited = next.method !== input.method || next.path !== input.path || next.body !== undefined
      || JSON.stringify(next.headers) !== JSON.stringify(input.headers)
    return next
  }

  private settle(id: number, decision: Decision): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    this.entries.delete(id)
    entry.resolve(decision)
    this.changed()
    return true
  }
}
