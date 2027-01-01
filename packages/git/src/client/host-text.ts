/** What `shared.ts` says about a wrong value. The engine half answers with the same words, so they are written in English. */
import { en, type Key, type Translate } from './locales.ts'

const TEXTS = (Object.entries(en) as [Key, string][]).filter(([key]) => key.startsWith('host.')).map(([key, text]) => {
  const parts = text.split(/\{(\w+)\}/u)
  const names = parts.filter((_, index) => index % 2 === 1)
  const pattern = parts.map((part, index) => index % 2 === 1 ? '(.+)' : part.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('')
  return { key, names, pattern: new RegExp(`^${pattern}$`, 'u') }
})

/** The text in the language of the page. One that is not in the dictionary stays as it came. Only for showing it. */
export function hostText(text: string, tr: Translate): string {
  for (const { key, names, pattern } of TEXTS) {
    const found = pattern.exec(text)
    if (found !== null) return tr(key, Object.fromEntries(names.map((name, index) => [name, found[index + 1]!])))
  }
  return text
}
