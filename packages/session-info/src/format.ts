/** How the tab writes numbers, sizes and spans of time. Pure, so that both halves and the tests can use them. */
import type { Cost } from './shared.ts'

const PLAIN = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const SHORT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const MOMENT = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' })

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
export function costText(cost: Cost, calls: number): string {
  if (calls === 0) return '—'
  if (cost.unknown >= calls) return 'Unknown'
  return `${cost.unknown > 0 ? 'over ' : ''}~${dollars(cost.usd)}`
}

/** A size in bytes, in the unit that fits it: 840 bytes, 12.5 KB, 1.2 MB. */
export function bytes(n: number): string {
  if (n < 1024) return `${PLAIN.format(n)} bytes`
  if (n < 1024 * 1024) return `${SHORT.format(n / 1024)} KB`
  return `${SHORT.format(n / (1024 * 1024))} MB`
}

/** A span of milliseconds: 840 ms, 2.4 s, 3 min 12 s. */
export function duration(ms: number): string {
  // Rounded before the unit is chosen, or 119.6 s would read "1 min 60 s".
  if (Math.round(ms) < 1000) return `${Math.round(ms)} ms`
  const tenths = Math.round(ms / 100)
  if (tenths < 600) return `${tenths / 10} s`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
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
export function estimate(chars: number): string {
  const tokens = Math.ceil(chars / 4)
  return tokens === 0 ? '0 tokens' : `~${compact(tokens)} tokens`
}

/** A share of a whole in percent, and nothing when the whole is empty. */
export function percent(part: number, whole: number): string {
  return whole <= 0 ? '—' : `${Math.round((part / whole) * 100)}%`
}
