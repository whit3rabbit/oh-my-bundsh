/**
 * @bundsh/network: an audit of what bundsh itself sends and receives, for all sessions or one. It only watches. It makes
 * no request, blocks none, and gives the model no tool.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import { Audit } from './audit.ts'
import { Captures } from './capture.ts'
import { observe, type Owner } from './observe.ts'
import { Poll } from './poll.ts'
import { sessionEvents } from './service.ts'
import { Settings } from './settings.ts'
import { AUDIT_ROUTE, CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type Detail, type NetworkEvent, type Status, type StreamMessage } from './shared.ts'
import { reader } from './sockets.ts'
import { belongsTo, Store } from './store.ts'

export const name = 'bundsh-network'
export const inject = ['agents', 'sessions']

interface ApiRouteHost {
  fetch: {
    register(route: {
      path: string
      methods: readonly string[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }): () => void
  }
}

/** The page draws at most this often. */
const SEND_MS = 200
/** Shows the engine that a page is gone whose computer went to sleep. */
const PING_MS = 20_000
const MAX_SHOWN = 500
const MAX_PARENTS = 16

const headers = { 'cache-control': 'no-store' }
const reply = (status: number, body: object): Response => Response.json(body, { status, headers })

export function apply(ctx: Context): void {
  const home = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'network')
  const codeOfWrite = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? String(error)
  const settings = new Settings(home, (error) => { changed({ auditError: codeOfWrite(error) }) })
  const store = new Store(undefined, settings.first)
  const captures = new Captures()
  const sockets = reader()
  const status: Status = { audit: settings.audit, content: settings.content, sockets: sockets !== undefined }
  const pages = new Set<() => void>()
  const changed = (change: Partial<Status>): void => {
    const before = JSON.stringify(status)
    Object.assign(status, change)
    if (JSON.stringify(status) !== before) for (const send of pages) send()
  }
  const audit = new Audit(join(home, 'audit'), (auditError) => { changed({ auditError }) })
  // Apart from the log, so that long content does not push out old connections.
  const contents = new Audit<NetworkEvent & { detail: Detail }>(join(home, 'content'), (auditError) => { changed({ auditError }) })
  const poll = sockets && new Poll(sockets, store, (socketsError) => { changed({ socketsError }) })

  /** Whose work runs right now. The engine carries this through every asynchronous step of a turn. */
  function owner(): Owner {
    let session: string | undefined
    try {
      session = ctx.agents.currentInitiator()?.session.header.id
    } catch { /* The engine is stopping. */ }
    if (session === undefined) return {}
    const parents: string[] = []
    for (let id = session; parents.length < MAX_PARENTS;) {
      const header = ctx.sessions.get(id as SessionId)?.header
      if (header?.origin !== 'subagent' || header.parentSession === undefined) break
      parents.push(id = header.parentSession)
    }
    return { session, ...parents.length > 0 && { parents } }
  }

  let warned = false
  ctx.effect(() => observe(store, captures, owner, (ends) => { poll?.known(ends) }, (error) => {
    // The same mistake would come back with each request.
    if (!warned) ctx.logger.warn(`network: ${String(error)}`)
    warned = true
  }), 'bundsh-network: events')

  const inside = async (id: number, at: number): Promise<Detail | undefined> => {
    const live = await captures.detailAsync(id, at)
    if (live !== undefined) return live
    await contents.flush()
    return (await contents.find(id, at))?.detail
  }
  const forSessions = sessionEvents(store, audit, inside)
  ctx.effect(() => forSessions.stop, 'bundsh-network: sessions')
  ctx.provide('bundshNetwork' as never, forSessions as never)

  /** Moves with each clear, so that a request from before it, whose body is still being unpacked, does not come back. */
  let cleared = 0
  let stopPolling: (() => void) | undefined
  const follow = (): void => {
    if (status.audit) stopPolling ??= poll?.want()
    else {
      stopPolling?.()
      stopPolling = undefined
    }
  }
  ctx.effect(() => {
    const pending = new Set<Promise<void>>()
    const record = (event: NetworkEvent): void => {
      if (!status.audit) return
      audit.add(event)
      if (!status.content) return
      const before = cleared
      const job = captures.detailAsync(event.id, event.at).then((detail) => {
        if (detail && before === cleared && status.audit && status.content) contents.add({ ...event, detail })
      }).catch(() => {}).finally(() => { pending.delete(job) })
      pending.add(job)
    }
    const stop = store.onSettled(record)
    follow()
    return async () => {
      stopPolling?.()
      for (const event of store.all()) if (event.state === 'open') record(event)
      stop()
      settings.flush()
      await Promise.allSettled([...pending])
      await Promise.all([audit.flush(), contents.flush()])
    }
  }, 'bundsh-network: audit')

  function change(wanted: { audit?: boolean; content?: boolean }): void {
    settings.set(wanted)
    // Turning it off settles what polling had open, which still belongs into the log.
    if (!settings.audit) {
      stopPolling?.()
      stopPolling = undefined
    }
    changed({ audit: settings.audit, content: settings.content, auditError: undefined })
    follow()
  }

  /** Everything so far, then each change. The system's list is read only while one of these is open, or the log is on. */
  function stream(request: Request): Response {
    const session = new URL(request.url).searchParams.get('session')
    const mine = (event: NetworkEvent): boolean => !session || belongsTo(event, session)
    const text = new TextEncoder()
    let close = (): void => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const waiting = new Map<number, NetworkEvent>()
        let timer: ReturnType<typeof setTimeout> | undefined
        // The page can be gone before the engine says so.
        const write = (data: string): void => { try { controller.enqueue(text.encode(data)) } catch { close() } }
        const send = (message: StreamMessage): void => { write(`data: ${JSON.stringify(message)}\n\n`) }
        const soon = (): void => {
          timer ??= setTimeout(() => {
            timer = undefined
            const events = [...waiting.values()]
            waiting.clear()
            send({ events, status })
          }, SEND_MS)
        }
        send({ reset: true, events: store.all().filter(mine), status })
        const stop = store.onChange((event) => {
          if (!mine(event)) return
          waiting.set(event.id, event)
          soon()
        })
        const ping = setInterval(() => { write(':\n\n') }, PING_MS)
        const release = poll?.want()
        pages.add(soon)
        closers.add(close = () => {
          if (!closers.delete(close)) return
          pages.delete(soon)
          stop()
          release?.()
          clearTimeout(timer)
          clearInterval(ping)
          try { controller.close() } catch { /* The page closed it. */ }
        })
        request.signal.addEventListener('abort', close, { once: true })
        if (request.signal.aborted) close()
      },
      cancel() { close() },
    })
    return new Response(body, { headers: { ...headers, 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' } })
  }
  const closers = new Set<() => void>()
  ctx.effect(() => () => { for (const close of [...closers]) close() }, 'bundsh-network: pages')

  async function readLog(request: Request): Promise<Response> {
    const { searchParams } = new URL(request.url)
    const [session, wanted] = [searchParams.get('session') ?? undefined, searchParams.get('text') ?? undefined]
    const local = searchParams.get('local') !== '0'
    await audit.flush()
    if (!searchParams.has('export')) return reply(200, { entries: await audit.read({ session, text: wanted, local, limit: MAX_SHOWN }) })
    const entries = await audit.read({ session, text: wanted, local })
    return new Response(entries.map(entry => `${JSON.stringify(entry)}\n`).join(''), {
      headers: { ...headers, 'content-type': 'application/x-ndjson', 'content-disposition': `attachment; filename="bundsh-network-${new Date().toISOString().slice(0, 10)}.jsonl"` },
    })
  }

  async function readDetail(request: Request): Promise<Response> {
    const { searchParams } = new URL(request.url)
    const detail = await inside(Number(searchParams.get('id')), Number(searchParams.get('at')))
    return detail ? reply(200, detail) : reply(404, { error: 'What was inside is not kept any more.' })
  }

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const get = (path: string, run: (request: Request) => Response | Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({ path, methods: ['GET'], requestBody: 'buffered', fetch: async request => run(request) }), `bundsh-network: ${path}`)
    }
    const post = (path: string, run: (body: unknown) => Response | Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({
        path, methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => {
          // Another site can only send this type after a preflight, which the engine does not answer.
          if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
          const body = await request.json().catch(() => undefined) as unknown
          try {
            return await run(body)
          } catch (error) {
            return reply(500, { error: error instanceof Error ? error.message : String(error) })
          }
        },
      }), `bundsh-network: ${path}`)
    }
    get(STREAM_ROUTE, stream)
    get(AUDIT_ROUTE, readLog)
    get(DETAIL_ROUTE, readDetail)
    post(SETTINGS_ROUTE, (body) => {
      const { audit: log, content } = (body ?? {}) as { audit?: unknown; content?: unknown }
      const wrong = (value: unknown): boolean => value !== undefined && typeof value !== 'boolean'
      if (wrong(log) || wrong(content) || (log === undefined && content === undefined)) return reply(400, { error: 'Expected audit or content to be true or false.' })
      if (content === true && !(log ?? settings.audit)) return reply(400, { error: 'Turn the log on first.' })
      change({ ...log !== undefined && { audit: log as boolean }, ...content !== undefined && { content: content as boolean } })
      return reply(200, status)
    })
    post(CLEAR_ROUTE, async () => {
      cleared++
      await Promise.all([audit.clear(), contents.clear()])
      settings.forget()
      forSessions.forget()
      return reply(200, {})
    })
  })
}
