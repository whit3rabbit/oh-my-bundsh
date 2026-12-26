/**
 * Shared types and pure helpers safe for both host and browser code.
 */

/** Settings namespace for this plugin's bundle row (`id: bundsh-model-switch`). */
export const MODEL_SWITCH_NS = 'bundsh-model-switch'

/** Built-in engine namespace storing the default model for new sessions. */
export const DEFAULT_MODEL_NS = 'agent-default-model'

/** Built-in engine namespace storing the shared auxiliary model. */
export const AUXILIARY_NS = 'auxiliary-model'

/** One provider/model selection with optional reasoning effort. */
export interface ModelSelectionConfig {
  provider: string
  model: string
  reasoningEffort?: string
}

/** Follow the main session model (or automatic for auxiliary), or pin a custom selection. */
export interface RouteSwitchConfig {
  mode: 'follow-main' | 'custom'
  selection?: ModelSelectionConfig
}

/** Persisted settings for `@bundsh/model-switch`. */
export interface Config {
  /** Model route applied when in-process subagents start without an explicit route. */
  subagent?: RouteSwitchConfig
  /** Model route applied when entering plan mode (`/plan`). */
  planning?: RouteSwitchConfig
  /** Default model route used when approving a plan for execution. */
  planExecute?: RouteSwitchConfig
}

/** Schemastery volatile fields expose their live value through `get()`. */
export interface VolatileConfigValue<T> {
  get(): T
}

/** Host plugin config shape: persisted values may be wrapped in live references. */
export interface RuntimeConfig {
  subagent?: RouteSwitchConfig | VolatileConfigValue<RouteSwitchConfig>
  planning?: RouteSwitchConfig | VolatileConfigValue<RouteSwitchConfig>
  planExecute?: RouteSwitchConfig | VolatileConfigValue<RouteSwitchConfig>
}

function unwrapConfigValue<T>(value: T | VolatileConfigValue<T> | undefined): T | undefined {
  if (
    typeof value === 'object'
    && value !== null
    && 'get' in value
    && typeof (value as VolatileConfigValue<T>).get === 'function'
  ) {
    return (value as VolatileConfigValue<T>).get()
  }
  return value as T | undefined
}

/** Read plain values from host plugin config, unwrapping volatile references. */
export function resolveRuntimeConfig(config: RuntimeConfig | undefined): Config {
  return {
    subagent: unwrapConfigValue(config?.subagent),
    planning: unwrapConfigValue(config?.planning),
    planExecute: unwrapConfigValue(config?.planExecute),
  }
}

/** Normalize a selection by trimming fields and omitting blank reasoning effort. */
export function normalizeSelection(selection: ModelSelectionConfig | undefined): ModelSelectionConfig | undefined {
  if (selection === undefined) return undefined
  const provider = selection.provider.trim()
  const model = selection.model.trim()
  if (provider.length === 0 || model.length === 0) return undefined
  const effort = selection.reasoningEffort?.trim()
  return {
    provider,
    model,
    ...(effort !== undefined && effort.length > 0 ? { reasoningEffort: effort } : {}),
  }
}

/** Resolve a route to an explicit selection, or undefined when following main. */
export function resolveCustomSelection(route: RouteSwitchConfig | undefined): ModelSelectionConfig | undefined {
  if (route?.mode !== 'custom') return undefined
  return normalizeSelection(route.selection)
}

/** Effective selection for plan execution: panel override > settings custom > undefined. */
export function resolvePlanExecuteSelection(
  settings: Config | undefined,
  panelOverride: ModelSelectionConfig | undefined,
): ModelSelectionConfig | undefined {
  const override = normalizeSelection(panelOverride)
  if (override !== undefined) return override
  return resolveCustomSelection(settings?.planExecute)
}

/** Compare two selections by provider, model, and optional reasoning effort. */
export function sameModelSelection(
  a: ModelSelectionConfig | undefined,
  b: ModelSelectionConfig | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.provider === b.provider
    && a.model === b.model
    && (a.reasoningEffort ?? undefined) === (b.reasoningEffort ?? undefined)
}
