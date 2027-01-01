/** The words that the label and the page show. */
import { keyOf, type Level, type Route, type RouteStatus, type Target } from './shared.ts'
import { targetsOfRoute } from './edit.ts'
import { en, type Key, type Translate } from './client/locales.ts'

const LEVELS: Record<Level, { name: Key; message: Key }> = {
  simple: { name: 'levelSimple', message: 'messageSimple' },
  normal: { name: 'levelNormal', message: 'messageNormal' },
  hard: { name: 'levelHard', message: 'messageHard' },
}

/** The engine half does not know the language of the page. What it took from the user's message, or a code, stays as it came. */
const HOST_TEXTS = new Map((Object.entries(en) as [Key, string][]).flatMap(([key, text]) => key.startsWith('host.') ? [[text, key] as const] : []))
function hostText(text: string, tr: Translate): string {
  const key = HOST_TEXTS.get(text)
  return key === undefined ? text : tr(key)
}

export function formatTokens(tokens: number): string {
  if (tokens < 1_000) return String(tokens)
  // 999,600 would otherwise read as 1000K.
  if (tokens < 999_500) return `${Math.round(tokens / 1_000)}K`
  return `${Number((tokens / 1_000_000).toFixed(1))}M`
}

/** Why this model answers. */
export function explain({ level, reasons, failed }: RouteStatus, tr: Translate): string {
  const { name: levelName, message } = LEVELS[level]
  const why = reasons.length === 0 ? tr(message) : tr('levelBecause', { level: tr(levelName), reasons: reasons.map(reason => hostText(reason, tr)).join(', ') })
  return failed.reduce((first, { name, why: reason }) => tr('twoSentences', { first, second: tr('modelFailed', { name, reason: hostText(reason, tr) }) }), why)
}

export function explainCacheLost({ name, cacheLost }: RouteStatus, tr: Translate): string | undefined {
  if (cacheLost === undefined) return undefined
  return tr('cacheLost', { from: cacheLost.from, name, tokens: formatTokens(cacheLost.tokens) })
}

/** Set when some models of a route hold less than half of what the largest one does. */
export function explainWindows(route: Route, windows: Readonly<Record<string, number>>, nameOf: (target: Target) => string, tr: Translate): string | undefined {
  const known = targetsOfRoute(route)
    .flatMap(target => windows[keyOf(target)] === undefined ? [] : [{ name: nameOf(target), size: windows[keyOf(target)]! }])
    .sort((a, b) => a.size - b.size)
  const [smallest, largest] = [known[0], known.at(-1)]
  if (smallest === undefined || largest === undefined || smallest.size * 2 > largest.size) return undefined
  return tr('windowsNote', { small: smallest.name, smallSize: formatTokens(smallest.size), large: largest.name, largeSize: formatTokens(largest.size) })
}
