/** What the plugin's half in the engine says about its state. It writes English, and does not know the language of the page. */
import { en, type Key } from './locales.ts'

type Translate = (key: Key, params?: Record<string, string | number>) => string

const TEXTS = (Object.entries(en) as [Key, string][]).filter(([key]) => /^(?:host\.|address(?:Incomplete|Password|Https)$)/u.test(key)).map(([key, text]) => {
  const parts = text.split(/\{(\w+)\}/u)
  const pattern = parts.map((part, index) => index % 2 === 1 ? '(.+?)' : part.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('')
  return { key, names: parts.filter((_, index) => index % 2 === 1), pattern: new RegExp(`^${pattern}$`, 'u') }
})

/** The reason or model inside a sentence is a text of its own. One that is not in the dictionary stays as it came. */
export function hostText(text: string, tr: Translate): string {
  for (const { key, names, pattern } of TEXTS) {
    const found = pattern.exec(text)
    if (found !== null) return tr(key, Object.fromEntries(names.map((name, index) => [name, hostText(found[index + 1]!, tr)])))
  }
  return text
}
