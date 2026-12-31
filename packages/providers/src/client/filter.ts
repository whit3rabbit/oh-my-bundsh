/**
 * Pure search, filter, grouping, validation, and settings-op helpers for the Providers UI.
 * Kept free of React/DOM/Node imports so unit tests can exercise every rule directly.
 */
import { modelFacts } from '../model-facts.generated.ts'
import { aboutOf, NOTHING_KNOWN, type About, type AboutModels } from './model-list.ts'
import { modelKey } from '../model-key.ts'
import type { ProviderApi, ProviderCatalogEntry, ProviderGroup } from '../types.ts'
import type { DiscoveredModel, SettingsPathOp } from './dsh-types.ts'

export type ProviderFilterTab = 'all' | 'local' | 'free' | 'gateway' | 'hosted' | 'configured'

export interface FilterOptions {
  readonly query: string
  readonly tab: ProviderFilterTab
  readonly configuredIds: ReadonlySet<string>
  readonly hideUnofficial?: boolean
}

export interface ProviderSection {
  readonly group: ProviderGroup
  readonly title: string
  readonly subtitle: string
  readonly entries: readonly ProviderCatalogEntry[]
}

export interface HeaderRow {
  readonly id: string
  readonly name: string
  readonly value: string
}

export interface EditableModel {
  readonly id: string
  readonly name?: string
  readonly contextWindow?: number | undefined
  readonly maxTokens?: number | undefined
  readonly input?: readonly string[]
  readonly reasoningEfforts?: false | Readonly<Record<string, string | null>>
  readonly compat?: Readonly<Record<string, unknown>> | undefined
  readonly [field: string]: unknown
}

export const ENDPOINTS_NS = 'llm-pi-ai'
export const DEFAULT_MODEL_NS = 'agent-default-model'
export const UNKNOWN_CONTEXT_WINDOW = 128_000

export const COMPATIBLE_APIS: readonly { readonly id: ProviderApi; readonly label: string; readonly hint: string }[] = [
  { id: 'openai-completions', label: 'OpenAI-compatible (Chat Completions)', hint: 'Base URL ending with /v1, e.g. http://127.0.0.1:11434/v1' },
  { id: 'openai-responses', label: 'OpenAI-compatible (Responses)', hint: 'Base URL ending with /v1, e.g. https://api.example.com/v1' },
  { id: 'anthropic-messages', label: 'Anthropic-compatible (Messages)', hint: 'API root without /v1, e.g. https://api.anthropic.com' },
  { id: 'google-generative-ai', label: 'Google Gemini (Generative AI)', hint: 'Base URL including API version, e.g. https://generativelanguage.googleapis.com/v1beta' },
]

/** What **Reasoning** offers. Every host we know spells these three the same. */
export const REASONING_EFFORTS = { low: 'low', medium: 'medium', high: 'high' } as const

const LEGAL_KEY = /^[\x21-\x7E]+$/u
const ENV_LINE = /^[A-Z][A-Z0-9_]*=[^=]/u
const PLAIN_COUNT = /^(?:\d+|\d{1,3}(?:[ ,_]\d{3})+)$/u
const SCALED_COUNT = /^(\d+(?:\.\d+)?) ?([km])$/iu

/** Search haystack for a provider entry. */
function matchesQuery(entry: ProviderCatalogEntry, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true
  const haystack = [
    entry.displayName,
    entry.provider,
    entry.alias ?? '',
    entry.baseURL ?? '',
    entry.website ?? '',
    entry.label ?? '',
    entry.freeNote ?? '',
    entry.authHint ?? '',
    entry.api ?? '',
    ...entry.tags,
  ].join(' ').toLowerCase()
  return tokens.every(token => haystack.includes(token))
}

function matchesTab(entry: ProviderCatalogEntry, tab: ProviderFilterTab, configuredIds: ReadonlySet<string>): boolean {
  switch (tab) {
    case 'all': return true
    case 'local': return entry.group === 'local'
    case 'free': return entry.hasFree === true || entry.tags.includes('free')
    case 'gateway': return entry.group === 'gateway'
    case 'hosted': return entry.group === 'hosted'
    case 'configured': return configuredIds.has(entry.provider)
  }
}

export function filterProviders(
  entries: readonly ProviderCatalogEntry[],
  { query, tab, configuredIds, hideUnofficial = false }: FilterOptions,
): ProviderCatalogEntry[] {
  const tokens = query.trim().toLowerCase().split(/\s+/u).filter(Boolean)
  return entries.filter((entry) => {
    if (hideUnofficial && entry.tags.includes('unofficial') && !configuredIds.has(entry.provider)) return false
    return matchesTab(entry, tab, configuredIds) && matchesQuery(entry, tokens)
  })
}

/** Split a comma-separated provider label string into clean individual pill chips. */
export function splitLabelChips(label: string | undefined): string[] {
  if (!label) return []
  return label.split(',').map(part => part.trim()).filter(Boolean)
}

export function groupProviders(entries: readonly ProviderCatalogEntry[]): ProviderSection[] {
  const local = entries.filter(e => e.group === 'local')
  const gateway = entries.filter(e => e.group === 'gateway')
  const hosted = entries.filter(e => e.group === 'hosted')
  const sections: ProviderSection[] = []
  if (local.length > 0) {
    sections.push({
      group: 'local',
      title: 'Local Servers',
      subtitle: 'Runs on your machine — private, no account, and zero rate limits.',
      entries: local,
    })
  }
  if (gateway.length > 0) {
    sections.push({
      group: 'gateway',
      title: 'Gateways & Aggregators',
      subtitle: 'Multi-model relays and self-hosted proxies.',
      entries: gateway,
    })
  }
  if (hosted.length > 0) {
    sections.push({
      group: 'hosted',
      title: 'Hosted Providers',
      subtitle: 'Direct access to frontier labs and inference hosts, with a key or a subscription.',
      entries: hosted,
    })
  }
  return sections
}

export function countByTab(
  entries: readonly ProviderCatalogEntry[],
  configuredIds: ReadonlySet<string>,
  customCount = 0,
): Readonly<Record<ProviderFilterTab, number>> {
  let local = 0
  let free = 0
  let gateway = 0
  let hosted = 0
  let configured = customCount
  for (const entry of entries) {
    if (entry.group === 'local') local++
    else if (entry.group === 'gateway') gateway++
    else hosted++
    if (entry.hasFree === true || entry.tags.includes('free')) free++
    if (configuredIds.has(entry.provider)) configured++
  }
  return { all: entries.length, local, free, gateway, hosted, configured }
}

export function httpUrl(value: string): URL | undefined {
  const trimmed = value.trim()
  if (!trimmed || !URL.canParse(trimmed)) return undefined
  const url = new URL(trimmed)
  return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined
}

export function hostOf(baseURL: string): string {
  return httpUrl(baseURL)?.host ?? ''
}

export function normalizeBaseURL(api: string, value: string): string {
  const base = value.trim().replace(/\/+$/u, '')
  if (api === 'anthropic-messages') {
    return base.replace(/(?:\/v1)?\/messages$|\/v1$/u, '')
  }
  if (api === 'google-generative-ai') {
    return base.replace(/\/models$/u, '')
  }
  return base.replace(/\/(?:chat\/completions|responses|models)$/u, '')
}

export function validateApiKey(rawKey: string, required: boolean): string | undefined {
  const key = rawKey.trim()
  if (key === '') return required ? 'Enter an API key.' : undefined
  if (!LEGAL_KEY.test(key) || ENV_LINE.test(key) || /^(["'`]).*\1$/u.test(key)) {
    return 'API key must be a single value with no spaces or quotes.'
  }
  return undefined
}

export function parseTokens(text: string): number | undefined {
  const typed = text.trim()
  if (typed === '') return undefined
  const match = SCALED_COUNT.exec(typed)
  if (match) {
    const num = Math.round(Number(match[1]) * (match[2]!.toLowerCase() === 'm' ? 1_000_000 : 1_000))
    return num > 0 && Number.isSafeInteger(num) ? num : Number.NaN
  }
  if (PLAIN_COUNT.test(typed)) {
    const num = Number(typed.replace(/\D/gu, ''))
    return num > 0 && Number.isSafeInteger(num) ? num : Number.NaN
  }
  return Number.NaN
}

export function formatTokensShort(count: number | undefined): string {
  if (count === undefined || !Number.isFinite(count)) return ''
  if (count >= 1_000_000 && count % 1_000_000 === 0) return `${count / 1_000_000}M`
  if (count >= 1_000 && count % 1_000 === 0) return `${count / 1_000}K`
  return String(count)
}

export function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

/**
 * A listed model as the settings keep it. With `known`, what the server does not state comes from the model facts.
 * Without a fallback, a limit that is still not known stays unset.
 */
export function modelFromListing(m: DiscoveredModel, contextFallback: number | undefined, known = false, about = NOTHING_KNOWN): EditableModel {
  const stated: EditableModel = {
    id: m.id,
    ...(m.name && m.name !== m.id ? { name: m.name } : {}),
    ...(m.contextWindow !== undefined ? { contextWindow: m.contextWindow } : {}),
    ...(m.maxTokens !== undefined ? { maxTokens: m.maxTokens } : {}),
    ...(m.inputModalities && m.inputModalities.length > 0 ? { input: [...m.inputModalities] } : {}),
  }
  const model = known ? withFacts(stated, about) : stated
  return model.contextWindow === undefined && contextFallback !== undefined ? { ...model, contextWindow: contextFallback } : model
}

export function routeIdFor(name: string, taken: readonly string[]): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '')
  const base = /^[a-z]/u.test(slug) ? slug : ['endpoint', slug].filter(Boolean).join('-')
  let id = base
  for (let suffix = 2; taken.includes(id); suffix++) id = `${base}-${suffix}`
  return id
}

export function keyRefFor(id: string): string {
  return `${id.toUpperCase().replace(/[^A-Z0-9]+/gu, '_')}_API_KEY`
}

export function headersFromRecord(record: Readonly<Record<string, string>> | undefined): HeaderRow[] {
  if (!record) return []
  return Object.entries(record).map(([name, value], idx) => ({
    id: `h-${idx}-${name}`,
    name,
    value,
  }))
}

export function recordFromHeaders(rows: readonly HeaderRow[]): {
  record: Record<string, string> | undefined
  error?: string
} {
  const out: Record<string, string> = {}
  for (const row of rows) {
    const name = row.name.trim()
    const value = row.value.trim()
    if (!name && !value) continue
    if (!name) return { record: undefined, error: 'Every header needs a name.' }
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u.test(name)) {
      return { record: undefined, error: `Invalid header name "${name}".` }
    }
    if (/[\r\n]/u.test(value)) {
      return { record: undefined, error: `Invalid value for header "${name}".` }
    }
    out[name] = value
  }
  return { record: Object.keys(out).length > 0 ? out : undefined }
}

/** How an endpoint signs in: with a stored key, or without any. The engine refuses a profile that says both. */
export type EndpointSignIn = { readonly keyRef: string; readonly wasKeyless: boolean } | 'keyless'

function signInOps(signIn: EndpointSignIn | undefined, at: (field: string) => readonly string[]): SettingsPathOp[] {
  if (signIn === undefined) return []
  if (signIn === 'keyless') return [{ op: 'unset', path: at('apiKeyEnv') }, { op: 'set', path: at('keyless'), value: true }]
  return [
    { op: 'set', path: at('apiKeyEnv'), value: signIn.keyRef },
    // Written as false, because removing it could uncover a true from the deployment's own configuration.
    ...(signIn.wasKeyless ? [{ op: 'set' as const, path: at('keyless'), value: false }] : []),
  ]
}

/** The engine's own word comes first. The list has the models that are newer than the engine. */
function factsOf(id: string, about: AboutModels): About['facts'] {
  const key = modelKey(id)
  return Object.hasOwn(modelFacts, key) ? modelFacts[key] : aboutOf(about, id)?.facts
}

/** A small price keeps its digits, because a rounded one would look free. */
export function priceText({ input, output }: NonNullable<About['price']>): string {
  const dollars = (value: number): string => `$${value.toLocaleString('en-US', { maximumSignificantDigits: 6 })}`
  return `${dollars(input)} in, ${dollars(output)} out`
}

/**
 * Fill in what is known about a model, whoever serves it. What the endpoint said wins. The output limit is left out,
 * because the engine would send it with every request.
 */
export function withFacts(model: EditableModel, about = NOTHING_KNOWN): EditableModel {
  const facts = factsOf(model.id, about)
  if (!facts) return model
  const [contextWindow, flags] = facts
  return {
    ...model,
    contextWindow: model.contextWindow ?? contextWindow,
    ...(model.input === undefined && flags.includes('i') ? { input: ['text', 'image'] } : {}),
    ...(model.reasoningEfforts === undefined && flags.includes('r') ? { reasoningEfforts: REASONING_EFFORTS } : {}),
  }
}

/**
 * Whether a server gives a model all that the model supports. One on this machine often does not. A gateway that runs
 * here, such as LiteLLM, passes hosted models on, so the group in the catalog counts before the address.
 */
export function servesInFull(entry: Pick<ProviderCatalogEntry, 'group'> | undefined, baseURL: string): boolean {
  return entry ? entry.group !== 'local' : !isLoopback(baseURL)
}

/** Whether the address is on this machine. */
export function isLoopback(baseURL: string): boolean {
  return /^(?:localhost|.+\.localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/u.test(httpUrl(baseURL)?.hostname ?? '')
}

/**
 * Newer Claude models refuse a thinking budget, which is what the engine sends to an endpoint it does not know. Only
 * Anthropic's protocol has this setting, and the engine refuses a profile that has it with another one.
 */
export function compatFor(model: EditableModel, api: string, about = NOTHING_KNOWN): EditableModel['compat'] {
  const { forceAdaptiveThinking, ...others } = model.compat ?? {}
  const adaptive = api === 'anthropic-messages'
    ? forceAdaptiveThinking ?? (factsOf(model.id, about)?.[1].includes('a') ? true : undefined)
    : undefined
  const compat = { ...others, ...(adaptive === undefined ? {} : { forceAdaptiveThinking: adaptive }) }
  return Object.keys(compat).length > 0 ? compat : undefined
}

export function buildEndpointOps(params: {
  id: string
  isCatalog: boolean
  api: string
  baseURL: string
  displayName: string
  /** Undefined leaves the stored sign-in as it is. */
  signIn: EndpointSignIn | undefined
  compat: Readonly<Record<string, string | number | boolean>> | undefined
  clearCompat?: boolean
  headers: Readonly<Record<string, string>> | undefined
  clearHeaders: boolean
  models: readonly EditableModel[]
  about?: AboutModels
  defaultContextWindow: number
}): SettingsPathOp[] {
  const at = (field: string): readonly string[] => ['providers', params.id, field]
  const setOrUnset = (field: string, value: unknown): SettingsPathOp =>
    value === undefined ? { op: 'unset', path: at(field) } : { op: 'set', path: at(field), value }

  const normalizedBase = params.baseURL.trim() ? normalizeBaseURL(params.api, params.baseURL) : ''
  const name = params.displayName.trim() || (!params.isCatalog ? hostOf(normalizedBase) : '')

  const cleanModels = params.models.map((m) => {
    const entry: Record<string, unknown> = params.isCatalog ? { ...m } : { ...m, compat: compatFor(m, params.api, params.about) }
    if (!params.isCatalog && entry.contextWindow === undefined) {
      entry.contextWindow = params.defaultContextWindow
    }
    for (const [k, v] of Object.entries(entry)) {
      if (v === undefined) delete entry[k]
    }
    return entry
  })

  const ops: SettingsPathOp[] = signInOps(params.signIn, at)
  if (!params.isCatalog && params.api) ops.push(setOrUnset('api', params.api))
  if (params.compat !== undefined) ops.push(setOrUnset('compat', { ...params.compat }))
  else if (params.clearCompat) ops.push({ op: 'unset', path: at('compat') })
  if (params.headers !== undefined) ops.push(setOrUnset('headers', { ...params.headers }))
  else if (params.clearHeaders) ops.push({ op: 'unset', path: at('headers') })
  ops.push(setOrUnset('baseURL', normalizedBase || undefined))
  ops.push(setOrUnset('displayName', name || undefined))
  ops.push(setOrUnset('models', cleanModels.length > 0 ? cleanModels : undefined))
  return ops
}

export function defaultModelOps(provider: string, model: string): SettingsPathOp[] {
  return [
    { op: 'set', path: ['provider'], value: provider },
    { op: 'set', path: ['model'], value: model },
    { op: 'unset', path: ['reasoningEffort'] },
  ]
}
