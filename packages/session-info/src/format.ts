/** How the tab writes numbers, sizes and spans of time. Pure, so that both halves and the tests can use them. */
import type { Cost } from './shared.ts'

const PLAIN = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const SHORT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const MOMENT = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' })

/** The page's words, in the language of the user. Without them, as in the tests, it is English. */
export type Words = (key: 'sizeBytes' | 'sizeKb' | 'sizeMb' | 'durMs' | 'durS' | 'durMin' | 'costUnknown' | 'costOver' | 'noTokens' | 'aboutTokens' | 'outcomeOpen' | 'outcomeClosed' | 'outcomeFailed' | 'outcomeStatusOpen' | 'unknownHost' | 'aSubagent', params?: Record<string, string | number>) => string

/** A count as people read it: 12,345. */
export function count(n: number): string {
  return PLAIN.format(n)
}

/** A count made short: 20.2K, 1.2M. */
export function compact(n: number): string {
  return SHORT.format(n)
}

/** An amount in US dollars, short: $12.34, $0.0042. */
export function dollars(usd: number): string {
  if (usd === 0) return '$0'
  if (usd < 0.0001) return '<$0.0001'
  return `$${new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: usd < 1 ? 4 : 2 }).format(usd)}`
}

/** What `calls` calls cost, never as if it were known when it is not. `~` because it is counted from a list, not from a bill. */
export function costText(cost: Cost, calls: number, tr?: Words): string {
  if (calls === 0) return '—'
  if (cost.unknown >= calls) return tr?.('costUnknown') ?? 'Unknown'
  const known = dollars(cost.usd)
  return cost.unknown > 0 ? tr?.('costOver', { cost: known }) ?? `over ~${known}` : `~${known}`
}

/** A size in bytes, in the unit that fits it: 840 bytes, 12.5 KB, 1.2 MB. */
export function bytes(n: number, tr?: Words): string {
  const [key, size, unit] = n < 1024 ? ['sizeBytes', PLAIN.format(n), 'bytes'] as const
    : n < 1024 * 1024 ? ['sizeKb', SHORT.format(n / 1024), 'KB'] as const : ['sizeMb', SHORT.format(n / (1024 * 1024)), 'MB'] as const
  return tr?.(key, { size }) ?? `${size} ${unit}`
}

/** A span of milliseconds: 840 ms, 2.4 s, 3 min 12 s. */
export function duration(ms: number, tr?: Words): string {
  // Rounded before the unit is chosen, or 119.6 s would read "1 min 60 s".
  if (Math.round(ms) < 1000) return tr?.('durMs', { count: Math.round(ms) }) ?? `${Math.round(ms)} ms`
  const tenths = Math.round(ms / 100)
  if (tenths < 600) return tr?.('durS', { count: tenths / 10 }) ?? `${tenths / 10} s`
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return tr?.('durMin', { minutes, seconds: seconds % 60 }) ?? `${minutes} min ${seconds % 60} s`
}

/** A time of day to the second: 23:15:13. */
export function clock(at: number): string {
  return CLOCK.format(at)
}

/** A moment with its date. */
export function moment(at: number): string {
  return MOMENT.format(at)
}

/** About how many tokens `chars` characters are: four a token, as the engine itself estimates text. */
export function estimate(chars: number, tr?: Words): string {
  const tokens = Math.ceil(chars / 4)
  return tokens === 0 ? tr?.('noTokens') ?? '0 tokens' : tr?.('aboutTokens', { count: compact(tokens) }) ?? `~${compact(tokens)} tokens`
}

/** A share of a whole in percent, and nothing when the whole is empty. */
export function percent(part: number, whole: number): string {
  return whole <= 0 ? '—' : `${Math.round((part / whole) * 100)}%`
}

/** Deeper than any real body. Each level makes every line longer, so a hostile one could fill the memory. */
const MAX_DEPTH = 100

/** JSON with line breaks. Every value stays as it was written: parsing would round a long number and drop a name that is there twice. */
export function indented(text: string): string {
  if (!/^\s*[[{]/u.test(text)) return text
  try { JSON.parse(text) } catch { return text }
  let out = ''
  let depth = 0
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (/\s/u.test(char)) continue
    if (char === '"') {
      const start = at
      for (at++; text[at] !== '"'; at++) if (text[at] === '\\') at++
      out += text.slice(start, at + 1)
    } else if (char === '{' || char === '[') {
      if (++depth > MAX_DEPTH) return text
      out += char
      // An empty one stays on its line.
      while (/\s/u.test(text[at + 1]!)) at++
      if (text[at + 1] === '}' || text[at + 1] === ']') {
        out += text[++at]!
        depth--
      } else out += `\n${'  '.repeat(depth)}`
    } else if (char === '}' || char === ']') out += `\n${'  '.repeat(--depth)}${char}`
    else if (char === ',') out += `,\n${'  '.repeat(depth)}`
    else out += char === ':' ? ': ' : char
  }
  return out
}
