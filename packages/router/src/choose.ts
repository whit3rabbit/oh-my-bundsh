/** Which models to try for a request, and in which order. Pure, so that the rules can be tested without an engine. */
import { LEVELS, keyOf, type Level, type Route, type Target } from './shared.ts'

/** Easier messages in a row before a session goes down a level. Each switch costs the prompt cache. */
export const EASIER_MESSAGES = 3

const rank = (level: Level): number => LEVELS.indexOf(level)

/** Up at once, because a weak model on hard work wastes a turn. Down only when the work has clearly become easier. */
export function nextLevel(held: { level: Level; easier: number } | undefined, asked: Level | undefined): { level: Level; easier: number } {
  if (held === undefined) return { level: asked ?? 'normal', easier: 0 }
  // Not `held` itself: the caller's also names the last message and its model, which end with that message.
  if (asked === undefined) return { level: held.level, easier: held.easier }
  if (rank(asked) >= rank(held.level)) return { level: asked, easier: 0 }
  const easier = held.easier + 1
  return easier >= EASIER_MESSAGES ? { level: asked, easier: 0 } : { level: held.level, easier }
}

/** Every model of the route, once: the level itself, then harder ones, then easier ones. */
export function targetsFor(route: Route, level: Level): Target[] {
  const at = rank(level)
  const seen = new Set<string>()
  return [...LEVELS.slice(at), ...LEVELS.slice(0, at).reverse()]
    .flatMap(name => route[name])
    .filter(target => !seen.has(keyOf(target)) && seen.add(keyOf(target)))
}

export interface Need {
  /** The model that already works on this message. It keeps the turn, and with it the prompt cache. */
  readonly held?: string | undefined
  readonly tokens: number
  readonly images: boolean
  readonly window: (target: Target) => number | undefined
  /** Undefined when the provider does not say. */
  readonly seesImages: (target: Target) => boolean | undefined
  readonly cooling: (target: Target) => boolean
}

/**
 * Order the models for one request. One that is too small is left out if another one fits. One that failed a moment ago
 * goes to the end instead of away: when all have failed, trying again beats giving up.
 */
export function order(targets: readonly Target[], need: Need): Target[] {
  // The count of tokens is an estimate, and the answer needs room too.
  const fits = targets.filter(target => need.tokens <= (need.window(target) ?? Number.POSITIVE_INFINITY) * 0.9)
  const cost = (target: Target): number =>
    (need.cooling(target) ? 4 : 0) + (need.images && need.seesImages(target) === false ? 2 : 0) + (keyOf(target) === need.held ? 0 : 1)
  // Array sorting is stable, so the user's order decides between equals.
  return [...(fits.length > 0 ? fits : targets)].sort((a, b) => cost(a) - cost(b))
}
