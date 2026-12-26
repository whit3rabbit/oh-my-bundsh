/**
 * Host settings schema for `@bundsh/model-switch`.
 */

import z from '@deepseek-ai/schemastery'
import {
  MODEL_SWITCH_NS,
  type ModelSelectionConfig,
  type RouteSwitchConfig,
} from './shared.ts'

export type { Config, ModelSelectionConfig, RouteSwitchConfig } from './shared.ts'
export {
  MODEL_SWITCH_NS,
  DEFAULT_MODEL_NS,
  AUXILIARY_NS,
  resolveCustomSelection,
  resolvePlanExecuteSelection,
  sameModelSelection,
} from './shared.ts'

/** Settings namespace matching the bundle row id (`bundsh-model-switch`). */
export const MODEL_SWITCH_SETTINGS_NAMESPACE = MODEL_SWITCH_NS

const SelectionSchema: z<ModelSelectionConfig> = z.object({
  provider: z.string().required(),
  model: z.string().required(),
  reasoningEffort: z.string(),
})

const RouteSchema: z<RouteSwitchConfig> = z.object({
  mode: z.union(['follow-main', 'custom'] as const).default('follow-main'),
  selection: SelectionSchema.default(undefined as unknown as ModelSelectionConfig),
})

/** Schemastery schema for the plugin's persisted settings. */
export const ConfigSchema = z.object({
  subagent: RouteSchema.default({ mode: 'follow-main' }).volatile(),
  planning: RouteSchema.default({ mode: 'follow-main' }).volatile(),
  planExecute: RouteSchema.default({ mode: 'follow-main' }).volatile(),
})
