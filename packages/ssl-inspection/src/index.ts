/**
 * @bundsh/ssl-inspection: a proxy on this computer that shows the user what other programs send over HTTPS, and lets them
 * stop and change it. It ships switched off, and does nothing until the user turns the proxy on. The model gets no tool.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { CertificateAuthority } from './ca.ts'
import { Intercept } from './intercept.ts'
import { Log } from './log.ts'
import { codeOf, InspectionProxy, USER } from './proxy.ts'
import { isPort, Settings } from './settings.ts'
import {
  CA_ROUTE, CERTIFICATE_ROUTE, CLEAR_ROUTE, DECIDE_ROUTE, DETAIL_ROUTE, PAUSED_ROUTE, REPEAT_ROUTE, SEND_ROUTE, SETTINGS_ROUTE, STATE_ROUTE,
  type Brief, type Edit, type SettingsChange, type State,
} from './shared.ts'
import { shellOf } from './view.ts'

export const name = 'bundsh-ssl-inspection'

interface ApiRouteHost {
  fetch: {
    register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void
  }
}

const headers = { 'cache-control': 'no-store' }
const NOT_WAITING = 'This does not wait any more.'
const NOT_KEPT = 'This request cannot be sent again. Either it is not kept any more, or it was too long or not complete.'
const reply = (status: number, body: object): Response => Response.json(body, { status, headers })

/** What the page may send. The first thing that is wrong, in words. */
function wrongIn(change: Record<string, unknown>): string | undefined {
  const { mode, port, ...rest } = change
  if (mode !== undefined && mode !== 'memory' && mode !== 'saved') return 'mode must be memory or saved.'
  if (port !== undefined && !isPort(port)) return 'The port must be 0, or between 1024 and 65535.'
  for (const [key, value] of Object.entries(rest)) {
    if (['running', 'autoStart', 'intercepting', 'interceptingAnswers'].includes(key)) {
      if (typeof value !== 'boolean') return `${key} must be true or false.`
    } else if (['passthrough', 'interceptHosts'].includes(key)) {
      if (!Array.isArray(value) || !value.every(host => typeof host === 'string')) return `${key} must be a list of hosts.`
    } else return `${key} is unknown.`
  }
  return undefined
}

function isEdit(edit: unknown): edit is Edit {
  if (typeof edit !== 'object' || edit === null) return false
  const { method, path, status, headers: rows, body } = edit as Record<string, unknown>
  return (status === undefined || typeof status === 'number') && [method, path, body].every(value => value === undefined || typeof value === 'string') && (rows === undefined || (Array.isArray(rows) && rows.every((row: unknown) => {
    const { name: key, value, from } = (row ?? {}) as Record<string, unknown>
    return typeof key === 'string' && typeof value === 'string' && (from === undefined || Number.isInteger(from))
  })))
}

export function apply(ctx: Context): void {
  const home = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'ssl-inspection')
  const settings = new Settings(home)
  const log = new Log()
  const ca = new CertificateAuthority(home)
  let disposed = false
  let error: string | undefined
  const intercept = new Intercept(() => settings.saved.interceptHosts, () => { log.touch() })
  const proxy = new InspectionProxy({ ca, log, intercept, passthrough: () => settings.saved.passthrough, password: () => settings.password })

  const brief = (): Brief => ({ running: proxy.port !== undefined, waiting: intercept.count })
  /** `since` is the revision that the page has. */
  const state = (since?: number): State => {
    const info = ca.info()
    const env = proxy.env()
    const browserFlags = proxy.browserFlags()
    const { autoStart, port, mode, passthrough, interceptHosts } = settings.saved
    return {
      ...brief(), revision: log.revision, ...proxy.port !== undefined && { port: proxy.port }, platform: process.platform, shell: shellOf(process.platform, process.env.SHELL), wantedPort: port, autoStart, mode, passthrough,
      intercepting: intercept.on, interceptingAnswers: intercept.answers, interceptHosts, ...info && { ca: info }, ...env && { env }, ...browserFlags && { browserFlags, login: { user: USER, password: settings.password } }, ...error !== undefined && { error },
      ...log.since(since), queue: intercept.list(),
    }
  }

  async function start(): Promise<void> {
    // A request of the page can still be on its way then, and nobody would stop the proxy again.
    if (disposed) throw new Error('SSL inspection was turned off.')
    ca.open(settings.saved.mode)
    // Keeps the password beside a saved key that has none yet.
    settings.set({})
    const { port, lastPort } = settings.saved
    await proxy.start(port, lastPort)
    // The first one stays: a second bundsh at the same time has to take another.
    if (port === 0 && lastPort === undefined) settings.set({ lastPort: proxy.port! })
  }
  const stop = async (): Promise<void> => {
    // Not forwarded: the user may stop the proxy just to keep a request from going out.
    intercept.dropAll()
    await proxy.stop()
  }

  /** One change after the other, because two pages can be open. */
  let work: Promise<unknown> = Promise.resolve()
  function inTurn<T>(run: () => Promise<T>): Promise<T> {
    const result = work.then(run).finally(() => { log.touch() })
    work = result.catch(() => {})
    return result
  }
  /** What goes wrong stays on the page until the next change. */
  const attempt = (run: () => Promise<void>): Promise<Response> => inTurn(async () => {
    error = undefined
    try {
      await run()
      return reply(200, state())
    } catch (reason) {
      const code = codeOf(reason)
      error = code === 'EADDRINUSE' ? 'Another program uses this port.' : reason instanceof Error ? reason.message : code
      return reply(500, { error })
    }
  })

  async function change({ running, intercepting, interceptingAnswers, ...saved }: SettingsChange): Promise<void> {
    const before = settings.saved
    settings.set(saved)
    if (settings.saved.mode !== before.mode) {
      // The user does not want a key in a file any more, so none stays there.
      if (before.mode === 'saved') ca.remove()
      else ca.close()
    }
    if (intercepting !== undefined) {
      intercept.on = intercepting
      if (!intercepting) intercept.forwardAll('request')
    }
    if (interceptingAnswers !== undefined) {
      intercept.answers = interceptingAnswers
      if (!interceptingAnswers) intercept.forwardAll('answer')
    }
    if (running === false) await stop()
    else if (running === true || (proxy.port !== undefined && (settings.saved.mode !== before.mode || settings.saved.port !== before.port))) {
      try { await start() } catch (reason) {
        // Then it still runs on the old one.
        if (proxy.port !== undefined && settings.saved.port !== before.port) settings.set({ port: before.port })
        throw reason
      }
    }
  }

  ctx.effect(() => {
    if (settings.saved.mode === 'saved') {
      try { ca.load() } catch { /* Starting the proxy tells what is wrong. */ }
    }
    if (settings.saved.autoStart) void attempt(start)
    return async () => {
      disposed = true
      await inTurn(stop)
      ca.close()
    }
  }, 'bundsh-ssl-inspection: proxy')

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const route = (method: 'GET' | 'POST', path: string, run: (request: Request) => Response | Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({ path, methods: [method], requestBody: 'buffered', fetch: async request => run(request) }), `bundsh-ssl-inspection: ${path}`)
    }
    const post = (path: string, run: (body: Record<string, unknown>) => Response | Promise<Response>): void => {
      route('POST', path, async (request) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        const body = await request.json().catch(() => undefined) as unknown
        if (typeof body !== 'object' || body === null || Array.isArray(body)) return reply(400, { error: 'Expected an object.' })
        return run(body as Record<string, unknown>)
      })
    }

    route('GET', STATE_ROUTE, (request) => {
      const { searchParams } = new URL(request.url)
      if (searchParams.has('brief')) return reply(200, brief())
      // A missing number is 0, which is older than every revision.
      const since = Number(searchParams.get('since'))
      // The page asks each second, and mostly nothing happened.
      return since === log.revision ? new Response(null, { status: 204, headers }) : reply(200, state(since))
    })
    route('GET', PAUSED_ROUTE, (request) => {
      const { searchParams } = new URL(request.url)
      const paused = intercept.shown(Number(searchParams.get('id')), searchParams.get('kind') === 'answer' ? 'answer' : 'request')
      return paused ? reply(200, paused) : reply(404, { error: NOT_WAITING })
    })
    route('GET', DETAIL_ROUTE, (request) => {
      const { searchParams } = new URL(request.url)
      const detail = log.captures.detail(Number(searchParams.get('id')), Number(searchParams.get('at')))
      return detail ? reply(200, detail) : reply(404, { error: 'What was inside is not kept any more.' })
    })
    route('GET', REPEAT_ROUTE, (request) => {
      const { searchParams } = new URL(request.url)
      const form = proxy.form(Number(searchParams.get('id')), Number(searchParams.get('at')))
      return form ? reply(200, form) : reply(404, { error: NOT_KEPT })
    })
    route('GET', CERTIFICATE_ROUTE, () => {
      const pem = ca.certificate()
      if (!pem) return reply(404, { error: 'There is no certificate yet.' })
      return new Response(pem, { headers: { ...headers, 'content-type': 'application/x-pem-file', 'content-disposition': 'attachment; filename="bundsh-ssl-inspection.pem"' } })
    })
    post(SETTINGS_ROUTE, (body) => {
      const wrong = wrongIn(body)
      return wrong === undefined ? attempt(() => change(body as SettingsChange)) : reply(400, { error: wrong })
    })
    post(CA_ROUTE, ({ action }) => {
      if (action === 'replace') return ca.info() ? attempt(async () => {
        ca.rotate()
        settings.set({}, true)
      }) : reply(404, { error: 'There is no certificate yet.' })
      if (action !== 'delete') return reply(400, { error: 'action must be replace or delete.' })
      return attempt(async () => {
        await stop()
        ca.remove()
        settings.set({}, true)
      })
    })
    // Without a kind it is a request, so that no answer goes that the user did not see.
    post(DECIDE_ROUTE, ({ action, id, kind = 'request', edit = {} }) => {
      if (action === 'forward-all') intercept.forwardAll()
      else if (action === 'drop-all') intercept.dropAll()
      else if ((action !== 'forward' && action !== 'drop') || (kind !== 'request' && kind !== 'answer') || !Number.isInteger(id) || !isEdit(edit)) return reply(400, { error: 'Expected an action and the number of a request.' })
      else {
        let found: boolean
        try { found = action === 'drop' ? intercept.drop(id as number, kind) : intercept.forward(id as number, edit, kind) } catch (reason) {
          // It still waits, so the user can correct it.
          return reply(400, { error: (reason as Error).message })
        }
        if (!found) return reply(404, { error: NOT_WAITING })
      }
      return reply(200, state())
    })
    post(SEND_ROUTE, ({ id, at, edit = {} }) => {
      if (!Number.isInteger(id) || !Number.isInteger(at) || !isEdit(edit)) return reply(400, { error: 'Expected the number and time of a request.' })
      let opened: number | undefined
      try { opened = proxy.repeat(id as number, at as number, edit) } catch (reason) { return reply(400, { error: (reason as Error).message }) }
      return opened === undefined ? reply(404, { error: NOT_KEPT }) : reply(200, { ...state(), opened })
    })
    post(CLEAR_ROUTE, () => {
      log.clear()
      return reply(200, state())
    })
  })
}
