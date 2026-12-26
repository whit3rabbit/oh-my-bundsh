/**
 * Automatically switch a main session to the configured planning model on
 * `plan/mode` enter, and restore the prior model on exit unless the session
 * already moved to another model.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { PlanPriorRegistry } from './session-labels.ts'
import { sameModelSelection, type ModelSelectionConfig } from './shared.ts'

function toSelectionConfig(selection: Readonly<ModelSelection> | undefined): ModelSelectionConfig | undefined {
  if (selection === undefined || selection.provider.length === 0 || selection.model.length === 0) {
    return undefined
  }
  return {
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort !== undefined
      ? { reasoningEffort: String(selection.reasoningEffort) }
      : {}),
  }
}

function toAgentSelection(selection: ModelSelectionConfig): ModelSelection {
  return {
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort !== undefined && selection.reasoningEffort.length > 0
      ? { reasoningEffort: brandString<ReasoningEffortId>(selection.reasoningEffort) }
      : {}),
  }
}

/** Subscribe to `plan/mode` session events for automatic planning model switching. */
export function installPlanModelRouting(
  ctx: Context,
  getPlanningSelection: () => ModelSelectionConfig | undefined,
  planPriors: PlanPriorRegistry,
): void {
  ctx.on('session/event', (session, event) => {
    if ((event as { type: string }).type !== 'plan/mode') return
    if (session.header.origin === 'subagent') return

    const active = (event.data as { active?: unknown } | undefined)?.active
    if (typeof active !== 'boolean') return

    const agent = ctx.get('agents')?.get(session.id)
    if (agent === undefined) return

    const sessionId = String(session.id)
    if (active) {
      const planning = getPlanningSelection()
      if (planning === undefined) return

      const prior = toSelectionConfig(agent.model.current())
      if (prior !== undefined && sameModelSelection(prior, planning)) return

      const entry = planPriors.has(sessionId)
        ? planPriors.get(sessionId)!
        : prior !== undefined
          ? { prior, applied: planning }
          : undefined
      if (entry !== undefined && !planPriors.has(sessionId)) {
        planPriors.set(sessionId, entry)
      }

      // `session.append()` forbids re-entrant appends inside `session/event`.
      queueMicrotask(() => {
        if (planPriors.get(sessionId) !== entry) return
        try {
          agent.model.select(toAgentSelection(planning))
        } catch (cause) {
          ctx.logger.warn('bundsh-model-switch: failed to apply planning model: %o', cause)
        }
      })
      return
    }

    const saved = planPriors.take(sessionId)
    if (saved === undefined) return

    // Defer past `session/event` so `session.append('model/selection', ...)` is accepted.
    queueMicrotask(() => {
      if (planPriors.has(sessionId)) return
      const now = toSelectionConfig(agent.model.current())
      if (!sameModelSelection(now, saved.applied)) return
      try {
        agent.model.select(toAgentSelection(saved.prior))
      } catch (cause) {
        ctx.logger.warn('bundsh-model-switch: failed to restore pre-plan model: %o', cause)
      }
    })
  })
}
