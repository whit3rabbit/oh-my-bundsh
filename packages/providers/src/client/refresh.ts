/**
 * Compares a provider's saved models with the ones its server lists, and applies what the user ticked.
 * Kept free of React/DOM/Node imports so unit tests can exercise every rule directly.
 */
import type { DiscoveredModel, SettingsNamespaceView, SettingsPathOp } from './dsh-types.ts'
import type { AboutModels } from './model-list.ts'
import { asObject, compatFor, modelFromListing, normalizeBaseURL, type EditableModel } from './filter.ts'

/** Shown where a provider has no Refresh button. */
export const ENGINE_LIST_NOTE = 'Updated with the engine'
export const OUR_LIST_NOTE = 'Updated with bundsh'

/** How many servers `Refresh all` asks at a time. */
export const REFRESH_LIMIT = 4

export type LimitField = 'contextWindow' | 'maxTokens'

export interface LimitChange {
  readonly id: string
  readonly field: LimitField
  readonly saved: number | undefined
  readonly served: number
}

export interface ModelDiff {
  readonly added: readonly EditableModel[]
  readonly changed: readonly LimitChange[]
  readonly missing: readonly EditableModel[]
}

export type RefreshAnswer =
  | { readonly served: readonly DiscoveredModel[] }
  | { readonly error: string }

/** The user's own list, or else the one of the deployment. Undefined when the provider is not saved. */
export function savedModels(row: SettingsNamespaceView | undefined, provider: string): EditableModel[] | undefined {
  const profileIn = (layer: unknown) => asObject(asObject(asObject(layer)?.providers)?.[provider])
  const profile = profileIn(row?.value)
  if (!profile) return undefined
  const models = profileIn(row?.user)?.models ?? profile.models
  if (!Array.isArray(models)) return []
  return models.filter((item): item is EditableModel => {
    const id = asObject(item)?.id
    return typeof id === 'string' && id.length > 0
  })
}

/** The engine answers for a provider it ships from its own list, so asking would only compare the engine with itself. */
export function canRefresh(provider: { readonly declared?: boolean; readonly liveListing?: boolean }): boolean {
  return provider.declared !== false || provider.liveListing === true
}

/** Names the saved provider, so that the engine adds its stored key and headers, which this page never sees. */
export function discoveryRequest(provider: { readonly id: string; readonly api?: string; readonly baseURL: string }): Record<string, unknown> {
  const { id, api, baseURL } = provider
  return {
    provider: id,
    ...(baseURL ? { baseURL: normalizeBaseURL(api ?? '', baseURL) } : {}),
    ...(api ? { api } : {}),
  }
}

const NO_CHANGES: ModelDiff = { added: [], changed: [], missing: [] }

/** How a new model is completed, so that it is saved as the form would save it. */
export interface NewModelRules {
  /** For a context that is neither stated nor known. */
  readonly contextFallback: number | undefined
  /** See `servesInFull()`. */
  readonly known?: boolean
  /** Undefined for a provider the engine ships, whose requests the engine shapes itself. */
  readonly api?: string
  /** What the shared list says about the listed models. */
  readonly about?: AboutModels
}

function newModel(listed: DiscoveredModel, { contextFallback, known, api, about }: NewModelRules): EditableModel {
  const model = modelFromListing(listed, contextFallback, known, about)
  const compat = api === undefined ? undefined : compatFor(model, api, about)
  return compat ? { ...model, compat } : model
}

/** An empty reply says more about the server than about its models, so it changes nothing. */
export function diffModels(
  saved: readonly EditableModel[],
  served: readonly DiscoveredModel[],
  rules: NewModelRules,
): ModelDiff {
  if (served.length === 0) return NO_CHANGES
  const savedIds = new Set(saved.map(model => model.id))
  // A server may list an id twice. The first one counts.
  const servedById = new Map<string, DiscoveredModel>()
  for (const model of served) if (!servedById.has(model.id)) servedById.set(model.id, model)

  const changed = saved.flatMap((model) => {
    const now = servedById.get(model.id)
    return (['contextWindow', 'maxTokens'] as const).flatMap((field): LimitChange[] => {
      const limit = now?.[field]
      // A limit the server does not state says nothing about the saved one.
      return limit === undefined || limit === model[field] ? [] : [{ id: model.id, field, saved: model[field], served: limit }]
    })
  })
  return {
    added: [...servedById.values()].filter(model => !savedIds.has(model.id)).map(model => newModel(model, rules)),
    changed,
    missing: saved.filter(model => !servedById.has(model.id)),
  }
}

export const addedKey = (id: string): string => `added:${id}`
export const changedKey = ({ id, field }: Pick<LimitChange, 'id' | 'field'>): string => `${field}:${id}`
export const missingKey = (id: string): string => `missing:${id}`

/** Applies the ticked changes only. Every other entry stays the same object, in its place. */
export function applyDiff(saved: readonly EditableModel[], diff: ModelDiff, ticked: ReadonlySet<string>): EditableModel[] {
  const dropped = new Set(diff.missing.filter(model => ticked.has(missingKey(model.id))).map(model => model.id))
  const limits = new Map<string, Partial<Record<LimitField, number>>>()
  for (const change of diff.changed) {
    if (ticked.has(changedKey(change))) limits.set(change.id, { ...limits.get(change.id), [change.field]: change.served })
  }
  return [
    ...saved.filter(model => !dropped.has(model.id)).map((model) => {
      const patch = limits.get(model.id)
      return patch ? { ...model, ...patch } : model
    }),
    ...diff.added.filter(model => ticked.has(addedKey(model.id))),
  ]
}

export function saveModelsOp(provider: string, models: readonly EditableModel[]): SettingsPathOp {
  return { op: 'set', path: ['providers', provider, 'models'], value: models }
}

/** Runs `ask` for every item, at most `limit` at a time. `ask` must not reject. */
export async function askAll<T>(items: readonly T[], limit: number, ask: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items]
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await ask(item)
  }))
}
