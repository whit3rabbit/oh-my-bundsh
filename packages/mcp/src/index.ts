/**
 * The page **MCP** in the sidebar on the left. For the user only: the model gets no tool for it, because a local server
 * runs with the user's permissions and outside the sandbox. Nothing connects until the user adds a server.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ServerDraft } from './engine/types.ts'
import { Servers, ServersError } from './servers.ts'
import { FOUND_ROUTE, MARKER_HEADER, PROGRAM_ROUTE, RECONNECT_ROUTE, REMOVE_ROUTE, SAVE_ROUTE, STATE_ROUTE, SWITCH_ROUTE, TEST_ROUTE, type Origin } from './shared.ts'

export const name = 'bundsh-mcp'

export const inject = ['subprocess']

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

type Body = Readonly<Record<string, unknown>>

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

function text(body: Body, key: string): string {
  const value = body[key]
  if (typeof value !== 'string') throw new ServersError(`Expected "${key}" to be text.`)
  return value
}

/** Reads only the known fields, so that nothing else gets into the profile. */
function draftOf(value: unknown): ServerDraft {
  if (typeof value !== 'object' || value === null) throw new ServersError('Expected a server.')
  const body = value as Body
  const optional = (from: Body, key: string): string | undefined => from[key] === undefined ? undefined : text(from, key)
  const list = (key: string): unknown[] => {
    const items = body[key]
    if (!Array.isArray(items)) throw new ServersError(`Expected "${key}" to be a list.`)
    return items
  }
  const rows = (key: string): ServerDraft['env'] => list(key).map((item) => {
    const row = (item ?? {}) as Body
    return { key: text(row, 'key'), value: text(row, 'value'), secret: row.secret === true, ref: optional(row, 'ref') }
  })
  const { transport, auth } = body
  if (transport !== 'stdio' && transport !== 'streamable-http') throw new ServersError('Expected a local or a remote server.')
  if (auth !== 'none' && auth !== 'token' && auth !== 'oauth') throw new ServersError('Expected a kind of sign-in.')
  return {
    name: text(body, 'name'), transport, auth, url: text(body, 'url'), headers: rows('headers'),
    command: text(body, 'command'), args: list('args').map(String), env: rows('env'), cwd: text(body, 'cwd'),
    token: text(body, 'token'), tokenRef: optional(body, 'tokenRef'), clientId: text(body, 'clientId'), scope: text(body, 'scope'),
  }
}

function originOf(value: unknown): Origin | undefined {
  if (value === undefined) return undefined
  const body = (value ?? {}) as Body
  return { app: text(body, 'app'), id: text(body, 'id'), digest: text(body, 'digest') }
}

/** Why a request did not come from the page. Another site can send neither the header nor JSON without the browser asking first. */
function foreign(request: Request): Response | undefined {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
  if (request.headers.get(MARKER_HEADER) !== '1') return reply(403, { error: `Expected the header ${MARKER_HEADER}.` })
  const origin = request.headers.get('origin')
  const host = request.headers.get('host') ?? new URL(request.url).host
  if (origin !== null && (!URL.canParse(origin) || new URL(origin).host !== host)) return reply(403, { error: 'This request came from another site.' })
  return undefined
}

export function apply(ctx: Context): void {
  const servers = new Servers(ctx)
  const answer = async (run: () => unknown): Promise<Response> => {
    try { return reply(200, await run() as object ?? {}) } catch (error) {
      if (error instanceof ServersError) return reply(error.conflict ? 409 : 400, { error: error.message })
      return reply(500, { error: error instanceof Error ? error.message : String(error) })
    }
  }
  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const post = (path: string, run: (body: Body, signal: AbortSignal) => unknown): void => {
      scope.effect(() => connection.fetch.register({
        path, methods: ['POST'], requestBody: 'buffered',
        fetch: async request => foreign(request) ?? answer(async () => run((await request.json().catch(() => null) ?? {}) as Body, request.signal)),
      }), `bundsh-mcp: ${path}`)
    }
    scope.effect(() => connection.fetch.register({
      path: STATE_ROUTE, methods: ['GET'], requestBody: 'buffered', fetch: async () => answer(() => servers.state()),
    }), `bundsh-mcp: ${STATE_ROUTE}`)
    post(PROGRAM_ROUTE, body => servers.program(text(body, 'command'), text(body, 'cwd')))
    // Not a GET, although it changes nothing: it reads files of other apps, so only the page may ask for it.
    post(FOUND_ROUTE, async () => ({ apps: await servers.found() }))
    post(SAVE_ROUTE, body => servers.save(draftOf(body.server), text(body, 'revision'), body.id === undefined ? undefined : text(body, 'id'), originOf(body.origin)))
    post(REMOVE_ROUTE, body => servers.remove(text(body, 'id'), text(body, 'revision')))
    post(SWITCH_ROUTE, body => servers.setEnabled(text(body, 'id'), body.enabled === true, text(body, 'revision')))
    post(TEST_ROUTE, (body, signal) => servers.test(text(body, 'name'), signal))
    post(RECONNECT_ROUTE, body => servers.reconnect(text(body, 'name')))
  })
}
