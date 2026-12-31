/**
 * The contract one subscription sign-in flow implements, and the grant it stores.
 *
 * Two kinds of subscription provider live in this plugin. Providers the engine
 * already signs in itself (pi-ai ships their OAuth) only get a catalog row and a
 * relay to the engine's flow. Providers the engine does not know get a flow here,
 * registered on the harness authorization seam under the `bundsh-providers` scope.
 * Either way the page talks to the same three routes and shows the same warnings.
 *
 * Every flow states its terms warning itself, and every entry carries it: a
 * subscription signed in here is used outside the tool it was sold with, which
 * the provider may refuse and its terms may forbid. See `tosNote` on
 * `ProviderCatalogEntry`.
 */

import type { CredentialKey } from '@deepseek-ai/dsh-credentials'
import type { AuthorizationFlow, AuthorizationPrompt } from '@deepseek-ai/dsh-authorization'

/**
 * The credential a flow stores, after the seam's JSON round trip. Flows may add
 * their own fields beside these; nothing reads them but the flow.
 */
export interface OAuthGrant {
  /** Sent as the bearer token on every request, replaced by each refresh. */
  accessToken: string
  /** Absent on grants that never expire and cannot be renewed. */
  refreshToken?: string
  /** When `accessToken` stops working, in epoch milliseconds. A grant without it is never renewed. */
  expiresAt?: number
  /** The account the user signed in as, for the page's status line. Held only here, never logged. */
  account?: string
  /** The plan or subscription name the provider reported, for the status line. */
  plan?: string
}

/** What a flow is given to talk to the human and to store its grant. */
export interface FlowContext {
  /** Report where to go and what to do there, while it happens. */
  notify(message: string, link?: { url: string; code?: string }): void
  /** Ask for a pasted value: a callback URL, a code, a token. */
  prompt(message: string, kind: 'text' | 'secret', placeholder?: string): Promise<string>
  /** Store the grant. `run` may only return once the grant is stored. */
  commit(grant: OAuthGrant): Promise<void>
  /** Aborted when the page cancels the attempt or closes. */
  signal: AbortSignal
}

/**
 * One subscription provider's own way of signing in, refreshing, and answering.
 * `run` and `refresh` only ever talk to the provider's own hosts.
 */
export interface ProviderFlow {
  /** The sign-in itself, as the harness authorization seam expects it. */
  run(context: FlowContext): Promise<void>
  /** Exchange a still-valid grant for a newer one. Absent means the grant cannot be renewed. */
  refresh?(grant: OAuthGrant): Promise<OAuthGrant>
  /** The authorization and other functional headers one request needs, from the stored grant. */
  headers(grant: OAuthGrant): Record<string, string>
  /**
   * Turn a credential the user already has (a token pasted from the provider's
   * own CLI or keychain entry) into a grant, without running the sign-in.
   * A shape that is not acceptable rejects; nothing is guessed.
   */
  import?(value: string): Promise<OAuthGrant>
  /**
   * How many seconds before `expiresAt` the next message renews the grant. One minute by default: some tokens live
   * for only five, and a longer margin would renew them for every message.
   */
  refreshMarginSeconds?: number
}

/** One method a flow offers, as the page's picker shows it. */
export interface FlowMethod {
  readonly id: string
  readonly label: string
}

/**
 * A flow of this plugin, bound to its provider id. `flow` is what the harness
 * seam receives; the rest is what the header hook reads.
 */
export interface BoundFlow {
  readonly id: string
  /** The credential record this flow writes: `bundsh-providers/<id>`. */
  readonly key: CredentialKey
  /** What the page shows on the sign-in button. */
  readonly label: string
  readonly methods: readonly [FlowMethod, ...FlowMethod[]]
  /** Reused for tests: given a context, run the attempt. */
  run(flow: FlowContext, method: string): Promise<void>
  /** Absent when the grant cannot be renewed. */
  readonly refresh?: (grant: OAuthGrant) => Promise<OAuthGrant>
  /** The pasted-credential path, when the flow defines one. */
  import(value: string): Promise<OAuthGrant>
  /** Whether {@link import} exists, since an absent one must say so before the page offers it. */
  readonly hasImport: boolean
  headers(grant: OAuthGrant): Record<string, string>
  readonly refreshMarginSeconds: number
}

/** Build the immutable parts of a {@link BoundFlow} that every flow shares. */
export function bindFlow(
  id: string,
  label: string,
  def: ProviderFlow & { methods?: readonly FlowMethod[] },
  key: CredentialKey,
): BoundFlow {
  const methods = def.methods ?? [{ id: 'default', label: `Sign in with ${label}` }]
  return {
    id,
    key,
    label,
    methods: [methods[0]!, ...methods.slice(1)],
    async run(context, method) {
      if (def.methods !== undefined && !def.methods.some(entry => entry.id === method)) {
        throw new Error(`flow "${id}" offers no method "${method}"`)
      }
      await def.run(context)
    },
    ...(def.refresh === undefined ? {} : { refresh: (grant: OAuthGrant) => def.refresh!(grant) }),
    async import(value) {
      if (def.import === undefined) throw new Error(`"${id}" takes no pasted credential.`)
      return await def.import(value)
    },
    hasImport: def.import !== undefined,
    headers(grant) {
      return def.headers(grant)
    },
    refreshMarginSeconds: def.refreshMarginSeconds ?? 60,
  }
}

/** The authorization prompt, restated for the page. Re-exported so flows stay one import away from it. */
export type { AuthorizationFlow, AuthorizationPrompt }

/** One sign-in attempt the page is watching, with its answers wired in. */
export interface AttemptView {
  readonly id: string
  readonly key: string
  readonly label: string
  readonly methods: readonly FlowMethod[]
  readonly notices: { message: string; url?: string; code?: string }[]
  readonly prompt:
    | {
        readonly kind: 'text' | 'secret' | 'select'
        readonly message: string
        readonly placeholder?: string
        readonly options?: readonly { id: string; label: string }[]
      }
    | undefined
  readonly outcome: 'running' | 'authorized' | 'cancelled' | 'failed'
  readonly error?: string
}
