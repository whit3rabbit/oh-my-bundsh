/**
 * Keeps what is inside the latest requests, in memory, for a user who wants to look. Bun hands it over before it is
 * encrypted. Nothing leaves this file unmasked.
 */
import { brotliDecompressSync, constants, inflateSync, unzipSync, zstdDecompressSync } from 'node:zlib'
import type { Body, Detail } from './shared.ts'

type Headers = [string, string][]
interface Content { chunks: Buffer[]; kept: number; bytes: number }
interface Capture { at: number; method: string; url: string; request: Headers; response?: Headers; sent?: Content; received?: Content }

/** The start of a longer body says enough. */
const MAX_BODY = 256 * 1024
const MAX_TOTAL = 32 * 1024 * 1024
/** A small compressed body can hold a huge one. */
const MAX_UNPACKED = 8 * 1024 * 1024
const MAX_TEXT = 512 * 1024

export const MASK = '[masked]'
const SECRET_NAME = /auth|cookie|token|secret|passw|api-?_?key|credential|signature|session|^(?:key|code|sig)$|[-_]key$/iu
/** Narrower, because a body has many names that only look like these, such as `max_tokens`. */
const SECRET_FIELD = /(?:token|secret|password|passwd|api-?_?key|access-?_?key|private-?_?key|signing-?_?key|encryption-?_?key|credentials?|authorization|cookie|auth|bearer|jwt|session-?_?id)$/iu
/** Shorter ones would also hide ordinary words. */
const MIN_SECRET = 8
/** Keys that are known by how they start. In JSON, a line break before one is `\n` or `\u000a`, whose last letter looks like a part of the key. */
const RAW_SECRET = /(?:\b|(?<=\\(?:[bfnrt]|u[\dA-Fa-f]{4})))(?:sk-ant-[\w-]{16,}|sk-(?:proj-)?[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b/gu
/** Not `Basic information`: a key has a digit, a capital or an equals sign. */
const AUTH_SCHEME = /(?:\b|(?<=\\(?:[bfnrt]|u[\dA-Fa-f]{4})))(Bearer|Basic) (?=[a-z._~+/-]*[A-Z0-9=])[A-Za-z0-9._~+/=-]{8,}/gu
/** A field with a text in JSON that is itself a text in JSON, up to four deep. Each level doubles the backslashes before a quote and adds one. */
const NESTED_FIELD = /(?<!\\)(\\{15}|\\{7}|\\{3}|\\)"([\w.-]{1,64})\1"\s{0,8}:\s{0,8}\1"/gu
const PEM_START = '-----BEGIN '

/** Private keys in PEM, and those of PGP. It looks for the parts one after another, so that a long text takes linear time. */
function maskPemBlocks(text: string): string {
  let out = ''
  let cursor = 0
  for (let start = text.indexOf(PEM_START); start !== -1;) {
    const name = start + PEM_START.length
    // A header is short. The dashes at its end can also be the start of the next one.
    const label = /^[A-Z0-9 ]{1,64}(?=-----)/u.exec(text.slice(name, name + 72))?.[0]
    if (!label || !/PRIVATE KEY(?: BLOCK)?$/u.test(label)) {
      start = text.indexOf(PEM_START, name)
      continue
    }
    const body = name + label.length + 5
    out += `${text.slice(cursor, body)}${MASK}`
    const end = text.indexOf(`-----END ${label}-----`, body)
    // Cut off, so all the rest may be the key.
    if (end === -1) return out
    cursor = end
    start = text.indexOf(PEM_START, end)
  }
  return out + text.slice(cursor)
}

/** The secret fields that `NESTED_FIELD` finds. No pattern looks for the end, because one would take quadratic time on many backslashes. */
function maskNestedFields(text: string): string {
  let out = ''
  let cursor = 0
  for (const { 0: head, 1: { length: depth } = '', 2: name = '', index } of text.matchAll(NESTED_FIELD)) {
    const start = index + head.length
    if (start < cursor || !SECRET_FIELD.test(name)) continue
    let end = text.length
    for (let from = start, quote; (quote = text.indexOf('"', from)) !== -1; from = quote + 1) {
      let slashes = 0
      while (quote - slashes > from && text[quote - slashes - 1] === '\\') slashes++
      // More backslashes belong to a quote inside the value, or to backslashes at its end. Fewer end the text around it.
      if (slashes < depth || slashes % (2 * depth + 2) === depth) {
        end = quote - Math.min(slashes, depth)
        break
      }
    }
    if (end === start) continue
    out += `${text.slice(cursor, start)}${MASK}`
    cursor = end
  }
  return out + text.slice(cursor)
}

/** How much of the start of `secret`, but not all of it, is at the end of `text`. As Knuth, Morris and Pratt do it, in linear time. */
function startAtEnd(text: string, secret: string): number {
  const back = [0]
  const longer = (length: number, char: string | undefined): number => {
    while (length > 0 && secret[length] !== char) length = back[length - 1]!
    return secret[length] === char ? length + 1 : 0
  }
  for (let index = 1, length = 0; index < secret.length; index++) back.push(length = longer(length, secret[index]))
  let length = 0
  for (let index = Math.max(0, text.length - secret.length + 1); index < text.length; index++) length = longer(length, text[index])
  return length
}

/** Where the key begins that the end of a cut text goes through, or the end if there is none. */
function cutKey(text: string, secrets: Iterable<string>): number {
  const known = [...secrets]
  let start = known.reduce((least, secret) => Math.min(least, text.length - startAtEnd(text, secret)), text.length)
  // A whole key that reaches into it must not lose its end, or it would not be found any more.
  for (let before = -1; before !== start;) {
    before = start
    for (const secret of known) {
      const from = Math.max(0, start - secret.length + 1)
      const found = text.slice(from, start + secret.length - 1).indexOf(secret)
      if (found !== -1) start = from + found
    }
  }
  return start
}

/** Every pattern has a length limit where two could compete, so that a long text takes linear time. */
function mask(text: string, secrets: Iterable<string>): string {
  let result = text
  for (const secret of secrets) result = result.replaceAll(secret, MASK)
  result = maskNestedFields(maskPemBlocks(result))
  return result
    .replaceAll(AUTH_SCHEME, (_, scheme: string) => `${scheme} ${MASK}`)
    .replaceAll(RAW_SECRET, MASK)
    .replaceAll(/"([\w.-]{1,64})"(\s{0,8}:\s{0,8})"(?:[^"\\]|\\.)+/gu, (all, name: string, between: string) => SECRET_FIELD.test(name) ? `"${name}"${between}"${MASK}` : all)
    .replaceAll(/([?&]|^)([\w.%-]{1,64})=[^&\s"'<>]+/gmu, (all, before: string, name: string) => SECRET_NAME.test(name) ? `${before}${name}=${MASK}` : all)
    // Telegram has the key in the path.
    .replaceAll(/\/bot\d{1,20}:[\w-]+/gu, `/bot${MASK}`)
}

/** What must not be seen anywhere else in the same request either. The longest first: a short one can be the start of another, whose rest would stay. */
function secretsOf({ url, request, response }: Capture): Set<string> {
  const values = [...request, ...response ?? []].flatMap(([name, value]) => {
    if (!SECRET_NAME.test(name)) return []
    // The rest of a new cookie are plain words, such as `HttpOnly`.
    return name.toLowerCase() === 'set-cookie' ? [value.split(';')[0]!] : value.split(/[\s;,]+/u)
  })
  try {
    for (const [name, value] of new URL(url).searchParams) {
      if (!SECRET_NAME.test(name)) continue
      values.push(value)
      const encoded = encodeURIComponent(value)
      if (encoded !== value) values.push(encoded)
    }
  } catch { /* Then it has none that we could name. */ }
  return new Set(values.flatMap(value => [value, value.slice(value.indexOf('=') + 1)]).filter(value => value.length >= MIN_SECRET).sort((a, b) => b.length - a.length))
}

function unpack(bytes: Buffer, encoding: string): Buffer {
  // Only the start may be here, or the reply still runs, so an end that is missing is no error.
  const options = { maxOutputLength: MAX_UNPACKED, finishFlush: constants.Z_SYNC_FLUSH }
  if (encoding === '' || encoding === 'identity') return bytes
  if (encoding === 'gzip' || encoding === 'x-gzip') return unzipSync(bytes, options)
  if (encoding === 'deflate') return inflateSync(bytes, options)
  if (encoding === 'br') return brotliDecompressSync(bytes, { ...options, finishFlush: constants.BROTLI_OPERATION_FLUSH })
  if (encoding === 'zstd') return zstdDecompressSync(bytes, { ...options, finishFlush: constants.ZSTD_e_flush })
  throw new Error('unknown encoding')
}

function bodyOf(content: Content, headers: Headers, secrets: Set<string>): Body {
  const { chunks, kept, bytes } = content
  const encoding = headers.find(([name]) => name.toLowerCase() === 'content-encoding')?.[1].trim().toLowerCase() ?? ''
  try {
    const plain = unpack(Buffer.concat(chunks), encoding)
    if (plain.includes(0)) return { bytes }
    const whole = kept === bytes
    // The cut can go through a letter.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(plain, { stream: !whole })
    // Masked first, so that a cut cannot leave the start of a key.
    const end = whole ? text.length : cutKey(text, secrets)
    const masked = mask(text.slice(0, end), secrets) + (end < text.length ? MASK : '')
    return { text: masked.slice(0, MAX_TEXT), bytes, ...(!whole || masked.length > MAX_TEXT) && { cut: true } }
  } catch {
    return { bytes }
  }
}

export class Captures {
  private readonly captures = new Map<number, Capture>()
  private total = 0

  constructor(private readonly maxBody = MAX_BODY, private readonly maxTotal = MAX_TOTAL) {}

  /** `content` is false where Bun reports none, so that it is not taken for empty. */
  start(id: number, at: number, method: string, url: string, headers: Headers, content = true): void {
    const empty = (): Content => ({ chunks: [], kept: 0, bytes: 0 })
    this.captures.set(id, { at, method, url, request: headers, ...content && { sent: empty(), received: empty() } })
    // So many small ones that their headers count.
    if (this.captures.size > 5_000) this.drop(this.captures.keys().next().value!)
  }

  respond(id: number, headers: Headers): void {
    const capture = this.captures.get(id)
    if (capture) capture.response = headers
  }

  add(id: number, side: 'sent' | 'received', chunk: string | Uint8Array): void {
    const content = this.captures.get(id)?.[side]
    if (!content) return
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    content.bytes += bytes.length
    const room = this.maxBody - content.kept
    if (room <= 0) return
    // A copy, because whoever reads the request may use the memory again.
    const part = Buffer.from(bytes.subarray(0, room))
    content.chunks.push(part)
    content.kept += part.length
    this.total += part.length
    for (const oldest of this.captures.keys()) {
      if (this.total <= this.maxTotal) break
      this.drop(oldest)
    }
  }

  /** `at` tells apart requests of an earlier run, whose numbers were the same. */
  detail(id: number, at: number): Detail | undefined {
    const capture = this.captures.get(id)
    if (!capture || capture.at !== at) return undefined
    const secrets = secretsOf(capture)
    const clean = (headers: Headers): Headers => headers.map(([name, value]) => [name, SECRET_NAME.test(name) ? MASK : mask(value, secrets)])
    const { method, url, request, response, sent, received } = capture
    return {
      method, url: mask(url, secrets), requestHeaders: clean(request), ...response && { responseHeaders: clean(response) },
      ...sent && { sent: bodyOf(sent, request, secrets) }, ...received && { received: bodyOf(received, response ?? [], secrets) },
    }
  }

  private drop(id: number): void {
    const { sent, received } = this.captures.get(id)!
    this.total -= (sent?.kept ?? 0) + (received?.kept ?? 0)
    this.captures.delete(id)
  }
}

/** Node and Bun give headers as one flat list of names and values, as text or bytes. */
export function pairs(flat: unknown): Headers {
  if (!Array.isArray(flat)) return []
  return Array.from({ length: Math.floor(flat.length / 2) }, (_, index) => [String(flat[index * 2]), String(flat[index * 2 + 1])])
}
