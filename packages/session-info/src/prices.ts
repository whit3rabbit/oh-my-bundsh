/**
 * What a model call costs, from a list of prices. The list comes from models.dev, which has them per provider: hosts
 * charge differently for one model, so a price is never taken from another host. It also says what a model can do, which
 * is the same everywhere. Pure.
 */
import { modelKey } from './model-key.ts'
import type { Cost, Facts, Price, Usage } from './shared.ts'

/** In US dollars for a million tokens: input, output, cache read, cache write. Null where the list names none. */
export type Rates = readonly [input: number, output: number, cacheRead: number | null, cacheWrite: number | null]
/** The rates, then those that count for the whole call once its input is larger than `size`. */
export type Row = readonly [...Rates, (readonly (readonly [size: number, ...Rates])[])?]
export interface PriceList {
  /** The day it was fetched, as `2026-12-28`. */
  date: string
  providers: Readonly<Record<string, { readonly api?: string; readonly models: Readonly<Record<string, Row>> }>>
  /** By `modelKey()`. Lists that an older bundsh fetched have none. */
  facts?: Readonly<Record<string, Facts>>
}

/** No model costs this much for a million tokens. A larger number is a mistake or an attack. */
const MAX_RATE = 100_000
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
export const isRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_RATE
const isContext = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const rate = (value: unknown): number | null => isRate(value) ? value : null

function ratesOf(value: unknown): Rates | undefined {
  const { input, output, cache_read, cache_write } = record(value)
  return isRate(input) && isRate(output) ? [input, output, rate(cache_read), rate(cache_write)] : undefined
}

/**
 * What the models can do, by the rules of `scripts/sync-model-facts.ts`: the smallest context, because too low a number
 * only compacts early and too high a number fails, and only the abilities that every host states.
 */
function readFacts(answer: Record<string, unknown>): Record<string, Facts> {
  const found: Record<string, { context: number; reasoning: boolean; images: boolean }> = Object.create(null)
  for (const provider of Object.values(answer)) {
    for (const [id, about] of Object.entries(record(record(provider).models))) {
      const { limit, modalities, reasoning } = record(about)
      const { context } = record(limit)
      const { input, output } = record(modalities)
      if (!isContext(context) || !Array.isArray(output) || !output.includes('text')) continue
      const key = modelKey(id)
      const known = found[key] ?? { context, reasoning: true, images: true }
      found[key] = {
        context: Math.min(known.context, context),
        reasoning: known.reasoning && reasoning === true,
        images: known.images && Array.isArray(input) && input.includes('image'),
      }
    }
  }
  // Claude models without a thinking budget must be asked for adaptive thinking, and only Anthropic's own entry says
  // which those are. Without its word a Claude model is not said to reason, because a wrong request is refused.
  const claude = new Map<string, boolean>()
  for (const [id, about] of Object.entries(record(record(answer.anthropic).models))) {
    const options = record(about).reasoning_options
    const types = (Array.isArray(options) ? options : []).map((option) => record(option).type)
    if (types.length > 0) claude.set(modelKey(id), types.includes('effort') && !types.includes('budget_tokens'))
  }
  const facts: Record<string, Facts> = Object.create(null)
  for (const key of Object.keys(found).sort()) {
    const { context, reasoning, images } = found[key]!
    const reasons = reasoning && (!key.includes('claude') || claude.has(key))
    facts[key] = [context, `${reasons ? 'r' : ''}${images ? 'i' : ''}${reasons && claude.get(key) === true ? 'a' : ''}`]
  }
  return facts
}

/** What the list says about a model, whoever serves it. */
export function factsIn({ facts }: PriceList, model: string): Facts | undefined {
  const found = own(record(facts), modelKey(model))
  if (!Array.isArray(found)) return undefined
  const [context, flags] = found as unknown[]
  return isContext(context) && typeof flags === 'string' && /^r?i?a?$/u.test(flags) ? [context, flags] : undefined
}

/** The prices in the answer of models.dev. Takes numbers, ids and addresses from it, and drops what is not one. */
export function readList(answer: unknown, date: string, keep: (id: string, api: string | undefined) => boolean = () => true): PriceList {
  // Without a prototype, so that an id such as `__proto__` is an id.
  const providers: Record<string, { api?: string; models: Record<string, Row> }> = Object.create(null)
  for (const [id, provider] of Object.entries(record(answer))) {
    const { api, models: listed } = record(provider)
    const address = typeof api === 'string' && URL.canParse(api) ? api : undefined
    if (!keep(id, address)) continue
    const models: Record<string, Row> = Object.create(null)
    for (const [model, about] of Object.entries(record(listed))) {
      const { cost } = record(about)
      const rates = ratesOf(cost)
      if (rates === undefined) continue
      const { tiers } = record(cost)
      const larger = (Array.isArray(tiers) ? tiers : []).flatMap((tier) => {
        const { type, size } = record(record(tier).tier)
        const above = ratesOf(tier)
        return type === 'context' && typeof size === 'number' && size > 0 && above !== undefined ? [[size, ...above] as const] : []
      }).sort((a, b) => a[0] - b[0])
      models[model] = larger.length === 0 ? rates : [...rates, larger]
    }
    if (Object.keys(models).length > 0) providers[id] = { ...(address === undefined ? {} : { api: address }), models }
  }
  return { date, providers, facts: readFacts(record(answer)) }
}

/** Whether `value` is a list that this file wrote. A damaged one must not break the page. */
export function isList(value: unknown): value is PriceList {
  const { date, providers } = record(value)
  return typeof date === 'string' && Object.keys(record(providers)).length > 0
}

/** The engine's names for providers that models.dev calls something else. */
const ALIASES: Readonly<Record<string, string>> = {
  fireworks: 'fireworks-ai', together: 'togetherai', 'vercel-ai-gateway': 'vercel',
}
/** The hosts of providers for which models.dev names no address, because its clients know them. */
const HOSTS: Readonly<Record<string, string>> = {
  'api.openai.com': 'openai', 'api.anthropic.com': 'anthropic', 'generativelanguage.googleapis.com': 'google', 'api.mistral.ai': 'mistral',
  'api.groq.com': 'groq', 'api.x.ai': 'xai', 'api.cohere.com': 'cohere', 'api.cohere.ai': 'cohere', 'api.perplexity.ai': 'perplexity', 'api.cerebras.ai': 'cerebras',
  'api.deepinfra.com': 'deepinfra', 'api.together.xyz': 'togetherai', 'api.together.ai': 'togetherai', 'api.venice.ai': 'venice', 'ai-gateway.vercel.sh': 'vercel', 'aihubmix.com': 'aihubmix',
}

const own = <T>(from: Readonly<Record<string, T>>, key: string): T | undefined => Object.hasOwn(from, key) ? from[key] : undefined
const plain = (address: string): string => address.replace(/\/+$/u, '')

/**
 * Who `provider` is in the list. An address that the user set decides, not the name: a provider called `openai` may be a
 * server on this computer. Nothing when that is not certain.
 */
export function providerIn(list: PriceList, provider: string, address: string | undefined): string | undefined {
  const name = own(ALIASES, provider) ?? provider
  if (address === undefined) return Object.hasOwn(list.providers, name) ? name : undefined
  if (!URL.canParse(address)) return undefined
  const { host } = new URL(address)
  const there = Object.entries(list.providers).filter(([, { api }]) => api !== undefined && new URL(api).host === host)
  // Pay as you go and a subscription can share a host, or even the address.
  const exact = there.filter(([, { api }]) => plain(api as string) === plain(address))
  const found = exact.length > 0 ? exact : there
  if (found.some(([id]) => id === name)) return name
  if (found.length > 0) return found.length === 1 ? found[0]![0] : undefined
  const known = own(HOSTS, host)
  return known !== undefined && Object.hasOwn(list.providers, known) ? known : undefined
}

const named = (row: Rates): Omit<Price, 'from' | 'larger'> => ({ input: row[0], output: row[1], cacheRead: row[2], cacheWrite: row[3] })

/** The price of a model in the list. */
export function priceIn(list: PriceList, provider: string, address: string | undefined, model: string): Price | undefined {
  const id = providerIn(list, provider, address)
  const row = id === undefined ? undefined : own(list.providers[id]!.models, model)
  if (!Array.isArray(row)) return undefined
  const [input, output, cacheRead, cacheWrite, larger] = row as Row
  return { ...named([input, output, cacheRead, cacheWrite]), larger: (larger ?? []).map(([size, ...rates]) => ({ size, ...named(rates) })), from: 'list' }
}

/** What one call costs in US dollars, or null when that is not known. */
export function costOf(usage: Usage, price: Price | undefined): number | null {
  const sent = usage.input + usage.cacheRead + usage.cacheWrite
  // Not free: a server that reports no tokens looks like this.
  if (price === undefined || sent + usage.output === 0) return null
  const { input, output, cacheRead, cacheWrite } = price.larger.findLast(({ size }) => sent > size) ?? price
  // Where the list has no price of its own for the cache, those tokens are charged as input.
  return (usage.input * input + usage.cacheRead * (cacheRead ?? input) + usage.cacheWrite * (cacheWrite ?? input) + usage.output * output) / 1_000_000
}

/** `cost` with one more call in it. */
export function withCall(cost: Cost, call: number | null): Cost {
  return call === null ? { ...cost, unknown: cost.unknown + 1 } : { ...cost, usd: cost.usd + call }
}
