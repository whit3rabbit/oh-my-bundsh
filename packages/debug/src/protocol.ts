/**
 * One connection to a debug adapter, which speaks the Debug Adapter Protocol: https://microsoft.github.io/debug-adapter-protocol
 * Derived from https://github.com/hy-sde/dsh-tool-debug, a port of https://github.com/can1357/oh-my-pi (MIT).
 * Copyright (c) 2026 hy-sde. Copyright (c) 2025 Mario Zechner. Copyright (c) 2025-2026 Can Bölük.
 */
import type { Readable, Writable } from 'node:stream'
import { HarnessError } from '@deepseek-ai/dsh-llm'

export type DebugErrorCode = 'DEBUG_ABORTED' | 'DEBUG_FAILED' | 'DEBUG_NOT_ALLOWED' | 'DEBUG_NO_SESSION' | 'DEBUG_TIMEOUT' | 'DEBUG_UNAVAILABLE'

export class DebugError extends HarnessError {
  constructor(message: string, code: DebugErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'DebugError'
  }
}

/** Adapters send what they like, so readers check the fields they use. */
export type Body = Record<string, any>

export interface Handlers {
  event(name: string, body: Body): void
  /** A request from the adapter. Returns whether it is accepted. */
  request(command: string, args: Body): boolean
  closed(): void
}

/** A message is a stack or a page of variables. More than this is a fault, and would fill the engine's memory. */
const MAX_MESSAGE_BYTES = 16 * 1024 * 1024
const HEADER_END = '\r\n\r\n'

export class Connection {
  private readonly pending = new Map<number, { resolve(body: Body): void; reject(error: Error): void }>()
  private chunks: Buffer[] = []
  private buffered = 0
  /** Bytes needed before there is anything to parse. */
  private needed = 0
  private seq = 0
  open = true

  constructor(private readonly input: Readable, private readonly output: Writable, private readonly handlers: Handlers) {
    input.on('data', (chunk: Buffer) => this.receive(chunk))
    for (const event of ['end', 'close', 'error'] as const) input.on(event, () => this.close())
    // Without a listener, writing to an adapter that has exited would stop the engine.
    output.on('error', () => this.close())
  }

  /** Send a request and wait for its answer. */
  request(command: string, args: Body = {}, { signal, timeoutMs = 30_000 }: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<Body> {
    if (signal?.aborted) return Promise.reject(aborted())
    if (!this.open) return Promise.reject(new DebugError('The debugger has exited', 'DEBUG_FAILED'))
    const { promise, resolve, reject } = Promise.withResolvers<Body>()
    const seq = ++this.seq
    const timer = setTimeout(() => reject(new DebugError(`The debugger did not answer "${command}" within ${Math.round(timeoutMs / 1000)} seconds`, 'DEBUG_TIMEOUT')), timeoutMs)
    const abort = (): void => reject(aborted())
    signal?.addEventListener('abort', abort, { once: true })
    this.pending.set(seq, { resolve, reject })
    try {
      this.sendWithSeq(seq, { type: 'request', command, arguments: args })
    } catch (error) {
      reject(error instanceof Error ? error : new DebugError(String(error), 'DEBUG_FAILED'))
    }
    return promise.finally(() => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      this.pending.delete(seq)
    })
  }

  close(): void {
    if (!this.open) return
    this.open = false
    this.chunks = []
    this.buffered = 0
    this.input.destroy()
    this.output.destroy()
    const waiters = [...this.pending.values()]
    this.pending.clear()
    for (const { reject } of waiters) reject(new DebugError('The debugger exited before it answered', 'DEBUG_FAILED'))
    this.handlers.closed()
  }

  private sendWithSeq(seq: number, message: Body): number {
    const text = JSON.stringify({ seq, ...message })
    this.output.write(`Content-Length: ${Buffer.byteLength(text)}${HEADER_END}${text}`)
    return seq
  }

  private send(message: Body): number {
    return this.sendWithSeq(++this.seq, message)
  }

  private receive(chunk: Buffer): void {
    if (!this.open) return
    this.chunks.push(chunk)
    this.buffered += chunk.length
    if (this.buffered < this.needed) return
    let buffer = Buffer.concat(this.chunks)
    this.needed = 0
    for (;;) {
      const headerEnd = buffer.indexOf(HEADER_END)
      if (headerEnd < 0) {
        if (buffer.length > 64 * 1024) return this.close()
        break
      }
      const length = Number(/^content-length: *(\d+)/imu.exec(buffer.toString('latin1', 0, headerEnd))?.[1])
      if (!(length <= MAX_MESSAGE_BYTES)) return this.close()
      const end = headerEnd + HEADER_END.length + length
      if (buffer.length < end) {
        this.needed = end
        break
      }
      const text = buffer.toString('utf8', headerEnd + HEADER_END.length, end)
      buffer = buffer.subarray(end)
      let message: Body
      try {
        const parsed: unknown = JSON.parse(text)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return this.close()
        message = parsed as Body
      } catch {
        return this.close()
      }
      this.dispatch(message)
      if (!this.open) return
    }
    this.chunks = buffer.length > 0 ? [buffer] : []
    this.buffered = buffer.length
  }

  private dispatch(message: Body): void {
    if (message.type === 'event') this.handlers.event(String(message.event), message.body ?? {})
    else if (message.type === 'request') {
      const success = this.handlers.request(String(message.command), message.arguments ?? {})
      this.send({ type: 'response', request_seq: message.seq, command: message.command, success, ...success ? {} : { message: 'not supported' } })
    } else if (message.type === 'response') {
      const waiting = this.pending.get(message.request_seq as number)
      if (message.success) waiting?.resolve(message.body ?? {})
      else waiting?.reject(new DebugError(`${message.command}: ${explain(message)}`, 'DEBUG_FAILED'))
    }
  }
}

export const aborted = (): DebugError => new DebugError('The call was stopped by a timeout or cancellation', 'DEBUG_ABORTED')

/** The reason in an error response. Its text can have {placeholders}, with their values beside it. */
function explain({ message, body }: Body): string {
  const { format, variables } = body?.error ?? {}
  if (typeof format !== 'string') return String(message ?? 'failed')
  return format.replace(/\{(\w+)\}/gu, (placeholder, name: string) => String(variables?.[name] ?? placeholder))
}
