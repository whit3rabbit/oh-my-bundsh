/** Hands calls to the open browser page that runs the model, and takes back one number for each. */
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Built } from './input.ts'
import type { Score } from './policy.ts'

export const ROUTE = '/bundsh-auto'

/** The part of the engine's web server that is used here. Its package is not one of our dependencies. */
export interface WebServer {
  register(route: {
    kind: 'exact' | 'prefix'
    auth: 'required'
    path: string
    handler(req: IncomingMessage, res: ServerResponse, peer?: { principal: { kind: string } }): void | Promise<void>
  }): () => void
}

/** Slower than this is worse for the user than no answer. */
const ANSWER_WITHIN = 3_000
/** After this many calls in a row without any sign of life, the page starts its worker again. A GPU can hang without an error. */
const MAX_MISSED = 3
/** Finds pages that went away without closing their connection. */
const KEEP_ALIVE = 20_000
const MAX_BODY = 4_096
const SCRIPTS = ['worker.js', 'fit.js', 'extend.js']

interface Page { res: ServerResponse; alive: ReturnType<typeof setInterval>; state: 'loading' | 'ready' | 'failed'; missed: number; limit?: number; ms?: number; error?: string }

export class Broker {
  readonly #pages = new Map<string, Page>()
  readonly #jobs = new Map<string, { page: string; settle(answer: Score | undefined): void }>()
  #running = false

  /** @param model reads a model file and checks its hash. Undefined when there is no such file. */
  constructor(private readonly model: (name: string) => Promise<Uint8Array | undefined>, private readonly answerWithin = ANSWER_WITHIN) {}

  /** Tell the pages to load the model, or to let go of it. */
  run(on: boolean): void {
    // A page that failed gets a new worker, because /auto setup may just have repaired its files.
    if (on && this.#running) for (const page of this.#pages.values()) if (page.state === 'failed') this.#restart(page)
    if (this.#running === on) return
    this.#running = on
    for (const page of this.#pages.values()) this.#announce(page)
    if (!on) this.#drop()
  }

  status(): Omit<Page, 'res' | 'alive'> | undefined {
    const pages = [...this.#pages.values()]
    const found = pages.find(page => page.state === 'ready') ?? pages.find(page => page.state === 'loading') ?? pages[0]
    if (!found) return undefined
    const { res: _res, alive: _alive, ...rest } = found
    return rest
  }

  /** Undefined when no page can answer, or not in time. A late answer finds no job and is ignored. */
  async score({ input, shortened, cut }: Built, signal: AbortSignal): Promise<Score | undefined> {
    const ready = [...this.#pages].find(([, page]) => page.state === 'ready')
    if (!ready || signal.aborted) return undefined
    const [pageId, page] = ready
    const id = randomUUID()
    const { promise, resolve } = Promise.withResolvers<Score | undefined>()
    const timer = setTimeout(() => {
      resolve(undefined)
      if (++page.missed < MAX_MISSED || page.state !== 'ready') return
      this.#restart(page)
    }, this.answerWithin)
    const stop = (): void => { resolve(undefined) }
    signal.addEventListener('abort', stop, { once: true })
    this.#jobs.set(id, { page: pageId, settle: resolve })
    try {
      if (!this.#send(pageId, 'score', { id, input })) return undefined
      const answer = await promise
      return answer && { p: answer.p, complete: answer.complete && !shortened, cut: answer.cut || cut }
    } finally {
      this.#jobs.delete(id)
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
    }
  }

  /** Every request here needs the user's own sign-in. A guest of a shared session must not decide what may run. */
  async handle(req: IncomingMessage, res: ServerResponse, peer?: { principal: { kind: string } }): Promise<void> {
    if (peer?.principal.kind !== 'owner') return end(res, 403)
    const name = new URL(req.url ?? '', 'http://localhost').pathname.slice(ROUTE.length + 1)
    if (req.method === 'GET') {
      if (name === 'jobs') return this.#connect(res)
      if (SCRIPTS.includes(name)) return end(res, 200, await readFile(new URL(`../web/${name}`, import.meta.url)), 'text/javascript')
      const file = name.startsWith('model/') && this.#running ? await this.model(name.slice('model/'.length)) : undefined
      return file ? end(res, 200, file, contentType(name)) : end(res, 404)
    }
    if (req.method !== 'POST' || (name !== 'ready' && name !== 'score')) return end(res, 405)
    const body = await readJson(req)
    if (!body) return end(res, 400)
    return end(res, (name === 'ready' ? this.#ready(body) : this.#answer(body)) ? 204 : 409)
  }

  close(): void {
    this.#drop()
    for (const { res, alive } of this.#pages.values()) {
      clearInterval(alive)
      try { res.end() } catch { /* already closed */ }
    }
    this.#pages.clear()
  }

  #dropPage(id: string): void {
    const page = this.#pages.get(id)
    if (!page) return
    clearInterval(page.alive)
    this.#pages.delete(id)
    this.#drop(id)
    try { page.res.end() } catch { /* already closed */ }
  }

  #connect(res: ServerResponse): void {
    const id = randomUUID()
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    const alive = setInterval(() => {
      if (res.writableEnded || res.destroyed) return this.#dropPage(id)
      try { res.write(': alive\n\n') } catch { this.#dropPage(id) }
    }, KEEP_ALIVE)
    alive.unref?.()
    const page: Page = { res, alive, state: 'loading', missed: 0 }
    this.#pages.set(id, page)
    res.once('close', () => { this.#dropPage(id) })
    res.once('error', () => { this.#dropPage(id) })
    if (!this.#send(id, 'hello', { page: id })) return
    this.#announce(page, id)
  }

  #announce(page: Page, id = this.#pageId(page)): void {
    page.state = 'loading'
    delete page.error
    if (id !== undefined) this.#send(id, this.#running ? 'load' : 'unload', {})
  }

  /** The page replaces its worker. The new one connects again and is told to load the model. */
  #restart(page: Page, id = this.#pageId(page)): void {
    page.state = 'loading'
    delete page.error
    if (id !== undefined) this.#send(id, 'restart', {})
  }

  #pageId(target: Page): string | undefined {
    for (const [id, page] of this.#pages) if (page === target) return id
    return undefined
  }

  #send(id: string, event: string, data: object): boolean {
    const page = this.#pages.get(id)
    if (!page || page.res.writableEnded || page.res.destroyed) {
      this.#dropPage(id)
      return false
    }
    try {
      send(page.res, event, data)
      return true
    } catch {
      this.#dropPage(id)
      return false
    }
  }

  #drop(page?: string): void {
    for (const job of this.#jobs.values()) if (page === undefined || job.page === page) job.settle(undefined)
  }

  #ready({ page: id, limit, ms, error }: Record<string, unknown>): boolean {
    const page = this.#pages.get(String(id))
    if (!page || !this.#running) return false
    if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0 && typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
      delete page.error
      Object.assign(page, { state: 'ready', missed: 0, limit, ms })
    } else Object.assign(page, { state: 'failed', error: String(error).slice(0, 300) })
    return true
  }

  #answer({ page, id, p, complete, cut }: Record<string, unknown>): boolean {
    // Even a late answer shows that the page works.
    const from = this.#pages.get(String(page))
    if (from) from.missed = 0
    const job = this.#jobs.get(String(id))
    if (!job || job.page !== page) return false
    this.#jobs.delete(String(id))
    // Anything else than a clean answer, such as an error in the page, counts as none.
    const valid = typeof p === 'number' && p >= 0 && p <= 1 && typeof complete === 'boolean' && typeof cut === 'boolean'
    job.settle(valid ? { p, complete, cut } : undefined)
    return valid
  }
}

function send(res: ServerResponse, event: string, data: object): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function end(res: ServerResponse, status: number, body?: Uint8Array, type?: string): void {
  res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...type && { 'content-type': type } })
  res.end(body)
}

function contentType(name: string): string {
  if (name.endsWith('.mjs')) return 'text/javascript'
  if (name.endsWith('.json')) return 'application/json'
  return name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  let text = ''
  for await (const chunk of req as AsyncIterable<Buffer>) {
    text += chunk.toString('utf8')
    if (text.length > MAX_BODY) return undefined
  }
  try {
    const body: unknown = JSON.parse(text)
    return typeof body === 'object' && body !== null ? body as Record<string, unknown> : undefined
  } catch { return undefined }
}
