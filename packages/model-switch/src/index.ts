/**
 * Host half of `@bundsh/model-switch`: persist route settings, inject default
 * subagent model routes, switch models for plan mode, and serve subagent labels.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-subagent'
import {
  ConfigSchema,
  MODEL_SWITCH_SETTINGS_NAMESPACE,
} from './config.ts'
import { mergeAgentOptions } from './merge.ts'
import { installPlanExecutionHttp, installPlanModelRouting, PlanExecutions, toAgentSelection } from './plan-routing.ts'
import {
  installSessionLabelTracking,
  installSessionLabelsHttp,
  PlanPriorRegistry,
  SessionLabelRegistry,
} from './session-labels.ts'
import {
  resolveCustomSelection,
  resolveRuntimeConfig,
  type ModelSelectionConfig,
  type RuntimeConfig,
} from './shared.ts'

export {
  resolveCustomSelection,
  sameModelSelection,
} from './shared.ts'
export type { Config as ModelSwitchConfig, ModelSelectionConfig, RouteSwitchConfig } from './shared.ts'
export { ConfigSchema, MODEL_SWITCH_SETTINGS_NAMESPACE }
export { SESSION_LABELS_ROUTE, formatModelLabel, formatContextWindow } from './label.ts'

/** Schemastery config schema read by the DSH plugin loader. */
export const Config = ConfigSchema

export const name = 'bundsh-model-switch'
export const inject = ['subagents']

interface ActivationSpecLike {
  provider?: string
  agentOptions?: AgentOptions
  request?: {
    agentOptions?: AgentOptions
    [key: string]: unknown
  }
  [key: string]: unknown
}

interface SubagentProviderLike {
  capabilities?: {
    agentOptions?: boolean
  }
}

interface SubagentRuntimeLike {
  getProvider?: (name: string) => SubagentProviderLike | undefined
  startActivation?: (spec: ActivationSpecLike) => Promise<unknown>
  start?: (providerName: string, request: unknown) => Promise<unknown>
  startContinuable?: (spec: unknown) => Promise<unknown>
}

/** Patch `agentOptions` on DSH 0.4 top-level specs and legacy `spec.request` specs. */
function withActivationOptions(
  spec: ActivationSpecLike,
  selection: ModelSelectionConfig,
): ActivationSpecLike {
  if (spec.request !== undefined && typeof spec.request === 'object') {
    return {
      ...spec,
      request: {
        ...spec.request,
        agentOptions: mergeAgentOptions(spec.request.agentOptions, selection),
      },
    }
  }
  return {
    ...spec,
    agentOptions: mergeAgentOptions(spec.agentOptions, selection),
  }
}

function withSubagentOptions(
  request: Record<string, unknown>,
  selection: ModelSelectionConfig,
): Record<string, unknown> {
  return {
    ...request,
    agentOptions: mergeAgentOptions(request.agentOptions as AgentOptions | undefined, selection),
  }
}

function withContinuableOptions(
  spec: Record<string, unknown>,
  selection: ModelSelectionConfig,
): Record<string, unknown> {
  const request = (spec.request ?? {}) as Record<string, unknown>
  return {
    ...spec,
    request: {
      ...request,
      agentOptions: mergeAgentOptions(request.agentOptions as AgentOptions | undefined, selection),
    },
  }
}

/** Install subagent routing, planning model switching, and label tracking. */
export function apply(ctx: Context, config: RuntimeConfig = {}): void {
  const current = () => resolveRuntimeConfig(config)

  const labels = new SessionLabelRegistry()
  const planPriors = new PlanPriorRegistry()
  installSessionLabelsHttp(ctx, labels, planPriors)
  installSessionLabelTracking(ctx, labels)
  const executions = new PlanExecutions(ctx, planPriors)
  installPlanExecutionHttp(ctx, executions)
  installPlanModelRouting(
    ctx,
    () => resolveCustomSelection(current().planning),
    planPriors,
    executions,
  )

  const runtime = ctx.subagents as unknown as SubagentRuntimeLike

  const selectionOf = (): ModelSelectionConfig | undefined => {
    const subagent = current().subagent
    const selection = resolveCustomSelection(subagent)
    if (selection === undefined && subagent?.mode === 'custom') {
      ctx.logger.warn('bundsh-model-switch: subagent mode is custom but selection is incomplete; following main model')
    }
    return selection
  }

  const resolvable = async (selection: ModelSelectionConfig): Promise<boolean> => {
    const llm = ctx.get('llm') as { resolveCallConfig?: (sel: ReturnType<typeof toAgentSelection>) => Promise<unknown> } | undefined
    if (llm?.resolveCallConfig === undefined) return true
    try {
      await llm.resolveCallConfig(toAgentSelection(selection))
      return true
    } catch (cause) {
      ctx.logger.warn('bundsh-model-switch: subagent model %s/%s unavailable, falling back to main model: %o', selection.provider, selection.model, cause)
      return false
    }
  }

  ctx.effect(() => {
    if (typeof runtime.startActivation === 'function') {
      const originalStartActivation = runtime.startActivation
      runtime.startActivation = async (spec: ActivationSpecLike) => {
        const selection = selectionOf()
        if (selection === undefined) return originalStartActivation.call(runtime, spec)

        // Skip providers that do not advertise agentOptions support (e.g. external CLIs).
        const providerName = typeof spec.provider === 'string' ? spec.provider : undefined
        const provider = providerName !== undefined ? runtime.getProvider?.(providerName) : undefined
        if (provider !== undefined && provider.capabilities?.agentOptions !== true) {
          return originalStartActivation.call(runtime, spec)
        }
        if (!(await resolvable(selection))) return originalStartActivation.call(runtime, spec)

        return originalStartActivation.call(runtime, withActivationOptions(spec, selection))
      }
      return () => {
        runtime.startActivation = originalStartActivation
      }
    }

    const originalStart = typeof runtime.start === 'function' ? runtime.start : undefined
    const originalStartContinuable = typeof runtime.startContinuable === 'function'
      ? runtime.startContinuable
      : undefined
    if (originalStart !== undefined) {
      runtime.start = async (providerName, request) => {
        const selection = selectionOf()
        if (selection === undefined || !(await resolvable(selection))) {
          return originalStart.call(runtime, providerName, request)
        }
        return originalStart.call(
          runtime,
          providerName,
          withSubagentOptions(request as Record<string, unknown>, selection),
        )
      }
    }
    if (originalStartContinuable !== undefined) {
      runtime.startContinuable = async (spec) => {
        const selection = selectionOf()
        if (selection === undefined || !(await resolvable(selection))) {
          return originalStartContinuable.call(runtime, spec)
        }
        return originalStartContinuable.call(
          runtime,
          withContinuableOptions(spec as Record<string, unknown>, selection),
        )
      }
    }
    return () => {
      if (originalStart !== undefined) runtime.start = originalStart
      if (originalStartContinuable !== undefined) runtime.startContinuable = originalStartContinuable
    }
  }, 'bundsh-model-switch: wrap subagent start')
}
