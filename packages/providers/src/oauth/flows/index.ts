/**
 * The plugin's own subscription flows, one module per provider under `flows/`.
 *
 * A flow file states how to sign in, how to renew, and which headers one request
 * needs. Nothing here runs at startup: `run` only ever executes while an attempt
 * from the Providers page is live, and `refresh` only when the user sends a message. Flow files port the OAuth mechanics of their
 * provider; they never alter message content, never forge a client identity the
 * protocol does not demand, and never obfuscate what the user wrote.
 */

import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { bindFlow, type BoundFlow, type FlowMethod, type ProviderFlow } from '../types.ts'
import { GRANT_SCOPE } from '../grants.ts'
import cline from './cline.ts'
import infCode from './inf-code.ts'
import kilocode from './kilocode.ts'
import minimaxCodeFlow from './minimax-code.ts'
import openference from './openference.ts'
import mistralVibe from './mistral-vibe.ts'

/** One flow module as a flow file exports it. */
export interface FlowDef extends ProviderFlow {
  /** The provider id of the catalog row this flow belongs to. */
  readonly id: string
  /** What the page shows on the sign-in button; defaults to `Sign in with <displayName>`. */
  readonly displayName?: string
  /** Extra methods beside the default one, when a provider signs in more than one way. */
  readonly methods?: readonly FlowMethod[]
}

/** The flow files, in the order the settings page lists them. One line per provider. */
const defs: readonly FlowDef[] = [
  minimaxCodeFlow,
  kilocode,
  cline,
  mistralVibe,
  openference,
  infCode,
]

/** The bound flows by provider id, ready for the seam and the header hook. */
export function boundFlows(): ReadonlyMap<string, BoundFlow> {
  const map = new Map<string, BoundFlow>()
  for (const def of defs) {
    const label = def.displayName ?? def.id
    map.set(def.id, bindFlow(def.id, label, def, credentialKey(GRANT_SCOPE, def.id)))
  }
  return map
}
