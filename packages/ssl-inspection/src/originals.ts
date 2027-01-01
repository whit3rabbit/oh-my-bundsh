/**
 * Requests as programs sent them, keys included, so that the user can send one again. They are only in memory, and never
 * go to the page: it gets the masked form, and names what to change in it.
 */
import { hide, MAX_BODY, type Outgoing } from './intercept.ts'

export interface Target { secure: boolean; host: string; port: number; sni?: string }
export interface Original { target: Target; request: Outgoing }
interface Entry extends Original { at: number; chunks: Uint8Array[]; length: number; size: number }

export class Originals {
  private readonly entries = new Map<number, Entry>()
  private size = 0

  constructor(private readonly limit = 16 * 1024 * 1024) {}

  /** `request.body` is the start of it, and all of it if `whole`. */
  start(id: number, at: number, target: Target, request: Outgoing): void {
    this.delete(id)
    this.entries.set(id, { at, target, request: { ...request, body: Buffer.alloc(0) }, chunks: [], length: 0, size: 0 })
    this.grow(id, request.path.length + [...request.headers, ...request.hidden ?? []].reduce((sum, [name, value]) => sum + name.length + value.length, 0))
    this.add(id, request.body)
  }

  /** One that gets too long is no use any more. */
  add(id: number, chunk: Uint8Array): void {
    const entry = this.entries.get(id)
    if (!entry || chunk.length === 0) return
    entry.chunks.push(chunk)
    entry.length += chunk.length
    if (entry.length > MAX_BODY) this.delete(id)
    else this.grow(id, chunk.length)
  }

  /** The answer came. What is a key in its headers must not be seen in the form for the request either. */
  answered(id: number, headers: [string, string][]): void {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.request.hidden = hide(entry.request.hidden ?? [], headers)
    this.grow(id, headers.reduce((sum, [name, value]) => sum + name.length + value.length, 0))
  }

  /** The program sent all of it. */
  end(id: number): void {
    const entry = this.entries.get(id)
    if (entry) entry.request.whole = true
  }

  /** Undefined also when not all of it is here. */
  get(id: number, at: number): Original | undefined {
    const entry = this.entries.get(id)
    if (!entry || entry.at !== at || !entry.request.whole) return undefined
    return { target: entry.target, request: { ...entry.request, body: Buffer.concat(entry.chunks) } }
  }

  delete(id: number): void {
    this.size -= this.entries.get(id)?.size ?? 0
    this.entries.delete(id)
  }

  clear(): void {
    this.entries.clear()
    this.size = 0
  }

  private grow(id: number, by: number): void {
    this.entries.get(id)!.size += by
    this.size += by
    for (const oldest of this.entries.keys()) {
      if (this.size <= this.limit) return
      this.delete(oldest)
    }
  }
}
