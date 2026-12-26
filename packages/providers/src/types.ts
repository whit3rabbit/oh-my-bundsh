/** Shared types for `@bundsh/providers`: the engine's `Offer` shape and rich catalog metadata for the Providers UI. */

export type ProviderApi = 'openai-completions' | 'openai-responses' | 'anthropic-messages' | 'google-generative-ai'

export type ProviderGroup = 'local' | 'gateway' | 'hosted'

/** A choice on the engine's Models page. The engine's `llm-pi-ai` README describes the fields. */
export interface Offer {
  provider: string
  displayName: string
  group: ProviderGroup
  /** Without `api` and `baseURL`, the engine ships the provider under this id, with its models. */
  api?: ProviderApi
  baseURL?: string
  keyURL?: string
  keyless?: boolean
  label?: string
  compat?: Record<string, string | number | boolean>
  contextWindow?: number
}

/** Full provider metadata served to the searchable Providers settings page. */
export interface ProviderCatalogEntry extends Offer {
  /** Whether the engine ships this provider's model catalog (and default endpoint/protocol). */
  shipped?: boolean
  /** Public website for the provider (clean https:// URL, no affiliate params). */
  website?: string
  /** Functional static headers required by this provider (no proxy/spoofing headers). */
  headers?: Readonly<Record<string, string>>
  /** Short alias from OmniRoute, searchable in the UI. */
  alias?: string
  /** Whether OmniRoute lists a free tier / free models for this provider. */
  hasFree?: boolean
  /** Short note describing free-tier limits/caveats. */
  freeNote?: string
  /** Setup hint for obtaining/using credentials. */
  authHint?: string
  /** Filterable/searchable tags (e.g. `local`, `free`, `gateway`, `hosted`, `china`, `anthropic`, `responses`, `gemini`, `unofficial`). */
  tags: readonly string[]
  /** Icon slug matching `packages/providers/assets/icons/<icon>.svg`, if vendored. */
  icon?: string
  /** Accent hex color for monogram fallback badge and subtle card styling. */
  color: string
  /** Short 1-3 character text monogram shown when no SVG icon is available. */
  textIcon: string
  /** True when the entry is part of our curated base list in `catalog.ts` (shown first in its group). */
  curated?: boolean
}

/** Raw enrichment record generated from OmniRoute `release/v3.8.57`. */
export interface OmniRouteEnrichment {
  /** Canonical `@bundsh/providers` id that this OmniRoute entry maps onto. */
  provider: string
  /** Original OmniRoute provider id. */
  omniId: string
  alias?: string
  website?: string
  hasFree?: boolean
  freeNote?: string
  authHint?: string
  headers?: Readonly<Record<string, string>>
  tags: readonly string[]
  icon?: string
  color?: string
  textIcon?: string
}

/** Raw new provider entry generated from OmniRoute `release/v3.8.57`. */
export interface OmniRouteProviderEntry extends ProviderCatalogEntry {
  /** Original OmniRoute provider id. */
  omniId: string
}
