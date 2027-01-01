/** Hands a file to an open page, because only a browser can decode it, and takes back its text. */
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Answer } from './shared.ts'

/** Finds pages that went away without closing their connection. */
const KEEP_ALIVE = 20_000
/** A half hour of speech has about 30,000 characters. */
const MAX_ANSWER = 1024 * 1024

interface Job { readonly page: ServerResponse; readonly file: Uint8Array; readonly settle: (answer: Answer) => void }

export class Broker {
  /** Open pages, the last one to connect at the end. */
  readonly #pages = new Map<ServerResponse, ReturnType<typeof setInterval>>()
  /** By a random id that only the page with the job is told. */
  readonly #jobs = new Map<string, Job>()

  get connected(): boolean { return this.#pages.size > 0 }

  /** @param language - a tag, or undefined for the one that the user speaks. */
  async transcribe(file: Uint8Array, language: string | undefined, signal: AbortSignal | undefined): Promise<Answer> {
    signal?.throwIfAborted()
    const page = [...this.#pages.keys()].at(-1)
    if (page === undefined) return { error: 'noPage' }
    const id = randomUUID()
    const { promise, resolve, reject } = Promise.withResolvers<Answer>()
    const abort = (): void => {
      send(page, 'cancel', { id })
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
    this.#jobs.set(id, { page, file, settle: resolve })
    try {
      send(page, 'job', { id, ...language !== undefined && { language } })
      return await promise
    } finally {
      this.#jobs.delete(id)
      signal?.removeEventListener('abort', abort)
    }
  }

  /** The file of a job. */
  file(id: string): Uint8Array | undefined { return this.#jobs.get(id)?.file }

  /** @returns whether the page still had this job. */
  async answer(id: string, request: IncomingMessage): Promise<boolean> {
    const answer = await readAnswer(request)
    const job = this.#jobs.get(id)
    if (job === undefined || answer === undefined) return false
    job.settle(answer)
    return true
  }

  connect(page: ServerResponse): void {
    page.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    const alive = setInterval(() => { send(page, 'alive', {}) }, KEEP_ALIVE)
    alive.unref()
    this.#pages.set(page, alive)
    page.once('close', () => { this.#drop(page) })
    page.once('error', () => { this.#drop(page) })
    send(page, 'alive', {})
  }

  close(): void {
    for (const page of this.#pages.keys()) {
      this.#drop(page)
      page.end()
    }
  }

  #drop(page: ServerResponse): void {
    clearInterval(this.#pages.get(page))
    this.#pages.delete(page)
    for (const job of this.#jobs.values()) if (job.page === page) job.settle({ error: 'pageClosed' })
  }
}

function send(page: ServerResponse, event: string, data: object): void {
  // A page that is gone is dropped by its `close` event.
  if (!page.writableEnded && !page.destroyed) page.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

async function readAnswer(request: IncomingMessage): Promise<Answer | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_ANSWER) return undefined
    chunks.push(chunk)
  }
  try {
    const { text, error } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
    if (typeof text === 'string') return { text }
    return typeof error === 'string' ? { error: error.slice(0, 300) } : undefined
  } catch { return undefined }
}
