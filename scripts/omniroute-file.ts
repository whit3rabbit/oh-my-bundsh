/**
 * The file that `sync-omniroute-providers.ts` writes: how it is made, and how to read it without running it. The weekly
 * job checks with this what a job that ran OmniRoute's code hands over, so nothing here may import from OmniRoute.
 */
import type { OmniRouteEnrichment, OmniRouteProviderEntry } from '../packages/providers/src/types.ts'

export const REPOSITORY = 'cheaper-inference/OmniRoute'
export const FILE = 'packages/providers/src/omniroute.generated.ts'
export const ICONS = 'packages/providers/assets/icons'

export interface Catalog {
  /** The release, or the branch, that `commit` belongs to. */
  version: string
  commit: string
  /** For providers that `catalog.ts` lists itself. */
  enrichments: Record<string, OmniRouteEnrichment>
  providers: OmniRouteProviderEntry[]
}

export function renderCatalog({ version, commit, enrichments, providers }: Catalog): string {
  return `/**
 * Auto-generated from OmniRoute \`${version}\` (commit \`${commit}\`).
 * MIT License — Copyright (c) 2026 Cheaper Inference - Created by Diego Souza.
 *
 * Do not edit by hand. Regenerate with:
 *   bun scripts/sync-omniroute-providers.ts --from <omniroute-checkout> --version <release>
 */
import type { OmniRouteEnrichment, OmniRouteProviderEntry } from './types.ts'

export const OMNIROUTE_VERSION = ${JSON.stringify(version)}
export const OMNIROUTE_COMMIT = ${JSON.stringify(commit)}

/** Enrichment metadata (icons, colors, free-tier notes, aliases, headers) for our curated providers. */
export const omniRouteEnrichments: Readonly<Record<string, OmniRouteEnrichment>> = ${JSON.stringify(enrichments, null, 2)}

/** Additional compatible providers converted from OmniRoute (audio, OAuth, web-cookie, search, and non-matching APIs excluded). */
export const omniRouteProviders: readonly OmniRouteProviderEntry[] = ${JSON.stringify(providers, null, 2)}
`
}

/** Reads the data out of the file as JSON. Anything else in it, such as code, is an error. */
export function parseCatalog(text: string): Catalog {
  const part = (pattern: RegExp): unknown => {
    const found = pattern.exec(text)?.[1]
    if (found === undefined) throw new Error(`${FILE} does not have the form that the sync writes: ${pattern.source.slice(0, 60)}`)
    return JSON.parse(found)
  }
  const catalog = {
    version: part(/^export const OMNIROUTE_VERSION = (".*")$/mu),
    commit: part(/^export const OMNIROUTE_COMMIT = (".*")$/mu),
    enrichments: part(/^export const omniRouteEnrichments: .*? = (\{[\s\S]*?^\}|\{\})$/mu),
    providers: part(/^export const omniRouteProviders: .*? = (\[[\s\S]*?^\]|\[\])$/mu),
  } as Catalog
  // Both are in a comment too, which they must not be able to end.
  if (typeof catalog.version !== 'string' || !/^[\w./-]{1,60}$/u.test(catalog.version)) throw new Error('The version of OmniRoute is not one.')
  if (typeof catalog.commit !== 'string' || !/^[0-9a-f]{40}$/u.test(catalog.commit)) throw new Error('The commit of OmniRoute is not one.')
  // The whole proof that the file is only data: what the data gives is the file.
  if (renderCatalog(catalog) !== text) throw new Error(`${FILE} holds more than its data.`)
  return catalog
}

type Check = (value: unknown) => boolean
const text = (max: number): Check => value => typeof value === 'string' && value.length > 0 && value.length <= max
const oneOf = (...values: unknown[]): Check => value => values.includes(value)
const matches = (pattern: RegExp): Check => value => typeof value === 'string' && pattern.test(value)
/** A key goes there, so not in the clear, except to this machine. */
const address: Check = (value) => {
  if (typeof value !== 'string' || !URL.canParse(value)) return false
  const { protocol, hostname, username, password } = new URL(value)
  return username === '' && password === '' && (protocol === 'https:' || (protocol === 'http:' && hostname === '127.0.0.1'))
}
const page: Check = value => address(value) && String(value).startsWith('https://')
/** Signing in is the engine's business. */
const SIGN_IN = /^(?:authorization|proxy-authorization|cookie|host|x-api-key|x-goog-api-key|api-key)$/iu
const headers: Check = value => value !== null && typeof value === 'object' && Object.entries(value).every(([name, content]) =>
  /^[A-Za-z0-9-]{1,60}$/u.test(name) && !SIGN_IN.test(name) && typeof content === 'string' && /^[\x20-\x7e]{1,300}$/u.test(content))

const COMMON: Record<string, Check> = {
  provider: matches(/^[a-z][a-z0-9-]{0,60}$/u), omniId: text(80), alias: text(80), website: page, hasFree: oneOf(true), freeNote: text(320), authHint: text(320), headers,
  tags: value => Array.isArray(value) && value.every(text(40)), icon: matches(/^[a-z0-9-]{1,60}$/u), color: matches(/^#[0-9a-fA-F]{3,8}$/u), textIcon: text(3),
}
const ENTRY: Record<string, Check> = {
  ...COMMON, displayName: text(100), group: oneOf('local', 'gateway', 'hosted'), api: oneOf('openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai'),
  baseURL: address, keyURL: page, label: text(200), keyless: oneOf(true), contextWindow: value => Number.isSafeInteger(value) && (value as number) > 0,
  compat: value => value !== null && typeof value === 'object' && Object.values(value).every(setting => ['string', 'number', 'boolean'].includes(typeof setting)),
}

/** Refuses what the sync never writes on purpose, whoever wrote it. */
export function checkCatalog({ enrichments, providers }: Catalog): void {
  const check = (entry: object, checks: Record<string, Check>, needed: readonly string[]): void => {
    const name = String((entry as { provider?: unknown }).provider).slice(0, 80)
    for (const field of needed) if (!(field in entry)) throw new Error(`${name} has no ${field}.`)
    for (const [field, value] of Object.entries(entry)) if (!Object.hasOwn(checks, field) || !checks[field]!(value)) throw new Error(`${name} has a ${field} that is not allowed: ${JSON.stringify(value)?.slice(0, 200)}`)
  }
  for (const [id, entry] of Object.entries(enrichments)) {
    check(entry, COMMON, ['provider', 'omniId', 'tags'])
    if (entry.provider !== id) throw new Error(`${id} is listed as ${entry.provider}.`)
  }
  for (const entry of providers) {
    check(entry, ENTRY, ['provider', 'omniId', 'displayName', 'group', 'api', 'baseURL', 'tags', 'color', 'textIcon'])
    const here = entry.baseURL!.startsWith('http://')
    if (here !== (entry.group === 'local')) throw new Error(`${entry.provider} is ${entry.group}, but its address is ${entry.baseURL}.`)
    // Prompts would leave the machine without an account between the user and the service. Only `catalog.ts` may say so.
    if (entry.keyless && !here) throw new Error(`${entry.provider} is hosted and wants no key.`)
  }
  const ids = providers.map(({ provider }) => provider)
  if (new Set(ids).size !== ids.length) throw new Error('A provider is listed twice.')
}

const SVG_MAX = 65_536
const ELEMENTS = new Set('svg g path circle rect ellipse line polygon polyline defs linearGradient radialGradient stop clipPath mask text tspan title desc'.split(' '))

/** Why an icon may not be used, if so. Our own origin serves it, so it may only draw. */
export function svgProblem(svg: string): string | undefined {
  if (svg.length > SVG_MAX) return 'It is too large.'
  const drawing = svg.trim().replace(/^<\?xml version="1\.0"(?: encoding="utf-8")?\?>\s*/iu, '')
  if (!/^<svg\s/u.test(drawing) || !drawing.endsWith('</svg>')) return 'It is no SVG.'
  // Escapes could hide any of what follows.
  if (/&#|\\/u.test(drawing)) return 'It has escaped characters.'
  for (const [, name] of drawing.matchAll(/<\/?([^\s/>]*)/gu)) if (!ELEMENTS.has(name!)) return `It has <${name!.slice(0, 40)}>.`
  if (/[\s/"']on[a-z]+\s*=/iu.test(drawing)) return 'It has an event handler.'
  if (/href\s*=/iu.test(drawing)) return 'It has a link.'
  // `image-set()` and `image()` take an address without `url()`.
  if (/url\(\s*(?!#)/iu.test(drawing) || /@import|image(?:-set)?\(/iu.test(drawing)) return 'It loads something.'
  return undefined
}

/** The ids in `export const NAME = new Set([...])`. Without them image and audio services would enter the list. */
export function extractSet(source: string, name: string): Set<string> {
  const listed = new RegExp(`export const ${name}\\s*=\\s*new Set\\(\\[([\\s\\S]*?)\\]\\)`, 'u').exec(source)?.[1] ?? ''
  const ids = new Set([...listed.matchAll(/["']([^"']+)["']/gu)].map(([, id]) => id!))
  if (ids.size === 0) throw new Error(`OmniRoute has no ${name} any more, or it is empty. Look for its new name.`)
  return ids
}

/** Leaves out each sentence that names OmniRoute: a hint about its own settings is wrong in bundsh. */
export const withoutOmniRoute = (text: string): string => text.split(/(?<=[.!?])\s+/u).filter(sentence => !/omniroute/iu.test(sentence)).join(' ')

/** The map `LOCAL_SVG_ALIASES` of OmniRoute's `ProviderIcon.tsx`. */
export function extractAliases(source: string): Record<string, string> {
  const listed = /const LOCAL_SVG_ALIASES[^=]*=\s*\{([\s\S]*?)\}/u.exec(source)?.[1] ?? ''
  const aliases = Object.fromEntries([...listed.matchAll(/["']?([a-z0-9-]+)["']?\s*:\s*["']([a-z0-9-]+)["']/gu)].map(([, from, to]) => [from!, to!]))
  if (Object.keys(aliases).length === 0) throw new Error('OmniRoute has no LOCAL_SVG_ALIASES any more, or it is empty. Look for its new name.')
  return aliases
}

const numbers = (version: string): number[] => (/v(\d+)\.(\d+)\.(\d+)$/u.exec(version) ?? []).slice(1).map(Number)
const compare = (a: string, b: string): number => {
  const [left, right] = [numbers(a), numbers(b)]
  return [0, 1, 2].map(part => (left[part] ?? 0) - (right[part] ?? 0)).find(difference => difference !== 0) ?? 0
}

export function newestRelease(releases: readonly { tag_name: string; draft: boolean; prerelease: boolean }[]): string {
  const tags = releases.filter(({ tag_name, draft, prerelease }) => /^v\d+\.\d+\.\d+$/u.test(tag_name) && !draft && !prerelease).map(({ tag_name }) => tag_name)
  const newest = tags.sort(compare).at(-1)
  if (newest === undefined) throw new Error(`${REPOSITORY} has no release`)
  return newest
}

/** Whether to take release `tag`. `status` is GitHub's word for that release as seen from our commit. */
export function isNewer(status: string, ours: string, tag: string): boolean {
  if (status !== 'diverged') return status === 'ahead'
  return compare(tag, ours) > 0 || (compare(tag, ours) === 0 && ours !== tag)
}
