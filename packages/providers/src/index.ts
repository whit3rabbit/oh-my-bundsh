/** Puts the providers of `offers.ts` on the Models page. Nothing is contacted: the user picks one, and the page fills in its form. */
import type { Context } from '@deepseek-ai/cordis'
import { offers, type Offer } from './offers.ts'

export const name = 'bundsh-providers'

export const inject = ['piAiProviders']

export function apply(ctx: Context): void {
  // Engines before the one that added `offer` have the service without it. Their Models page has no list to add to.
  const { piAiProviders } = ctx as Context & { piAiProviders: { offer?(offers: readonly Offer[]): () => void } }
  piAiProviders.offer?.(offers)
}
