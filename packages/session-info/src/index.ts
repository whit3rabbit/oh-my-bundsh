/**
 * @bundsh/session-info: what a session did and what it sent, in a tab of the right sidebar. This half reads; `src/client`
 * shows. It changes nothing of a session, gives the model no tool, and its routes answer only the signed-in owner.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import { afterOf, detailOf, indexOf, overviewOf, pageOf, type Index, type Seen } from './host.ts'
import { networkOf } from './network.ts'
import { INFO_ROUTE, PAGE_MAX, type NetworkService } from './shared.ts'
import * as statistics from './statistics.ts'

export const name = 'bundsh-session-info'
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

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export function apply(ctx: Context): void {
  let network: NetworkService | undefined
  ctx.inject(['bundshNetwork' as never], (inner) => {
    network = inner.get('bundshNetwork' as never) as NetworkService | undefined
    inner.effect(() => () => { network = undefined }, 'bundsh-session-info: network service')
  })

  ctx.plugin(statistics)

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    /** The session asked for, with its whole log read once and what the pass found in it. */
    const open = async (request: Request): Promise<{ session: Session; events: readonly Seen[]; index: Index } | Response> => {
      const id = new URL(request.url).searchParams.get('session') ?? ''
      const session = ctx.sessions.get(id as SessionId)
      if (session === undefined) return reply(404, { error: 'This session is not open.' })
      const events = await session.readEvents() as unknown as readonly Seen[]
      return { session, events, index: indexOf(events) }
    }
    /** A whole number in the query, or a refusal. */
    const whole = (params: URLSearchParams, name: string, min: number, max: number, fallback: number): number | Response => {
      const raw = params.get(name)
      if (raw === null || raw === '') return fallback
      if (!/^\d+$/u.test(raw)) return reply(400, { error: `${name} must be a whole number.` })
      const value = Number(raw)
      return value < min || value > max ? reply(400, { error: `${name} must be between ${min} and ${max}.` }) : value
    }
    /** Answers `build`, or the error it threw. */
    const serve = (build: (request: Request) => Promise<Response>): ((request: Request) => Promise<Response>) => async (request) => {
      try {
        return await build(request)
      } catch (cause) {
        return reply(500, { error: cause instanceof Error ? cause.message : String(cause) })
      }
    }
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/overview`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const found = await open(request)
        return found instanceof Response ? found : reply(200, overviewOf(ctx, found.session, found.events, found.index))
      }),
    }), 'bundsh-session-info: overview route')
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/detail`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const found = await open(request)
        return found instanceof Response ? found : reply(200, detailOf(found.session, found.events, found.index))
      }),
    }), 'bundsh-session-info: detail route')
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/entries`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const params = new URL(request.url).searchParams
        const limit = whole(params, 'limit', 1, PAGE_MAX, PAGE_MAX)
        if (limit instanceof Response) return limit
        const found = await open(request)
        if (found instanceof Response) return found
        // With `after`, the entries after it, as a running session adds them. Otherwise the entries before `before`, the newest by default.
        if (params.has('after')) {
          const after = whole(params, 'after', 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
          if (after instanceof Response) return after
          return reply(200, afterOf(found.events, found.index, after, limit))
        }
        // Sequence numbers start at zero, so `before=0` asks for nothing and gets nothing.
        const before = whole(params, 'before', 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
        if (before instanceof Response) return before
        return reply(200, pageOf(found.events, found.index, before === Number.MAX_SAFE_INTEGER ? undefined : before, limit))
      }),
    }), 'bundsh-session-info: entries route')
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/state`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const id = new URL(request.url).searchParams.get('session') ?? ''
        const session = ctx.sessions.get(id as SessionId)
        // Nothing is read here: the length of the log is a number the session keeps.
        return session === undefined ? reply(404, { error: 'This session is not open.' }) : reply(200, { seq: session.seq, state: ctx.agents.get(session.header.id)?.status ?? null, network: network?.revision(id) ?? null })
      }),
    }), 'bundsh-session-info: state route')
    const off = (): Response => reply(404, { error: 'The network plugin is off.' })
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/network`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const id = new URL(request.url).searchParams.get('session') ?? ''
        if (ctx.sessions.get(id as SessionId) === undefined) return reply(404, { error: 'This session is not open.' })
        return network === undefined ? off() : reply(200, networkOf(await network.events(id)))
      }),
    }), 'bundsh-session-info: network route')
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/request`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const params = new URL(request.url).searchParams
        const id = whole(params, 'id', 0, Number.MAX_SAFE_INTEGER, 0)
        if (id instanceof Response) return id
        const at = whole(params, 'at', 0, Number.MAX_SAFE_INTEGER, 0)
        if (at instanceof Response) return at
        if (network === undefined) return off()
        const inside = await network.inside(id, at)
        return inside === undefined ? reply(404, { error: 'What was inside is not kept any more.' }) : reply(200, inside)
      }),
    }), 'bundsh-session-info: request route')
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/event`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async (request) => {
        const seq = whole(new URL(request.url).searchParams, 'seq', 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
        if (seq instanceof Response) return seq
        const found = await open(request)
        if (found instanceof Response) return found
        const event = found.events.find((each) => each.seq === seq)
        return event === undefined ? reply(404, { error: 'There is no such entry in this session.' }) : reply(200, event as unknown as object)
      }),
    }), 'bundsh-session-info: event route')
  })
}
