/** What the settings page does to the routes. Every function returns new ones and leaves its input alone. */
import { LEVELS, keyOf, type Level, type Route, type Target } from './shared.ts'

/** A name that sessions keep, so it must not change with the name that people see. */
function idFor(name: string, routes: readonly Route[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'route'
  const taken = new Set(routes.map(({ id }) => id))
  let id = base
  for (let next = 2; taken.has(id); next++) id = `${base}-${next}`
  return id
}

export function addRoute(routes: readonly Route[], name: string): Route[] {
  return [...routes, { id: idFor(name, routes), name: name.trim(), simple: [], normal: [], hard: [] }]
}

export const editRoute = (routes: readonly Route[], id: string, change: Partial<Omit<Route, 'id'>>): Route[] =>
  routes.map(route => route.id === id ? { ...route, ...change } : route)

/** Swaps an entry with the one before (-1) or after it (1). */
export function move<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const next = [...list]
  const [from, to] = [list[index], list[index + by]]
  if (from === undefined || to === undefined) return next
  next[index] = to
  next[index + by] = from
  return next
}

/** Undefined takes the model's own default. */
export const withEffort = ({ provider, model }: Target, effort: string | undefined): Target =>
  ({ provider, model, ...(effort === undefined ? {} : { reasoningEffort: effort }) })

export const targetsOfRoute = (route: Route): Target[] =>
  [...new Map(LEVELS.flatMap((level: Level) => route[level]).map(target => [keyOf(target), target])).values()]
