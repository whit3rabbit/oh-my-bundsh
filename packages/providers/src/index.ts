/**
 * Puts the providers of `catalog.ts` on the Models page, applies functional provider-specific headers,
 * and serves the catalog + local SVG icons to the searchable Providers settings page.
 * Nothing is contacted until the user asks to fetch models or sends a chat request.
 */
import type { Context } from '@deepseek-ai/cordis'
import { headersByProvider } from './catalog.ts'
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

export function apply(ctx: Context): void {
  // Engines before the one that added `offer` have the service without it. Their Models page has no list to add to.
  const { piAiProviders } = ctx as Context & { piAiProviders: { offer?(offers: readonly Offer[]): () => void } }
  piAiProviders.offer?.(offers)

  // Add functional provider-specific headers when not already set on the profile.
  const on = ctx.on as (event: string, listener: (...args: unknown[]) => unknown) => () => void
  ctx.effect(() => on('llm-pi-ai/request-headers', (request: unknown, headers: unknown, next: unknown) => {
    const runNext = next as () => Headers
    const resolved = runNext()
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
    inner.effect(() => dispose, 'bundsh-providers: routes')
  })
}
