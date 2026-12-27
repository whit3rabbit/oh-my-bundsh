/** What both halves know: the settings, and the status that the host sends to the browser. */

/** The settings namespace. It is the id of the bundle row. */
export const ROUTER_NS = 'bundsh-router'
/** The provider that routes belong to in the model menu. */
export const ROUTER_PROVIDER = 'bundsh-router'
export const STATUS_ROUTE = '/api/bundsh-router/status'
export const WINDOWS_ROUTE = '/api/bundsh-router/windows'

/** From least to most demanding. */
export const LEVELS = ['simple', 'normal', 'hard'] as const
export type Level = typeof LEVELS[number]

export interface Target {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

export type Route = { readonly id: string; readonly name: string } & Readonly<Record<Level, readonly Target[]>>

/** Which model really answers in a session. It never holds any text of a message. */
export interface RouteStatus {
  readonly route: string
  readonly provider: string
  readonly model: string
  readonly name: string
  readonly level: Level
  /** Why this level, and which models failed before this one. */
  readonly reasons: readonly string[]
  readonly failed: readonly { readonly name: string; readonly why: string }[]
  /** The last switch that left a provider's prompt cache behind. `id` grows, so that each is shown once. */
  readonly cacheLost?: { readonly id: number; readonly from: string; readonly tokens: number }
}

/** One text for each model, whatever characters the two names hold. */
export const keyOf = ({ provider, model }: Pick<Target, 'provider' | 'model'>): string => JSON.stringify([provider, model])

const targetsOf = (value: unknown): Target[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.flatMap((entry: Partial<Target> | null) => {
    const provider = entry?.provider?.trim()
    const model = entry?.model?.trim()
    // A route inside a route could call itself without end.
    if (!provider || !model || provider === ROUTER_PROVIDER || seen.has(keyOf({ provider, model }))) return []
    seen.add(keyOf({ provider, model }))
    const effort = entry?.reasoningEffort?.trim()
    return [{ provider, model, ...(effort ? { reasoningEffort: effort } : {}) }]
  })
}

/** The routes in settings that a person may have edited by hand, with those that have no model yet. */
export function parseRoutes(value: unknown): Route[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.flatMap((entry: Partial<Route> | null) => {
    const id = entry?.id?.trim()
    if (!id || seen.has(id)) return []
    seen.add(id)
    return [{
      id, name: entry?.name?.trim() || id,
      simple: targetsOf(entry?.simple), normal: targetsOf(entry?.normal), hard: targetsOf(entry?.hard),
    }]
  })
}

/** The routes that can answer. */
export const readRoutes = (value: unknown): Route[] => parseRoutes(value).filter(route => LEVELS.some(level => route[level].length > 0))
