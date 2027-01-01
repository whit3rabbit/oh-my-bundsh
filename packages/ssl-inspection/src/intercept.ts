/**
 * Requests and answers that wait until the user forwards, changes or drops them. While this is on, none to or from one of
 * the hosts gets by: one too many is refused. What is shown is masked, so an edit names only what the user changed, and
 * everything else goes out as the program or the server sent it.
 */
import { Captures, MASK } from './capture.ts'
import type { Edit, Exchange, Kind, Paused, Waiting as Listed } from './shared.ts'
import { matchesHost } from './view.ts'

type Rows = [string, string][]
/**
 * What a program sent. `body` is only the start when `whole` is false; the rest follows by itself. `hidden` is what it had
 * before the user changed it. It never goes out, but a key that is not in its header any more can still be elsewhere, and
 * only the name of that header told that it is one.
 */
export interface Outgoing { method: string; path: string; headers: Rows; body: Buffer; whole: boolean; hidden?: Rows }
/** What a server sent. `body` is as in `Outgoing`, and still compressed. */
export interface Answer { status: number; headers: Rows; body: Buffer; whole: boolean; hidden?: Rows }
export type Decision<T> = { action: 'forward'; value: T; changed: boolean } | { action: 'drop' | 'gone' | 'full' }

interface Waiting {
  shown: Paused
  /** It throws when the changes cannot be sent, and then it still waits. */
  forward: (edit: Edit) => void
  drop: () => void
}
type Place = Pick<Exchange, 'id' | 'at' | 'protocol' | 'host' | 'port'>

const MAX_WAITING = 50
/** As much of a body as is kept while it waits. */
export const MAX_BODY = 512 * 1024
const MAX_HEADERS = 200
const MAX_LENGTH = 64 * 1024
/** As much of a path as the list has. */
const MAX_LISTED = 2_000

const keyOf = (id: number, kind: Kind): string => `${kind}-${id}`

const TOKEN = /^[!#$%&'*+.^_`|~\da-z-]+$/iu
const PATH = /^\/[!-~]*$/u
const VALUE = /^[\t -~\u0080-\u00ff]*$/u

/** What `hidden` has to be after a change, each once. The fields of a path are masked by their names, like headers. */
export function hide(before: Rows, headers: Rows, path = '/'): Rows {
  const fields = [...new URL(path, 'http://host').searchParams].flatMap(([name, value]): Rows => [[name, value], [name, encodeURIComponent(value)]])
  const rows = [...before, ...headers, ...fields].filter(([name]) => !/^content-(?:encoding|type)$/iu.test(name))
  return [...new Map(rows.map(row => [JSON.stringify(row), row])).values()]
}

/** Masked, for the page. */
export function show({ id, at, protocol, host, port }: Place, { method, path, headers, body, whole, hidden = [] }: Outgoing): Paused {
  const captures = new Captures(MAX_BODY, MAX_BODY)
  // Only the path is of interest, and a host could look like a key.
  captures.start(id, 0, method, `http://host${path}`, [...headers, ...hidden])
  captures.add(id, 'sent', body)
  const { url, requestHeaders, sent } = captures.detail(id, 0)!
  // A text field turns every line break into the short one, which would break a body that needs the long one.
  const text = body.length === 0 || sent!.text !== undefined
  return {
    kind: 'request', id, at, protocol, host, port, method, path: url.slice('http://host'.length), headers: requestHeaders.slice(0, headers.length), body: { ...sent!, ...!whole && { cut: true } },
    editable: whole && text && isPlain(sent!) && !headers.some(([name]) => name.toLowerCase() === 'content-encoding'),
  }
}

const isPlain = ({ text = '', cut }: Paused['body']): boolean => !cut && !text.includes('\r')
/** Those never have a body, whatever their headers say. */
const isEmpty = (method: string, status: number): boolean => method === 'HEAD' || status === 204 || status === 304

/** The same for an answer. A key of the request is masked in it, too. */
function showAnswer({ id, at, protocol, host, port }: Place, { method, path, headers, hidden = [] }: Outgoing, { status, headers: answered, body, whole }: Answer): Paused {
  const captures = new Captures(MAX_BODY, MAX_BODY)
  captures.start(id, 0, method, `http://host${path}`, [...headers, ...hidden])
  captures.respond(id, answered)
  captures.add(id, 'received', body)
  const { url, responseHeaders, received } = captures.detail(id, 0)!
  return {
    kind: 'answer', id, at, protocol, host, port, method, path: url.slice('http://host'.length), status, headers: responseHeaders!, body: { ...received!, ...!whole && { cut: true } },
    // Compressed is fine here: the text is unpacked, and a changed one goes out as it is.
    editable: whole && !isEmpty(method, status) && (body.length === 0 || received!.text !== undefined) && isPlain(received!),
  }
}

/** Sent as it was shown means that nobody changed it. A mask in anything else would reach the server as a word. */
function restore(what: string, wanted: string, shown: string, original: string): string {
  if (wanted === shown) return original
  if (wanted.includes(MASK) && !original.includes(MASK)) throw new Error(`${what} still has ${MASK}. Write the real value in its place, or leave all of it as it was.`)
  return wanted
}

function changeHeaders(edit: Edit, original: [string, string][], shown: Paused): [string, string][] {
  if ((edit.headers?.length ?? 0) > MAX_HEADERS) throw new Error(`There can be at most ${MAX_HEADERS} headers.`)
  return edit.headers?.map(({ name, value, from }): [string, string] => {
    const [before, old] = from === undefined ? [undefined, undefined] : [original[from], shown.headers[from]]
    const real = before && old ? restore(`The header ${name}`, value, old[1], before[1]) : restore(`The header ${name}`, value, '', '')
    if (before && name === before[0] && real === before[1]) return before
    if (name.length > 256 || !TOKEN.test(name)) throw new Error(`"${name.slice(0, 60)}" is not a name for a header.`)
    if (real.length > MAX_LENGTH || !VALUE.test(real)) throw new Error(`The header ${name} has a line break or a letter that cannot be sent.`)
    return [name, real]
  }) ?? original
}

/** The request with the user's changes. It throws when they cannot be sent. */
export function apply(edit: Edit, request: Outgoing, shown: Paused): Outgoing {
  const method = edit.method ?? request.method
  if (method !== request.method && (method.length > 32 || !TOKEN.test(method) || method.toUpperCase() === 'CONNECT')) throw new Error('This is not a method that can be sent.')
  const path = edit.path === undefined ? request.path : restore('The path', edit.path, shown.path, request.path)
  if (path !== request.path && (path.length > MAX_LENGTH || !PATH.test(path))) throw new Error('The path must start with / and cannot have spaces or special letters. Write them as %20 and so on.')
  const headers = changeHeaders(edit, request.headers, shown)
  const text = shown.body.text ?? ''
  let { body } = request
  if (edit.body !== undefined && edit.body !== text) {
    if (!shown.editable) throw new Error('This body cannot be changed.')
    body = Buffer.from(restore('The body', edit.body, text, body.toString()))
  }
  const next = { ...request, method, path, headers, body }
  return isSame(next, request) ? request : { ...next, hidden: hide(request.hidden ?? [], request.headers, request.path) }
}

/** The answer with the user's changes. It throws when they cannot be sent. */
function applyToAnswer(edit: Edit, answer: Answer, shown: Paused): Answer {
  const status = edit.status ?? answer.status
  if (status !== answer.status && (!Number.isInteger(status) || status < 200 || status > 599)) throw new Error('The status must be a number from 200 to 599.')
  let headers = changeHeaders(edit, answer.headers, shown)
  let { body } = answer
  const text = shown.body.text ?? ''
  if (edit.body !== undefined && edit.body !== text) {
    if (!shown.editable) throw new Error('This body cannot be changed.')
    body = Buffer.from(restore('The body', edit.body, text, ''))
    headers = headers.filter(([name]) => name.toLowerCase() !== 'content-encoding')
  }
  if (isSame({ ...answer, status, headers, body }, answer)) return answer
  if (isEmpty('', status) && !(answer.whole && body.length === 0)) throw new Error(`An answer with the status ${status} has no body. Empty the body first, or leave the status.`)
  // A wrong length would break the connection. Only a body that is all here has one that we know.
  const before = answer.headers.find(([name]) => name.toLowerCase() === 'content-length')
  const length: [string, string] | undefined = answer.whole && !isEmpty(shown.method, status) ? ['content-length', String(body.length)] : status === 204 ? undefined : before
  return { ...answer, status, headers: [...headers.filter(([name]) => name.toLowerCase() !== 'content-length'), ...length ? [length] : []], body, hidden: hide([], answer.headers) }
}

/** Whether nothing was changed. A body that was not is the same object. */
function isSame<T extends Outgoing | Answer>({ body, ...one }: T, { body: other, ...two }: T): boolean {
  return body === other && JSON.stringify(one) === JSON.stringify(two)
}

export class Intercept {
  /** By `keyOf`: the answer to a request that waited can wait, too. */
  private readonly waiting = new Map<string, Waiting>()
  /** For requests. Never on after a start. */
  on = false
  /** The same for answers. */
  answers = false

  constructor(private readonly hosts: () => readonly string[], private readonly changed: () => void) {}

  wants(host: string, kind: Kind = 'request'): boolean {
    const hosts = this.hosts()
    return this.isOn(kind) && (hosts.length === 0 || matchesHost(host, hosts))
  }

  get count(): number { return this.waiting.size }

  /** What waits, the longest first. */
  list(): Listed[] {
    return [...this.waiting.values()].map(({ shown: { headers: _, body: __, editable: ___, path, ...rest } }) => ({ ...rest, path: path.slice(0, MAX_LISTED) }))
  }

  /** One of them, or the one that waits longest. */
  shown(id?: number, kind: Kind = 'request'): Paused | undefined {
    return (id === undefined ? this.waiting.values().next().value : this.waiting.get(keyOf(id, kind)))?.shown
  }

  /** `gone` ends it when the program gives up. */
  hold(exchange: Exchange, request: Outgoing, gone: AbortSignal): Promise<Decision<Outgoing>> {
    return this.wait('request', request, () => show(exchange, request), (edit, shown) => apply(edit, request, shown), gone)
  }

  /** `request` is what the server got. `gone` is also for a server that left before it sent all. */
  holdAnswer(exchange: Exchange, request: Outgoing, answer: Answer, gone: AbortSignal): Promise<Decision<Answer>> {
    return this.wait('answer', answer, () => showAnswer(exchange, request, answer), (edit, shown) => applyToAnswer(edit, answer, shown), gone)
  }

  /** False when it does not wait any more. It throws when the changes cannot be sent, and then it still waits. */
  forward(id: number, edit: Edit, kind: Kind = 'request'): boolean {
    const entry = this.waiting.get(keyOf(id, kind))
    entry?.forward(edit)
    return entry !== undefined
  }

  drop(id: number, kind: Kind = 'request'): boolean {
    const entry = this.waiting.get(keyOf(id, kind))
    entry?.drop()
    return entry !== undefined
  }

  /** Both, or only one kind. */
  forwardAll(kind?: Kind): void {
    for (const { shown, forward } of [...this.waiting.values()]) if (kind === undefined || shown.kind === kind) forward({})
  }

  dropAll(): void {
    for (const { drop } of [...this.waiting.values()]) drop()
  }

  private isOn(kind: Kind): boolean { return kind === 'request' ? this.on : this.answers }

  private wait<T extends Outgoing | Answer>(kind: Kind, value: T, show: () => Paused, change: (edit: Edit, shown: Paused) => T, gone: AbortSignal): Promise<Decision<T>> {
    if (gone.aborted) return Promise.resolve({ action: 'gone' })
    // Turned off while the body still arrived, so nobody would let it go any more.
    if (!this.isOn(kind)) return Promise.resolve({ action: 'forward', value, changed: false })
    if (this.waiting.size >= MAX_WAITING) return Promise.resolve({ action: 'full' })
    const shown = show()
    const key = keyOf(shown.id, kind)
    return new Promise((resolve) => {
      const settle = (decision: Decision<T>): void => {
        this.waiting.delete(key)
        gone.removeEventListener('abort', leave)
        resolve(decision)
        this.changed()
      }
      const leave = (): void => { settle({ action: 'gone' }) }
      this.waiting.set(key, {
        shown,
        forward: (edit) => {
          const next = change(edit, shown)
          settle({ action: 'forward', value: next, changed: !isSame(next, value) })
        },
        drop: () => { settle({ action: 'drop' }) },
      })
      gone.addEventListener('abort', leave, { once: true })
      this.changed()
    })
  }
}
