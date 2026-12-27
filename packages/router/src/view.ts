/** The words that the label and the page show. */
import { keyOf, type Level, type Route, type RouteStatus, type Target } from './shared.ts'
import { targetsOfRoute } from './edit.ts'

export const LEVEL_NAMES: Record<Level, string> = { simple: 'Simple', normal: 'Normal', hard: 'Hard' }

export function formatTokens(tokens: number): string {
  if (tokens < 1_000) return String(tokens)
  // 999,600 would otherwise read as 1000K.
  if (tokens < 999_500) return `${Math.round(tokens / 1_000)}K`
  return `${Number((tokens / 1_000_000).toFixed(1))}M`
}

/** Why this model answers. */
export function explain({ level, reasons, failed }: RouteStatus): string {
  const why = reasons.length === 0 ? `${LEVEL_NAMES[level]} message` : `${LEVEL_NAMES[level]}: ${reasons.join(', ')}`
  return [why, ...failed.map(({ name, why: reason }) => `${name} failed: ${reason}`)].join('. ')
}

export function explainCacheLost({ name, cacheLost }: RouteStatus): string | undefined {
  if (cacheLost === undefined) return undefined
  return `Switched from ${cacheLost.from} to ${name}. About ${formatTokens(cacheLost.tokens)} cached tokens had to be sent again at full price.`
}

/** Set when some models of a route hold less than half of what the largest one does. */
export function explainWindows(route: Route, windows: Readonly<Record<string, number>>, nameOf: (target: Target) => string): string | undefined {
  const known = targetsOfRoute(route)
    .flatMap(target => windows[keyOf(target)] === undefined ? [] : [{ name: nameOf(target), size: windows[keyOf(target)]! }])
    .sort((a, b) => a.size - b.size)
  const [smallest, largest] = [known[0], known.at(-1)]
  if (smallest === undefined || largest === undefined || smallest.size * 2 > largest.size) return undefined
  return `${smallest.name} holds ${formatTokens(smallest.size)} tokens and ${largest.name} ${formatTokens(largest.size)}. A long conversation goes only to models that can hold it.`
}
