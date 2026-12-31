/**
 * The routes the Providers page uses to run a subscription sign-in, whether the
 * flow is one of this plugin's own or one the engine registered for a provider
 * it ships the login of:
 *   - `POST /api/bundsh-providers/oauth/status`  who is signed in, with account and plan
 *   - `POST /api/bundsh-providers/oauth/start`   begin an attempt for one provider
 *   - `GET  /api/bundsh-providers/oauth/attempt` what an attempt is doing right now
 *   - `POST /api/bundsh-providers/oauth/answer`  answer or decline the open question
 *   - `POST /api/bundsh-providers/oauth/cancel`  withdraw an attempt
 *   - `POST /api/bundsh-providers/oauth/import`  store a credential the user already has
 *   - `POST /api/bundsh-providers/oauth/signout` forget a sign-in
 *
 * Every route is owner-authenticated by the engine's web server, the same way the
 * catalog route is. No token ever crosses these routes: attempts carry words, and
 * status carries account and plan only.
 */

import type { Context } from '@deepseek-ai/cordis'
import { dropGrant, grantSummary, writeGrant } from './grants.ts'
import type { OAuthGrant } from './types.ts'
import type { OAuthWiring } from './register.ts'

export interface ConnectionFetch {
  fetch?: {
    register: (route: {
      path: string
      methods: ('GET' | 'HEAD' | 'POST')[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }) => () => Promise<void>
  }
}

const reply = (status: number, body: object): Response =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const JSON_TYPE = 'application/json'

/** Answers a POST of JSON. */
const post = (run: (body: Record<string, unknown>) => Response | Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== JSON_TYPE) return reply(415, { error: 'Expected JSON.' })
    const body = await request.json().catch(() => undefined) as unknown
    return body !== null && typeof body === 'object'
      ? run(body as Record<string, unknown>)
      : reply(400, { error: 'Expected an object.' })
  }

const isProviderId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-z0-9-]*$/u.test(value) && value.length <= 64

/** Wire the OAuth routes onto the engine's authenticated connection. */
export function registerOauthRoutes(ctx: Context, wiring: OAuthWiring): () => void {
  const connection = ctx.get('connection') as ConnectionFetch | undefined
  if (connection?.fetch?.register === undefined) return () => {}

  const disposers: (() => Promise<void> | void)[] = []
  const push = (path: string, methods: ('GET' | 'POST')[], run: (request: Request) => Promise<Response>): void => {
    disposers.push(connection.fetch!.register({ path, methods: methods as ('GET' | 'HEAD' | 'POST')[], requestBody: 'buffered', fetch: run }))
  }

  push('/api/bundsh-providers/oauth/status', ['POST'], post(async () => {
    return reply(200, { status: await grantSummary(ctx, wiring.keys) })
  }))

  push('/api/bundsh-providers/oauth/start', ['POST'], post(({ provider, method }) => {
    if (!isProviderId(provider)) return reply(400, { error: 'Expected a provider id.' })
    const begun = wiring.begin(provider, typeof method === 'string' ? method : undefined)
    return 'error' in begun ? reply(409, { error: begun.error }) : reply(200, { attemptId: begun.attemptId })
  }))

  push('/api/bundsh-providers/oauth/attempt', ['GET'], async (request) => {
    const id = new URL(request.url).searchParams.get('id') ?? ''
    const view = wiring.book.attempt(id)
    if (view === undefined) return reply(404, { error: 'No such attempt.' })
    return reply(200, { attempt: view })
  })

  push('/api/bundsh-providers/oauth/answer', ['POST'], post(({ id, value, decline }) => {
    if (typeof id !== 'string') return reply(400, { error: 'Expected the attempt id.' })
    const record = wiring.book.record(id)
    if (record === undefined) return reply(404, { error: 'No such attempt.' })
    if (decline === true) {
      return reply(200, { accepted: record.decline() })
    }
    if (typeof value !== 'string') return reply(400, { error: 'Expected the answer text.' })
    return reply(200, { accepted: record.answer(value) })
  }))

  push('/api/bundsh-providers/oauth/cancel', ['POST'], post(({ id }) => {
    if (typeof id !== 'string') return reply(400, { error: 'Expected the attempt id.' })
    const record = wiring.book.record(id)
    if (record === undefined) return reply(404, { error: 'No such attempt.' })
    record.cancel()
    return reply(200, {})
  }))

  push('/api/bundsh-providers/oauth/import', ['POST'], post(async ({ provider, value }) => {
    if (!isProviderId(provider)) return reply(400, { error: 'Expected a provider id.' })
    const flow = wiring.flows.get(provider)
    if (flow === undefined || !flow.hasImport) return reply(404, { error: 'This provider takes no pasted credential.' })
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > 8000) {
      return reply(400, { error: 'Expected the credential as text.' })
    }
    let grant: OAuthGrant
    try {
      grant = await flow.import(value.trim())
    } catch (error) {
      return reply(422, { error: error instanceof Error ? error.message : 'That value did not work.' })
    }
    await writeGrant(ctx, provider, grant)
    wiring.runtime.forget(provider)
    return reply(200, {})
  }))

  push('/api/bundsh-providers/oauth/signout', ['POST'], post(async ({ provider }) => {
    if (!isProviderId(provider)) return reply(400, { error: 'Expected a provider id.' })
    const key = wiring.keys.get(provider)
    if (key === undefined) return reply(404, { error: 'This provider has no subscription sign-in.' })
    await dropGrant(ctx, key)
    wiring.runtime.forget(provider)
    return reply(200, {})
  }))

  return () => {
    for (const dispose of disposers) {
      try { void dispose() } catch { /* ignore */ }
    }
  }
}
