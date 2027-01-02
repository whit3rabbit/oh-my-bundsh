/**
 * @bundsh/session-info: what a session did and what it sent, in a tab of the right sidebar. This half reads; `src/client`
 * shows. It changes nothing of a session, gives the model no tool, and its routes answer only the signed-in owner. It goes
 * online only for a newer list of prices, when the user asks for one.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import { afterOf, detailOf, indexOf, overviewOf, pageOf, type Index, type PriceOf, type Seen } from './host.ts'
import { networkOf } from './network.ts'
import { ownPrice, PriceStore } from './price-store.ts'
import { INFO_ROUTE, PAGE_MAX, type NetworkService, type Price } from './shared.ts'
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

interface SettingsService { describe(options: { redactSecrets: boolean }): readonly { ns: string; value: unknown }[] }

/** The address that the user set for each provider, if any. */
export function addressesOf(settings: SettingsService | undefined): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  for (const { ns, value } of settings?.describe({ redactSecrets: true }) ?? []) {
    if (ns !== 'llm-pi-ai') continue
    const { providers } = (value ?? {}) as { providers?: Record<string, { baseURL?: unknown } | null> }
    for (const [id, profile] of Object.entries(providers ?? {})) if (typeof profile?.baseURL === 'string') found.set(id, profile.baseURL)
  }
  return found
}

export function apply(ctx: Context): void {
  let network: NetworkService | undefined
  ctx.inject(['bundshNetwork' as never], (inner) => {
    network = inner.get('bundshNetwork' as never) as NetworkService | undefined
    inner.effect(() => () => { network = undefined }, 'bundsh-session-info: network service')
  })

  // `use()` was called `plugin()` before engine 0.4.1. The old name still works, but is deprecated.
  ctx.use(statistics)

  const prices = new PriceStore(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'prices'))
  ctx.effect(() => () => { prices.stop() }, 'bundsh-session-info: prices')
  ctx.provide('bundshModelList' as never, prices as never)
  let settings: SettingsService | undefined
  ctx.inject(['settings' as never], (inner) => {
    settings = (inner as unknown as { settings: SettingsService }).settings
    inner.effect(() => () => { settings = undefined }, 'bundsh-session-info: settings service')
  })
  /** Finds prices for one answer, each once. */
  const pricer = (): PriceOf => {
    const addresses = addressesOf(settings)
    const found = new Map<string, Price | undefined>()
    return (provider, model) => {
      const key = `${provider}/${model}`
      if (!found.has(key)) found.set(key, prices.price(provider, model, addresses.get(provider)))
      return found.get(key)
    }
  }

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const sessionCache = new Map<string, { seq: number; inherited: number; version: number; addresses: string; events: readonly Seen[]; index: Index; priceOf: PriceOf }>()
    const SESSION_CACHE_MAX = 8
    /** The session asked for, with its log read and indexed once per `(seq, priceVersion)` and the addresses that the prices depend on. */
    const open = async (request: Request): Promise<{ session: Session; events: readonly Seen[]; index: Index; priceOf: PriceOf } | Response> => {
      const id = new URL(request.url).searchParams.get('session') ?? ''
      const session = ctx.sessions.get(id as SessionId)
      if (session === undefined) return reply(404, { error: 'This session is not open.' })
      const version = prices.version
      const inherited = session.inheritedEventCount
      // Before the log is read: an event that comes meanwhile is not in it.
      const { seq } = session
      const addresses = JSON.stringify([...addressesOf(settings)])
      const cached = sessionCache.get(id)
      if (cached !== undefined && cached.seq === seq && cached.inherited === inherited && cached.version === version && cached.addresses === addresses) {
        sessionCache.delete(id)
        sessionCache.set(id, cached)
        return { session, events: cached.events, index: cached.index, priceOf: cached.priceOf }
      }
      const events = await session.readEvents() as unknown as readonly Seen[]
      const priceOf = pricer()
      const index = indexOf(events, priceOf, inherited)
      sessionCache.delete(id)
      sessionCache.set(id, { seq, inherited, version, addresses, events, index, priceOf })
      while (sessionCache.size > SESSION_CACHE_MAX) {
        const oldest = sessionCache.keys().next().value
        if (oldest === undefined) break
        sessionCache.delete(oldest)
      }
      return { session, events, index, priceOf }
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
        prices.looked()
        const found = await open(request)
        return found instanceof Response ? found : reply(200, overviewOf(ctx, found.session, found.events, found.index, prices.date))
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
          return reply(200, afterOf(found.events, found.index, after, limit, found.priceOf))
        }
        // Sequence numbers start at zero, so `before=0` asks for nothing and gets nothing.
        const before = whole(params, 'before', 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
        if (before instanceof Response) return before
        return reply(200, pageOf(found.events, found.index, before === Number.MAX_SAFE_INTEGER ? undefined : before, limit, found.priceOf))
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
    scope.effect(() => connection.fetch.register({
      path: `${INFO_ROUTE}/prices`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: serve(async () => reply(200, prices.status())),
    }), 'bundsh-session-info: prices route')
    const post = (route: string, run: (body: Record<string, unknown>) => Response | Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({
        path: `${INFO_ROUTE}/${route}`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: serve(async (request) => {
          // Another site can only send this type after a preflight, which the engine does not answer.
          if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
          const body = await request.json().catch(() => undefined) as unknown
          return body !== null && typeof body === 'object' ? run(body as Record<string, unknown>) : reply(400, { error: 'Expected an object.' })
        }),
      }), `bundsh-session-info: ${route} route`)
    }
    post('prices/update', async () => {
      await prices.update()
      return reply(200, prices.status())
    })
    post('prices/settings', ({ auto }) => {
      if (typeof auto !== 'boolean') return reply(400, { error: 'Expected auto to be true or false.' })
      prices.setAuto(auto)
      return reply(200, prices.status())
    })
    // With a price it is set, and with null it is taken away.
    post('prices/own', ({ model, price }) => {
      const wanted = price === null ? undefined : ownPrice(price)
      if (price !== null && wanted === undefined) return reply(400, { error: 'A price is a number of dollars for a million tokens, from 0 to 100,000.' })
      if (typeof model !== 'string' || !prices.setOwn(model, wanted)) return reply(400, { error: 'Name the model as provider/model.' })
      return reply(200, prices.status())
    })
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
        const params = new URL(request.url).searchParams
        const seq = whole(params, 'seq', 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
        if (seq instanceof Response) return seq
        const id = params.get('session') ?? ''
        const session = ctx.sessions.get(id as SessionId)
        if (session === undefined) return reply(404, { error: 'This session is not open.' })
        const cached = sessionCache.get(id)
        const events = cached !== undefined && cached.seq === session.seq
          ? cached.events
          : await session.readEvents() as unknown as readonly Seen[]
        const event = events.find((each) => each.seq === seq)
        return event === undefined ? reply(404, { error: 'There is no such entry in this session.' }) : reply(200, event as unknown as object)
      }),
    }), 'bundsh-session-info: event route')
  })
}
