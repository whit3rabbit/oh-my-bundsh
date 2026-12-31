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
  /** Icon slug matching `<icon>.svg` in `packages/providers/assets/icons` or `assets/subscription-icons`, if there is one. */
  icon?: string
  /** Accent hex color for monogram fallback badge and subtle card styling. */
  color: string
  /** Short 1-3 character text monogram shown when no SVG icon is available. */
  textIcon: string
  /** True when the entry is part of our curated base list in `catalog.ts` (shown first in its group). */
  curated?: boolean
  /**
   * Present on a provider that signs in with a subscription. The sign-in runs on
   * the harness authorization seam — by the engine for a provider whose OAuth it
   * ships, or by this plugin's own flow module — and `tosNote` is shown, and must
   * be accepted, before any sign-in starts.
   */
  oauth?: OAuthEntryConfig
}

/** How a subscription sign-in runs, and what the user accepts by starting one. */
export interface OAuthEntryConfig {
  /** `engine`: the engine runs the flow (pi-ai ships the provider's OAuth). `plugin`: this plugin owns the flow. */
  readonly kind: 'engine' | 'plugin'
  /** For `kind: 'engine'`, the engine's record address for the flow, such as `llm-pi-ai/openai-codex`. */
  readonly engineKey?: string
  /** The provider takes an API key too, so the form keeps its key field beside the sign-in. */
  readonly besideKey?: true
  /**
   * What using this subscription outside the tool it was sold with may mean:
   * which terms govern it and what the provider may do. Shown before sign-in and
   * mandatory to accept; nothing rewrites the user's messages to dodge it.
   */
  readonly tosNote: string
  /**
   * What to paste under "Use a saved credential", when the flow takes one: where
   * a token of this provider already lives, such as in the CLI's own settings or
   * a keychain entry the user can copy from. bundsh reads no other program's
   * keychain itself, so the page asks for a paste instead. Without it the page
   * offers no paste.
   */
  readonly importHint?: string
  /**
   * The models the endpoint serves, from the provider's own catalog. The page
   * offers these instead of fetching them, because a fetch would carry no
   * working credential for the endpoint to accept.
   */
  readonly models?: readonly OAuthEntryModel[]
}

/** One model of a subscription endpoint, as the page's model editor shows it. */
export interface OAuthEntryModel {
  readonly id: string
  readonly name?: string
  readonly contextWindow?: number
  readonly maxTokens?: number
  /** `['text']` or `['text', 'image']`. */
  readonly input?: readonly string[]
  /** `false` for a model that cannot reason, or the offered efforts and their wire spellings. */
  readonly reasoningEfforts?: false | Readonly<Record<string, string | null>>
}

/** Raw enrichment record generated from OmniRoute. */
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

/** Raw new provider entry generated from OmniRoute. */
export interface OmniRouteProviderEntry extends ProviderCatalogEntry {
  /** Original OmniRoute provider id. */
  omniId: string
}
