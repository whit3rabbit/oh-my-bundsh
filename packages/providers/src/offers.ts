/**
 * The providers the Models page lists, derived from `catalog.ts`. Names, addresses and key pages come from
 * oh-my-pi's provider catalog and OmniRoute, except where README.md says otherwise.
 * After a change, run `bun scripts/check-providers.ts`.
 */
import { catalog } from './catalog.ts'
import type { Offer } from './types.ts'

export type { Offer }

function toOffer(entry: (typeof catalog)[number]): Offer {
  return {
    provider: entry.provider,
    displayName: entry.displayName,
    group: entry.group,
    ...(entry.api !== undefined ? { api: entry.api } : {}),
    ...(entry.baseURL !== undefined ? { baseURL: entry.baseURL } : {}),
    ...(entry.keyURL !== undefined ? { keyURL: entry.keyURL } : {}),
    ...(entry.keyless !== undefined ? { keyless: entry.keyless } : {}),
    ...(entry.label !== undefined ? { label: entry.label } : {}),
    ...(entry.compat !== undefined ? { compat: entry.compat } : {}),
    ...(entry.contextWindow !== undefined ? { contextWindow: entry.contextWindow } : {}),
  }
}

/**
 * Without the subscriptions that this plugin signs in to: the Models page knows only keys, and one that is saved there
 * for them is never sent.
 */
export const offers: readonly Offer[] = catalog.filter(entry => entry.oauth?.kind !== 'plugin').map(toOffer)
