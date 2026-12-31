/**
 * Puts the providers of `catalog.ts` on the Models page, applies functional provider-specific headers,
 * and serves the catalog + local SVG icons to the searchable Providers settings page.
 * Nothing is contacted until the user asks to fetch models or sends a chat request.
 */
import type { Context } from '@deepseek-ai/cordis'
import { headersByProvider } from './catalog.ts'
import { registerOauthRoutes } from './oauth/routes-oauth.ts'
import { wireOauth, type OAuthWiring } from './oauth/register.ts'
import { offers, type Offer } from './offers.ts'
import { registerRoutes, type ModelList } from './routes.ts'

export const name = 'bundsh-providers'

export const inject = ['piAiProviders']

/** Headers this plugin must never inject or override. */
const RESERVED_HEADERS = new Set([
  'authorization',
  'x-api-key',
  'x-goog-api-key',
  'user-agent',
  'host',
  'content-length',
  'content-type',
])

export function applyDefaultHeaders(provider: string, headers: Headers): Headers {
  const defaults = headersByProvider.get(provider)
  if (!defaults) return headers
  for (const [key, value] of Object.entries(defaults)) {
    const lower = key.toLowerCase()
    if (RESERVED_HEADERS.has(lower) || lower.startsWith('x-opencode-')) continue
    if (!headers.has(key)) headers.set(key, value)
  }
  return headers
}

/** Waits for the sign-in, but not longer than the user does. A renewal that began still finishes and is stored. */
async function* afterSignIn(
  { runtime }: OAuthWiring,
  { provider, signal }: { provider: string; signal?: AbortSignal },
  next: () => AsyncIterable<unknown>,
): AsyncIterable<unknown> {
  const stopped = Promise.withResolvers<void>()
  const stop = (): void => stopped.resolve()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop, { once: true })
  await Promise.race([runtime.prepare(provider), stopped.promise])
  signal?.removeEventListener('abort', stop)
  yield* next()
}

export function apply(ctx: Context): void {
  // Engines before the one that added `offer` have the service without it. Their Models page has no list to add to.
  const { piAiProviders } = ctx as Context & { piAiProviders: { offer?(offers: readonly Offer[]): () => void } }
  piAiProviders.offer?.(offers)

  const oauth: OAuthWiring = wireOauth(ctx)
  const on = ctx.on as (event: string, listener: (...args: never[]) => unknown) => () => void

  // The stored sign-in of a subscription is read, and renewed if it is about to expire, before the request is built.
  ctx.effect(() => on('llm/stream', (options: { provider: string; signal?: AbortSignal }, next: () => AsyncIterable<unknown>) =>
    oauth.flows.has(options.provider) ? afterSignIn(oauth, options, next) : next()), 'bundsh-providers: subscription renewal')

  // An error here ends the call before anything is sent, and the user reads its text.
  ctx.effect(() => on('llm-pi-ai/request-headers', (request: { provider: string; baseURL?: string }, _headers: Headers, next: () => Headers) => {
    const resolved = next()
    oauth.runtime.applyTo(request.provider, request.baseURL, resolved)
    return resolved
  }), 'bundsh-providers: subscription headers')

  // Add functional provider-specific headers when not already set on the profile.
  ctx.effect(() => on('llm-pi-ai/request-headers', (request: unknown, _headers: unknown, next: () => Headers) => {
    const resolved = next()
    const provider = (request as { provider?: unknown } | undefined)?.provider
    if (typeof provider === 'string' && resolved instanceof Headers) {
      return applyDefaultHeaders(provider, resolved)
    }
    return resolved
  }), 'bundsh-providers: default headers')

  let list: ModelList | undefined
  ctx.inject(['bundshModelList' as never], (inner) => {
    list = inner.get('bundshModelList' as never) as ModelList | undefined
    inner.effect(() => () => { list = undefined }, 'bundsh-providers: model list')
  })

  // Optional authenticated HTTP routes for the browser half; headless profiles without `connection` boot cleanly.
  ctx.inject(['connection' as never], (inner) => {
    const dispose = registerRoutes(inner, () => list)
    const disposeOauth = registerOauthRoutes(inner, oauth)
    inner.effect(() => () => { dispose(); disposeOauth() }, 'bundsh-providers: routes')
  })
}
