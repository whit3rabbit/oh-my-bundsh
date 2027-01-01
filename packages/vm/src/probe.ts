/**
 * The engine starts each server twice: first to ask which protocol it speaks (`server/discover`), then to use it. Servers
 * from before July 2026 refuse that question. What a package said once it will say again, because its disk never changes,
 * so the runner keeps the refusal beside the disk and gives the same answer without starting a VM for it.
 */
import { createHash } from 'node:crypto'

const parse = (line: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(line)
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined
  } catch { return undefined }
}

/** Of a question, which wants an answer. */
export function idOf(line: string): string | number | undefined {
  const message = parse(line)
  return typeof message?.method === 'string' && (typeof message.id === 'string' || typeof message.id === 'number') ? message.id : undefined
}

/** `key` is the same for the same question, whatever its id. Another version of the engine may ask another one. */
export function probeOf(line: string): { id: string | number; key: string } | undefined {
  const message = parse(line)
  if (message?.method !== 'server/discover' || (typeof message.id !== 'string' && typeof message.id !== 'number')) return undefined
  return { id: message.id, key: createHash('sha256').update(JSON.stringify(message.params ?? null)).digest('hex') }
}

/** What to keep when `line` is the refusal of this question. */
export function refusalOf(line: string, { id, key }: { id: string | number; key: string }): string | undefined {
  const message = parse(line)
  // Only "there is no such method". Another error, such as a missing key, can be gone the next time.
  return message?.id === id && (message.error as { code?: unknown } | null | undefined)?.code === -32601 ? JSON.stringify({ key, error: message.error }) : undefined
}

/** The answer to this question from what was kept, or nothing when that was another question. */
export function answerFrom(kept: string, { id, key }: { id: string | number; key: string }): string | undefined {
  const refusal = parse(kept)
  return refusal?.key === key && typeof refusal.error === 'object' ? `${JSON.stringify({ jsonrpc: '2.0', id, error: refusal.error })}\n` : undefined
}

/** Gives `found` the first line that passes, once. */
export function firstLine(found: (line: string) => void): (chunk: Uint8Array) => void {
  const parts: Uint8Array[] = []
  let size = 0
  let done = false
  return (chunk) => {
    if (done) return
    const end = chunk.indexOf(10)
    parts.push(end < 0 ? chunk : chunk.subarray(0, end))
    size += chunk.length
    done = end >= 0 || size > 1 << 20
    if (end >= 0) found(Buffer.concat(parts).toString('utf8'))
  }
}
