/**
 * @bundsh/network: which hosts the engine and the programs of its agents connect to, for all sessions or one. It only
 * watches. It makes no request, blocks none, and gives the model no tool.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import { Audit } from './audit.ts'
import { observe, type Owner } from './observe.ts'
import { Poll } from './poll.ts'
import { Processes } from './processes.ts'
import { AUDIT_ROUTE, CLEAR_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type NetworkEvent, type Status, type StreamMessage } from './shared.ts'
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
  const settings = join(home, 'state.json')
  const store = new Store()
  const processes = new Processes(process.pid)
  const sockets = reader()
  const status: Status = { audit: readAudit(settings), programs: sockets !== undefined }
  const pages = new Set<() => void>()
  const changed = (change: Partial<Status>): void => {
    const before = JSON.stringify(status)
    Object.assign(status, change)
    if (JSON.stringify(status) !== before) for (const send of pages) send()
  }
  const audit = new Audit(join(home, 'audit'), (auditError) => { changed({ auditError }) })
  const poll = sockets && new Poll(sockets, processes, store, process.pid, (programsError) => { changed({ programsError }) })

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
  ctx.effect(() => observe(store, owner, (pid, who, child) => {
    processes.started(pid, who)
    child.once('exit', () => { processes.ended(pid) })
  }, (error) => {
    // The same mistake would come back with each request.
    if (!warned) ctx.logger.warn(`network: ${String(error)}`)
    warned = true
  }), 'bundsh-network: events')

  let stopPolling: (() => void) | undefined
  const follow = (): void => {
    if (status.audit) stopPolling ??= poll?.want()
    else {
      stopPolling?.()
      stopPolling = undefined
    }
  }
  ctx.effect(() => {
    const stop = store.onSettled((event) => { if (status.audit) audit.add(event) })
    follow()
    return async () => {
      stopPolling?.()
      if (status.audit) for (const event of store.all()) if (event.state === 'open') audit.add(event)
      stop()
      await audit.flush()
    }
  }, 'bundsh-network: audit')

  function setAudit(on: boolean): void {
    mkdirSync(home, { recursive: true, mode: 0o700 })
    writeFileSync(`${settings}.tmp`, `${JSON.stringify({ audit: on })}\n`, { mode: 0o600 })
    renameSync(`${settings}.tmp`, settings)
    // Turning it off settles what polling had open, which still belongs into the log.
    if (!on) {
      stopPolling?.()
      stopPolling = undefined
    }
    changed({ audit: on, auditError: undefined })
    follow()
  }

  /** Everything so far, then each change. Programs are looked at only while one of these is open, or auditing is on. */
  function stream(request: Request): Response {
    const session = new URL(request.url).searchParams.get('session')
    const mine = (event: NetworkEvent): boolean => !session || belongsTo(event, session)
    const text = new TextEncoder()
    let close = (): void => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const waiting = new Map<number, NetworkEvent>()
        let timer: ReturnType<typeof setTimeout> | undefined
        const send = (message: StreamMessage): void => { controller.enqueue(text.encode(`data: ${JSON.stringify(message)}\n\n`)) }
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
        const ping = setInterval(() => { controller.enqueue(text.encode(':\n\n')) }, PING_MS)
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
    await audit.flush()
    if (!searchParams.has('export')) return reply(200, { entries: await audit.read({ session, text: wanted, limit: MAX_SHOWN }) })
    const entries = await audit.read({ session, text: wanted })
    return new Response(entries.map(entry => `${JSON.stringify(entry)}\n`).join(''), {
      headers: { ...headers, 'content-type': 'application/x-ndjson', 'content-disposition': `attachment; filename="bundsh-network-${new Date().toISOString().slice(0, 10)}.jsonl"` },
    })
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
    post(SETTINGS_ROUTE, (body) => {
      const on = (body as { audit?: unknown } | undefined)?.audit
      if (typeof on !== 'boolean') return reply(400, { error: 'Expected audit to be true or false.' })
      setAudit(on)
      return reply(200, status)
    })
    post(CLEAR_ROUTE, async () => {
      await audit.clear()
      return reply(200, {})
    })
  })
}

function readAudit(path: string): boolean {
  try {
    return (JSON.parse(readFileSync(path, 'utf8')) as { audit?: unknown } | null)?.audit === true
  } catch {
    // Off is the default, and also what a damaged file means.
    return false
  }
}
