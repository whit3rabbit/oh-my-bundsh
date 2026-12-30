/**
 * Starts pyright, and makes "find references" and "rename" wait until pyright has listed the project's files. It lists them on a
 * timer after it starts and answers from those it has so far, so an early answer looks complete but is not.
 * argv: the path of pyright's own start file, then its arguments.
 */
import { createRequire } from 'node:module'
import { PassThrough } from 'node:stream'
import v8 from 'node:v8'

/** Split a stream of LSP messages. `each` gets the parsed message, and the bytes to pass on. */
function messages(each: (message: { method?: string; params?: { message?: unknown } }, raw: Buffer) => void): (chunk: Uint8Array) => void {
  let buffer = Buffer.alloc(0)
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    for (let header; (header = buffer.indexOf('\r\n\r\n')) >= 0;) {
      const end = header + 4 + Number(/content-length: *(\d+)/iu.exec(buffer.toString('latin1', 0, header))?.[1])
      // Also stops here when there is no length, and pyright then never answers.
      if (!(buffer.length >= end)) return
      const raw = buffer.subarray(0, end)
      buffer = buffer.subarray(end)
      each(JSON.parse(raw.toString('utf8', header + 4)), raw)
    }
  }
}

let listed = false
const held: Buffer[] = []
let fallbackTimer: ReturnType<typeof setTimeout> | undefined

const release = (): void => {
  if (listed) return
  listed = true
  if (fallbackTimer !== undefined) {
    clearTimeout(fallbackTimer)
    fallbackTimer = undefined
  }
  for (const raw of held.splice(0)) input.write(raw)
}

const input = new PassThrough()
const receive = messages((message, raw) => {
  if (!listed && (message.method === 'textDocument/references' || message.method === 'textDocument/rename')) held.push(raw)
  else input.write(raw)
  if (!listed && message.method === 'initialized' && fallbackTimer === undefined) {
    fallbackTimer = setTimeout(release, 5_000)
    fallbackTimer.unref?.()
  }
})
// Also after the files are listed: the start of a message that is still arriving is in `receive`.
process.stdin.on('data', receive).on('end', () => input.end())
Object.defineProperty(process, 'stdin', { value: input })

const watch = messages(({ method, params }) => {
  if (method !== 'window/logMessage' || !/^(?:Found \d+ source files?|No source files found\.)$/u.test(String(params?.message))) return
  release()
})
const write = process.stdout.write.bind(process.stdout) as (...args: unknown[]) => boolean
process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
  if (!listed) watch(typeof chunk === 'string' ? Buffer.from(chunk, typeof rest[0] === 'string' ? rest[0] as BufferEncoding : 'utf8') : chunk)
  return write(chunk, ...rest)
}) as typeof process.stdout.write

// Pyright asks for this once for each file and more. Bun walks the whole heap to answer, which made a search through
// 1000 files take 18 seconds instead of one. Pyright only needs it to see when memory runs low.
const measure = v8.getHeapStatistics
let measured = { at: -Infinity, value: undefined as unknown as v8.HeapInfo }
v8.getHeapStatistics = () => {
  if (performance.now() - measured.at > 1000) measured = { value: measure(), at: performance.now() }
  return measured.value
}

const [start] = process.argv.splice(2, 1)
createRequire(import.meta.url)(start as string)
