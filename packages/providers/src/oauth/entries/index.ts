/**
 * The catalog rows for subscription providers this plugin runs the sign-in of.
 * One file per provider under `entries/` keeps the per-provider work merge-safe:
 * a row states its wire protocol, its endpoint, its models, and, mandatory,
 * the terms warning the page shows before a sign-in starts.
 *
 * The providers whose OAuth the engine itself ships are not rows here: they are
 * `shipped` rows of `catalog.ts`, because the engine already has their models.
 */

import type { ProviderCatalogEntry } from '../../types.ts'
import { engineOAuthEntries } from './engine-native.ts'
import cline from './cline.ts'
import infCodeEntry from './inf-code.ts'
import kilocode from './kilocode.ts'
import minimaxCodeEntry from './minimax-code.ts'
import mistralVibeEntry from './mistral-vibe.ts'
import openferenceEntry from './openference.ts'

/** The rows, one line per provider, in display order. A new flow file adds its line here. */
const rows: readonly ProviderCatalogEntry[] = [
  minimaxCodeEntry,
  kilocode,
  cline,
  mistralVibeEntry,
  openferenceEntry,
  infCodeEntry,
]

/** The subscription rows, appended after the curated list of `catalog.ts`. */
export const oauthEntries: readonly ProviderCatalogEntry[] = [...engineOAuthEntries, ...rows]

/** The hybrid enrichments `catalog.ts` merges into curated rows that already exist. */
export { engineOAuthEnrichment } from './engine-native.ts'
