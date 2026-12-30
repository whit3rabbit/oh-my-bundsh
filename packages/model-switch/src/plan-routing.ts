/**
 * Switch a main session to the configured planning model on `plan/mode` enter,
 * run an approved plan with the model chosen in the review, and restore the
 * prior model afterwards, unless the session already moved to another model.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { PLAN_EXECUTION_ROUTE } from './label.ts'
import { toSelectionConfig, type PlanPriorEntry, type PlanPriorRegistry } from './session-labels.ts'
import { normalizeSelection, sameModelSelection, type ModelSelectionConfig } from './shared.ts'

export function toAgentSelection(selection: ModelSelectionConfig): ModelSelection {
  return {
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort !== undefined && selection.reasoningEffort.length > 0
      ? { reasoningEffort: brandString<ReasoningEffortId>(selection.reasoningEffort) }
      : {}),
  }
}

interface Execution {
  /** What runs the plan, and what the session returns to when it is idle again. */
  readonly applied: ModelSelectionConfig
  readonly restoreTo: ModelSelectionConfig
  /** What `cancel` puts back while the review is still open. */
  readonly reviewed: ModelSelectionConfig
  readonly planning: PlanPriorEntry | undefined
}

/**
 * Runs an approved plan with another model. The host owns this, not the browser: the engine's own
 * `selectModel` would also save the model as the default, and a closed tab would never restore it.
 */
export class PlanExecutions {
  private readonly running = new Map<string, Execution>()

  constructor(private readonly ctx: Context, private readonly planPriors: PlanPriorRegistry) {}

  /**
   * Call this before the review is answered: the engine fixes a step's model before plan mode is
   * marked as ended, so a later switch would miss the first step.
   */
  async start(sessionId: string, selection: ModelSelectionConfig): Promise<void> {
    const wanted = toAgentSelection(selection)
    await this.ctx.get('llm')?.resolveCallConfig(wanted)
    // Left over when the browser closed between this call and its answer.
    this.cancel(sessionId)
    const agent = this.agent(sessionId)
    const reviewed = toSelectionConfig(agent.model.current())
    if (reviewed === undefined) throw new Error('The session has no model to return to.')
    const planning = this.planPriors.get(sessionId)
    const restoreTo = planning !== undefined && sameModelSelection(reviewed, planning.applied) ? planning.prior : reviewed
    agent.model.select(wanted)
    this.planPriors.delete(sessionId)
    const execution: Execution = { applied: selection, restoreTo, reviewed, planning }
    this.running.set(sessionId, execution)
    void agent.whenIdle().then(() => {
      if (this.running.get(sessionId) !== execution) return
      this.running.delete(sessionId)
      // The user chose another model meanwhile.
      if (!sameModelSelection(toSelectionConfig(agent.model.current()), selection)) return
      agent.model.select(toAgentSelection(restoreTo))
    }).catch((cause: unknown) => {
      if (this.running.get(sessionId) === execution) this.running.delete(sessionId)
      this.ctx.logger.warn('bundsh-model-switch: failed to restore the model after a plan: %o', cause)
    })
  }

  /** The answer did not arrive, so the session is still planning. */
  cancel(sessionId: string): void {
    const execution = this.running.get(sessionId)
    if (execution === undefined) return
    this.running.delete(sessionId)
    if (execution.planning !== undefined) this.planPriors.set(sessionId, execution.planning)
    this.agent(sessionId).model.select(toAgentSelection(execution.reviewed))
  }

  /** Planning starts again during a run: the model to return to is still the one from before it. */
  interrupt(sessionId: string): ModelSelectionConfig | undefined {
    const execution = this.running.get(sessionId)
    this.running.delete(sessionId)
    return execution?.restoreTo
  }

  private agent(sessionId: string): Agent {
    const agent = this.ctx.get('agents')?.list().find(({ session }) => String(session.id) === sessionId)
    if (agent === undefined || agent.session.header.origin === 'subagent') throw new Error('No such session.')
    return agent
  }
}

interface ApiRouteHost {
  fetch: {
    register(route: {
      path: string
      methods: readonly string[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }): () => void
  }
}

/** The review panel's route. `connection.fetch` lets only the signed-in owner in. */
export function installPlanExecutionHttp(ctx: Context, executions: PlanExecutions): void {
  const reply = (status: number, error?: string): Response =>
    Response.json(error === undefined ? { ok: true } : { ok: false, error }, { status, headers: { 'cache-control': 'no-store' } })
  ctx.inject(['connection'], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    scope.effect(() => connection.fetch.register({
      path: PLAN_EXECUTION_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, 'Expected JSON.')
        try {
          const { sessionId, selection } = await request.json() as { sessionId?: unknown; selection?: Partial<ModelSelectionConfig> | null }
          if (typeof sessionId !== 'string') return reply(400, 'No session given.')
          if (selection === null) {
            executions.cancel(sessionId)
            return reply(200)
          }
          const { provider, model, reasoningEffort } = selection ?? {}
          if (typeof provider !== 'string' || typeof model !== 'string') return reply(400, 'No model given.')
          const wanted = normalizeSelection({ provider, model, ...(typeof reasoningEffort === 'string' ? { reasoningEffort } : {}) })
          if (wanted === undefined) return reply(400, 'No model given.')
          await executions.start(sessionId, wanted)
          return reply(200)
        } catch (cause) {
          return reply(400, cause instanceof Error ? cause.message : String(cause))
        }
      },
    }), 'bundsh-model-switch: plan execution route')
  })
}

/** Subscribe to `plan/mode` session events for automatic planning model switching. */
export function installPlanModelRouting(
  ctx: Context,
  getPlanningSelection: () => ModelSelectionConfig | undefined,
  planPriors: PlanPriorRegistry,
  executions: PlanExecutions,
): void {
  const hasProvider = (selection: ModelSelectionConfig): boolean => {
    const llm = ctx.get('llm') as { listProviders?: () => readonly { id: string }[] } | undefined
    if (llm?.listProviders === undefined) return true
    return llm.listProviders().some(provider => provider.id === selection.provider)
  }
  /** `select()` takes any name, so a model or an effort that is gone would fail every request while planning. */
  const leaveMissingModel = async (agent: Agent, sessionId: string, entry: PlanPriorEntry): Promise<void> => {
    try {
      await ctx.get('llm')?.resolveCallConfig(toAgentSelection(entry.applied))
    } catch (cause) {
      ctx.logger.warn('bundsh-model-switch: planning model %s/%s unavailable; keeping current model: %o', entry.applied.provider, entry.applied.model, cause)
      // Planning ended, started again, or runs its plan by now.
      if (planPriors.get(sessionId) !== entry) return
      planPriors.delete(sessionId)
      try {
        if (sameModelSelection(toSelectionConfig(agent.model.current()), entry.applied)) agent.model.select(toAgentSelection(entry.prior))
      } catch (failure) {
        ctx.logger.warn('bundsh-model-switch: failed to restore the model: %o', failure)
      }
    }
  }
  ctx.on('agent/disposed', ({ agent }) => {
    const id = String(agent.session.header.id)
    executions.interrupt(id)
    planPriors.take(id)
  })
  ctx.on('session/event', (session, event) => {
    if ((event as { type: string }).type !== 'plan/mode') return
    if (session.header.origin === 'subagent') return

    const active = (event.data as { active?: unknown } | undefined)?.active
    if (typeof active !== 'boolean') return

    const agent = ctx.get('agents')?.get(session.id)
    if (agent === undefined) return

    const sessionId = String(session.id)
    if (active) {
      const before = executions.interrupt(sessionId)
      const planning = getPlanningSelection() ?? before
      if (planning === undefined) return
      if (!hasProvider(planning)) {
        ctx.logger.warn('bundsh-model-switch: planning model %s/%s unavailable; keeping current model', planning.provider, planning.model)
        return
      }

      const prior = before ?? toSelectionConfig(agent.model.current())
      if (before === undefined && prior !== undefined && sameModelSelection(prior, planning)) return

      const existing = planPriors.get(sessionId)
      const entry = existing !== undefined
        ? { prior: existing.prior, applied: planning }
        : prior !== undefined
          ? { prior, applied: planning }
          : undefined
      if (entry !== undefined) {
        planPriors.set(sessionId, entry)
      }

      // `session.append()` forbids re-entrant appends inside `session/event`.
      queueMicrotask(() => {
        if (planPriors.get(sessionId) !== entry) return
        try {
          agent.model.select(toAgentSelection(planning))
        } catch (cause) {
          ctx.logger.warn('bundsh-model-switch: failed to apply planning model: %o', cause)
          return
        }
        // Checked after the switch, not before: waiting would leave the first planning step on the old model.
        if (entry !== undefined) void leaveMissingModel(agent, sessionId, entry)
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
      if (!hasProvider(saved.prior)) {
        ctx.logger.warn('bundsh-model-switch: pre-plan model %s/%s unavailable; keeping current model', saved.prior.provider, saved.prior.model)
        return
      }
      try {
        agent.model.select(toAgentSelection(saved.prior))
      } catch (cause) {
        ctx.logger.warn('bundsh-model-switch: failed to restore pre-plan model: %o', cause)
      }
    })
  })
}
