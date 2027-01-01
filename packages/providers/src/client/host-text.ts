/** The catalog and the sign-in routes write English, and do not know the language of the page. Only for showing their words. */
import { splitLabelChips } from './filter.ts'
import { en, type Key, type Translate } from './locales.ts'

/** `{url}` is one word. Any other placeholder can be more. */
const TEMPLATES: { key: Key; names: string[]; pattern: RegExp }[] = []
const EXACT = new Map<string, Key>()
for (const [key, text] of Object.entries(en) as [Key, string][]) {
  if (!/^(?:hint|import|chip|notice|failure)\./u.test(key)) continue
  const parts = text.split(/\{(\w+)\}/u)
  const names = parts.filter((_, index) => index % 2 === 1)
  if (names.length === 0) {
    EXACT.set(text, key)
    continue
  }
  const pattern = parts.map((part, index) => index % 2 === 0 ? part.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&') : part === 'url' ? '(\\S+)' : '(.+)').join('')
  TEMPLATES.push({ key, names, pattern: new RegExp(`^${pattern}$`, 'u') })
}

/** A text that the dictionary does not know, such as one that a catalog sync changed, stays in English. */
export function hostText(text: string, tr: Translate): string {
  const exact = EXACT.get(text)
  if (exact !== undefined) return tr(exact)
  for (const { key, names, pattern } of TEMPLATES) {
    const found = pattern.exec(text)
    if (found !== null) return tr(key, Object.fromEntries(names.map((name, index) => [name, found[index + 1]!])))
  }
  return text
}

/** The user accepts this text, so a translation counts only while it is of exactly what the catalog says. */
export function termsText(provider: string, note: string, tr: Translate): string {
  const key = `tos.${provider}`
  return Object.hasOwn(en, key) && en[key as Key] === note ? tr(key as Key) : note
}

/** A label is a list, such as `China-based company, prompts may be logged`. */
export const labelText = (label: string, tr: Translate): string => splitLabelChips(label).map(chip => hostText(chip, tr)).join(', ')
