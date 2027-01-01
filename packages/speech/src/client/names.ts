/** Languages and their names in the language of the page. */
import { modelOf, MODELS } from '../shared.ts'
import type { Snapshot } from './store.ts'

/** Chrome has no name for these, so they stand there in their own language. */
const OWN: Readonly<Record<string, string>> = { ba: 'Башҡортса' }

export function namesIn(locale: string): (tag: string) => string {
  const names = new Intl.DisplayNames([locale, 'en'], { type: 'language' })
  return (tag) => {
    const known = names.of(tag)
    const name = known === undefined || known === tag ? OWN[tag] ?? tag : known
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
  }
}

/** All languages that there is a model for, in the order of their names. */
export function languages(nameOf: (tag: string) => string, locale: string): string[] {
  const order = new Intl.Collator([locale, 'en']).compare
  return Object.values(MODELS).flatMap(model => Object.keys(model.languages)).sort((a, b) => order(nameOf(a), nameOf(b)))
}

export const isInstalled = ({ state }: Snapshot, tag: string): boolean => (state?.models[modelOf(tag) ?? '']?.state ?? 'missing') !== 'missing'
