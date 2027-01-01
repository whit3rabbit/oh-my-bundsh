/** What the plugin's half in the engine says about an error or unreadable file. It writes English, and does not know the language of the page. */
import { en, type Key, type Say } from './locales.ts'

const TEXTS = (Object.entries(en) as [Key, string][]).filter(([key]) => key.startsWith('host.')).map(([key, text]) => {
  const parts = text.split(/\{(\w+)\}/u)
  const names = parts.filter((_, index) => index % 2 === 1)
  const pattern = parts.map((part, index) => index % 2 === 1 ? '(.+?)' : part.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('')
  return { key, names, pattern: new RegExp(`^${pattern}$`, 'u') }
})

/** The text in the language of the page. Nested reasons such as `{secret}` or `{problem}` are translated too; anything unknown stays as it came. */
export function hostText(text: string, tr: Say): string {
  for (const { key, names, pattern } of TEXTS) {
    const found = pattern.exec(text)
    if (found !== null) return tr(key, Object.fromEntries(names.map((name, index) => [name, hostText(found[index + 1]!, tr)])))
  }
  return text
}
