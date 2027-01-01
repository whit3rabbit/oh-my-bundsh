/**
 * Requests that wait until the user forwards, changes or drops them. While this is on, no request to one of the hosts
 * gets by: one too many is refused. What is shown is masked, so an edit names only what the user changed, and everything
 * else goes out as the program sent it.
 */
import { Captures, MASK } from './capture.ts'
import type { Edit, Exchange, Paused, Waiting as Listed } from './shared.ts'
import { matchesHost } from './view.ts'

/** What a program sent. `body` is only the start when `whole` is false; the rest follows by itself. */
export interface Outgoing { method: string; path: string; headers: [string, string][]; body: Buffer; whole: boolean }
export type Decision = { action: 'forward'; request: Outgoing; changed: boolean } | { action: 'drop' | 'gone' | 'full' }

interface Waiting { request: Outgoing; shown: Paused; settle: (decision: Decision) => void }

const MAX_WAITING = 50
/** As much of a body as is kept while it waits. */
export const MAX_BODY = 512 * 1024
const MAX_HEADERS = 200
const MAX_LENGTH = 64 * 1024
/** As much of a path as the list has. */
const MAX_LISTED = 2_000

const TOKEN = /^[!#$%&'*+.^_`|~\da-z-]+$/iu
const PATH = /^\/[!-~]*$/u
const VALUE = /^[\t -~\u0080-\u00ff]*$/u

/** Masked, for the page. */
export function show({ id, at, protocol, host, port }: Pick<Exchange, 'id' | 'at' | 'protocol' | 'host' | 'port'>, { method, path, headers, body, whole }: Outgoing): Paused {
  const captures = new Captures(MAX_BODY, MAX_BODY)
  // Only the path is of interest, and a host could look like a key.
  captures.start(id, 0, method, `http://host${path}`, headers)
  captures.add(id, 'sent', body)
  const { url, requestHeaders, sent } = captures.detail(id, 0)!
  // A text field turns every line break into the short one, which would break a body that needs the long one.
  const text = body.length === 0 || (sent!.text !== undefined && !sent!.text.includes('\r'))
  return {
    id, at, protocol, host, port, method, path: url.slice('http://host'.length), headers: requestHeaders, body: { ...sent!, ...!whole && { cut: true } },
    editable: whole && !sent!.cut && text && !headers.some(([name]) => name.toLowerCase() === 'content-encoding'),
  }
}

/** Sent as it was shown means that nobody changed it. A mask in anything else would reach the server as a word. */
function restore(what: string, wanted: string, shown: string, original: string): string {
  if (wanted === shown) return original
  if (wanted.includes(MASK) && !original.includes(MASK)) throw new Error(`${what} still has ${MASK}. Write the real value in its place, or leave all of it as it was.`)
  return wanted
}

/** The request with the user's changes. It throws when they cannot be sent. */
export function apply(edit: Edit, request: Outgoing, shown: Paused): Outgoing {
  const method = edit.method ?? request.method
  if (method !== request.method && (method.length > 32 || !TOKEN.test(method) || method.toUpperCase() === 'CONNECT')) throw new Error('This is not a method that can be sent.')
  const path = edit.path === undefined ? request.path : restore('The path', edit.path, shown.path, request.path)
  if (path !== request.path && (path.length > MAX_LENGTH || !PATH.test(path))) throw new Error('The path must start with / and cannot have spaces or special letters. Write them as %20 and so on.')
  if ((edit.headers?.length ?? 0) > MAX_HEADERS) throw new Error(`There can be at most ${MAX_HEADERS} headers.`)
  const headers = edit.headers?.map(({ name, value, from }): [string, string] => {
    const [before, old] = from === undefined ? [undefined, undefined] : [request.headers[from], shown.headers[from]]
    const real = before && old ? restore(`The header ${name}`, value, old[1], before[1]) : restore(`The header ${name}`, value, '', '')
    if (before && name === before[0] && real === before[1]) return before
    if (name.length > 256 || !TOKEN.test(name)) throw new Error(`"${name.slice(0, 60)}" is not a name for a header.`)
    if (real.length > MAX_LENGTH || !VALUE.test(real)) throw new Error(`The header ${name} has a line break or a letter that cannot be sent.`)
    return [name, real]
  }) ?? request.headers
  if (edit.body === undefined || edit.body === (shown.body.text ?? '')) return { ...request, method, path, headers }
  if (!shown.editable) throw new Error('This body cannot be changed.')
  return { ...request, method, path, headers, body: Buffer.from(restore('The body', edit.body, shown.body.text ?? '', request.body.toString())) }
}

export class Intercept {
  private readonly waiting = new Map<number, Waiting>()
  /** Never on after a start. */
  on = false

  constructor(private readonly hosts: () => readonly string[], private readonly changed: () => void) {}

  wants(host: string): boolean {
    const hosts = this.hosts()
    return this.on && (hosts.length === 0 || matchesHost(host, hosts))
  }

  get count(): number { return this.waiting.size }

  /** What waits, the longest first. */
  list(): Listed[] {
    return [...this.waiting.values()].map(({ shown: { id, at, protocol, host, port, method, path } }) => ({ id, at, protocol, host, port, method, path: path.slice(0, MAX_LISTED) }))
  }

  /** One of them, or the one that waits longest. */
  shown(id?: number): Paused | undefined {
    return (id === undefined ? this.waiting.values().next().value : this.waiting.get(id))?.shown
  }

  /** `gone` ends it when the program gives up. */
  hold(exchange: Exchange, request: Outgoing, gone: AbortSignal): Promise<Decision> {
    if (gone.aborted) return Promise.resolve({ action: 'gone' })
    // Turned off while the body still arrived, so nobody would let it go any more.
    if (!this.on) return Promise.resolve({ action: 'forward', request, changed: false })
    if (this.waiting.size >= MAX_WAITING) return Promise.resolve({ action: 'full' })
    const { id } = exchange
    return new Promise((resolve) => {
      const leave = (): void => { this.settle(id, { action: 'gone' }) }
      this.waiting.set(id, { request, shown: show(exchange, request), settle: (decision) => {
        gone.removeEventListener('abort', leave)
        resolve(decision)
      } })
      gone.addEventListener('abort', leave, { once: true })
      this.changed()
    })
  }

  /** False when it does not wait any more. It throws when the changes cannot be sent, and then it still waits. */
  forward(id: number, edit: Edit): boolean {
    const entry = this.waiting.get(id)
    if (!entry) return false
    const request = apply(edit, entry.request, entry.shown)
    const { method, path, headers, body } = entry.request
    const same = request.method === method && request.path === path && request.body === body && JSON.stringify(request.headers) === JSON.stringify(headers)
    return this.settle(id, { action: 'forward', request, changed: !same })
  }

  drop(id: number): boolean {
    return this.settle(id, { action: 'drop' })
  }

  forwardAll(): void {
    for (const [id, { request }] of [...this.waiting]) this.settle(id, { action: 'forward', request, changed: false })
  }

  dropAll(): void {
    for (const id of [...this.waiting.keys()]) this.settle(id, { action: 'drop' })
  }

  private settle(id: number, decision: Decision): boolean {
    const entry = this.waiting.get(id)
    if (!entry) return false
    this.waiting.delete(id)
    entry.settle(decision)
    this.changed()
    return true
  }
}
