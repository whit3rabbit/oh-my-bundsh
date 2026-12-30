/**
 * @bundsh/ssl-proxy: a proxy on this computer that shows what other programs send over HTTPS, and lets the user hold,
 * change or drop it. Nothing listens until the user turns it on. The model gets no tool for it.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { CertificateAuthority } from './ca.ts'
import { Captures } from './capture.ts'
import { Held, type Edit } from './held.ts'
import { InspectionProxy, USER } from './proxy.ts'
import { hostPattern, isPort, Settings, type Saved } from './settings.ts'
import {
  CERT_ROUTE, CHANGE_ROUTE, DECIDE_ROUTE, DETAIL_ROUTE, HELD_ROUTE, STREAM_ROUTE,
  type Change, type ProxyEvent, type State, type StreamMessage,
} from './shared.ts'
import { Store } from './store.ts'

export const name = 'bundsh-ssl-proxy'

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

const headers = { 'cache-control': 'no-store' }
const reply = (status: number, body: object): Response => Response.json(body, { status, headers })
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Returns what is wrong with it, or nothing. */
function wrongWith(change: Change): string | undefined {
  const { on, saved, autoStart, intercept, port, addUntouched, addInterceptHosts, removeUntouched, removeInterceptHost, authority, forgetRetired } = change
  for (const [key, value] of Object.entries({ on, saved, autoStart, intercept, forgetRetired })) {
    if (value !== undefined && typeof value !== 'boolean') return `Expected ${key} to be true or false.`
  }
  if (port !== undefined && !isPort(port)) return 'The port must be 0 (any) or between 1024 and 65535.'
  for (const list of [addUntouched, addInterceptHosts]) {
    if (list === undefined) continue
    if (!Array.isArray(list)) return 'Expected a list of hosts.'
    const wrong = list.find(host => typeof host !== 'string' || hostPattern(host) === undefined)
    if (wrong !== undefined) return `"${String(wrong).slice(0, 100)}" is not a host name. Use names such as api.example.com or *.example.com.`
  }
  for (const host of [removeUntouched, removeInterceptHost]) if (host !== undefined && typeof host !== 'string') return 'Expected a host.'
  if (authority !== undefined && !['create', 'renew', 'delete'].includes(authority)) return 'Expected create, renew or delete.'
  return undefined
}

export function apply(ctx: Context): void {
  const home = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'ssl-proxy')
  const settings = new Settings(home)
  const store = new Store()
  const captures = new Captures()
  const pages = new Set<() => void>()
  const tell = (): void => { for (const send of pages) send() }
  const held = new Held(tell)
  held.hosts = settings.now.interceptHosts
  const ca = new CertificateAuthority(home, (retired) => { settings.set({ retired: [...settings.now.retired.filter(other => other !== retired), retired] }) })
  const proxy = new InspectionProxy({ ca, store, captures, held, password: () => settings.password(), untouched: () => settings.now.untouched })
  let problem: string | undefined

  const state = (): State => {
    const { port } = proxy
    const info = ca.info()
    const { saved, autoStart, port: wantedPort, untouched, interceptHosts, retired } = settings.now
    return {
      saved, autoStart, wantedPort, untouched, interceptHosts, retired, intercept: held.enabled, held: held.list(),
      ...problem !== undefined && { error: problem }, ...info && { ca: info },
      ...port !== undefined && info && { port, login: { user: USER, password: settings.password() }, env: envOf(port, info) },
    }
  }

  const envOf = (port: number, { certPath, bundlePath }: { certPath: string; bundlePath: string }): Record<string, string> => {
    const address = `http://${USER}:${settings.password()}@127.0.0.1:${port}`
    const local = 'localhost,127.0.0.1,::1'
    return {
      // curl reads only the small one for http://, on purpose, and others read only the capital one.
      HTTP_PROXY: address, http_proxy: address, HTTPS_PROXY: address, https_proxy: address, NO_PROXY: local, no_proxy: local,
      // Node reads the others only with this.
      NODE_USE_ENV_PROXY: '1', NODE_EXTRA_CA_CERTS: certPath, DENO_CERT: certPath,
      SSL_CERT_FILE: bundlePath, REQUESTS_CA_BUNDLE: bundlePath, CURL_CA_BUNDLE: bundlePath, GIT_SSL_CAINFO: bundlePath,
    }
  }

  const turnOn = async (): Promise<void> => {
    ca.ensure(settings.now.saved)
    await proxy.start(settings.now.port)
  }

  async function change(wanted: Change): Promise<void> {
    const { on, saved, autoStart, port, addUntouched, removeUntouched, intercept, addInterceptHosts, removeInterceptHost, authority, forgetRetired } = wanted
    const { now } = settings
    const next: Partial<Saved> = {
      ...saved !== undefined && { saved }, ...autoStart !== undefined && { autoStart }, ...port !== undefined && { port },
      ...forgetRetired && { retired: [] },
      ...addUntouched && { untouched: [...now.untouched, ...addUntouched] },
      ...removeUntouched !== undefined && { untouched: now.untouched.filter(host => host !== removeUntouched) },
      ...addInterceptHosts && { interceptHosts: [...now.interceptHosts, ...addInterceptHosts] },
      ...removeInterceptHost !== undefined && { interceptHosts: now.interceptHosts.filter(host => host !== removeInterceptHost) },
    }
    if (Object.keys(next).length > 0) settings.set(next)
    held.hosts = settings.now.interceptHosts
    if (intercept !== undefined && intercept !== held.enabled) {
      held.enabled = intercept
      if (!intercept) held.forwardAll()
    }
    if (authority === 'delete') {
      await proxy.stop()
      ca.remove()
    } else if (authority === 'renew') {
      ca.renew(settings.now.saved)
      settings.renewPassword()
    } else if (authority === 'create' || (saved !== undefined && ca.info())) {
      ca.ensure(settings.now.saved)
    }
    if (on === false) await proxy.stop()
    // With another port, it moves there. The same one again changes nothing.
    else if (on === true || (port !== undefined && proxy.port !== undefined)) await turnOn()
  }

  /** One after the other, because some take a while and each builds on the last. */
  let work: Promise<unknown> = Promise.resolve()
  const next = <T>(run: () => Promise<T>): Promise<T> => {
    const result = work.then(run)
    work = result.catch(() => {})
    return result
  }
  const attempt = (run: () => Promise<void>): Promise<void> => next(async () => {
    try {
      await run()
      problem = undefined
    } catch (error) {
      problem = messageOf(error)
    }
    tell()
  })

  ctx.effect(() => {
    void attempt(async () => {
      if (settings.now.saved) ca.load()
      if (settings.now.autoStart) await turnOn()
    })
    return () => next(async () => {
      await proxy.stop()
      ca.dispose()
    })
  }, 'bundsh-ssl-proxy: proxy')

  const closers = new Set<() => void>()
  /** Everything so far, then each change. */
  function stream(request: Request): Response {
    const text = new TextEncoder()
    let close = (): void => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const waiting = new Map<number, ProxyEvent>()
        let timer: ReturnType<typeof setTimeout> | undefined
        // The page can be gone before anyone says so.
        const put = (line: string): void => { try { controller.enqueue(text.encode(line)) } catch { close() } }
        const send = (message: StreamMessage): void => { put(`data: ${JSON.stringify(message)}\n\n`) }
        const soon = (): void => {
          timer ??= setTimeout(() => {
            timer = undefined
            const events = [...waiting.values()]
            waiting.clear()
            send({ events, state: state() })
          }, SEND_MS)
        }
        send({ reset: true, events: store.all(), state: state() })
        const stop = store.onChange((event) => {
          waiting.set(event.id, event)
          soon()
        })
        const ping = setInterval(() => { put(':\n\n') }, PING_MS)
        pages.add(soon)
        closers.add(close = () => {
          if (!closers.delete(close)) return
          pages.delete(soon)
          stop()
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
  ctx.effect(() => () => { for (const close of [...closers]) close() }, 'bundsh-ssl-proxy: pages')

  function decide(body: unknown): Response {
    const { id, action, method, path, headers: edited, body: content } = (body ?? {}) as Record<string, unknown>
    if (action === 'forward_all' || action === 'drop_all') {
      if (action === 'forward_all') held.forwardAll()
      else held.dropAll()
      return reply(200, {})
    }
    if (typeof id !== 'number' || (action !== 'forward' && action !== 'drop')) return reply(400, { error: 'Expected a request, and forward or drop.' })
    if (action === 'drop') return held.drop(id) ? reply(200, {}) : reply(404, { error: 'This request does not wait any more.' })
    for (const value of [method, path, content]) if (value !== undefined && typeof value !== 'string') return reply(400, { error: 'Expected text.' })
    if (edited !== undefined && !(Array.isArray(edited) && edited.every(row => Array.isArray(row) && row.length === 2 && row.every(part => typeof part === 'string')))) {
      return reply(400, { error: 'Expected headers as pairs of a name and a value.' })
    }
    const edit = { method, path, headers: edited, body: content } as Edit
    const wrong = held.forward(id, edit)
    return wrong === undefined ? reply(200, {}) : reply(held.get(id) ? 400 : 404, { error: wrong })
  }

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const get = (path: string, run: (request: Request) => Response): void => {
      scope.effect(() => connection.fetch.register({ path, methods: ['GET'], requestBody: 'buffered', fetch: async request => run(request) }), `bundsh-ssl-proxy: ${path}`)
    }
    const post = (path: string, run: (body: unknown) => Response | Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({
        path, methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => {
          // Another site can only send this type after a preflight, which the engine does not answer.
          if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
          return run(await request.json().catch(() => undefined))
        },
      }), `bundsh-ssl-proxy: ${path}`)
    }
    get(STREAM_ROUTE, stream)
    get(DETAIL_ROUTE, (request) => {
      const { searchParams } = new URL(request.url)
      const detail = captures.detail(Number(searchParams.get('id')), Number(searchParams.get('at')))
      return detail ? reply(200, detail) : reply(404, { error: 'What was inside is not kept any more.' })
    })
    get(HELD_ROUTE, (request) => {
      const found = held.get(Number(new URL(request.url).searchParams.get('id')))
      return found ? reply(200, found) : reply(404, { error: 'This request does not wait any more.' })
    })
    get(CERT_ROUTE, () => {
      const pem = ca.certPem()
      if (pem === undefined) return reply(404, { error: 'There is no certificate yet.' })
      return new Response(pem, { headers: { ...headers, 'content-type': 'application/x-pem-file', 'content-disposition': 'attachment; filename="bundsh-local-ca.pem"' } })
    })
    post(CHANGE_ROUTE, async (body) => {
      const wanted = (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Change
      const wrong = wrongWith(wanted)
      if (wrong !== undefined) return reply(400, { error: wrong })
      await attempt(() => change(wanted))
      return reply(problem === undefined ? 200 : 500, state())
    })
    post(DECIDE_ROUTE, decide)
  })
}
