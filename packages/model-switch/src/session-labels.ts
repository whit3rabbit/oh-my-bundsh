/**
 * Track formatted model labels for subagent sessions and pre-plan model selections,
 * and expose them over a local GET-only HTTP route.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import { formatModelLabel, SESSION_LABELS_ROUTE, type ModelLabelParts } from './label.ts'
import { sameModelSelection, type ModelSelectionConfig } from './shared.ts'

interface WebRouteHost {
  register(route: {
    kind: 'exact'
    path: string
    handler: (req: IncomingMessage, res: ServerResponse) => void
  }): () => void
}

interface LlmInfoHost {
  resolveModelInfo?: (provider: string, model: string) => Promise<{
    name?: string
    context?: { contextWindow: number }
    reasoning?: {
      efforts: readonly { id: string; name: string }[]
      defaultEffort?: string
    }
  }>
}

export function toSelectionConfig(selection: Readonly<ModelSelection> | undefined): ModelSelectionConfig | undefined {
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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

/** In-memory map of subagent sessionId -> formatted display label. */
export class SessionLabelRegistry {
  private readonly labels = new Map<string, string>()

  get(sessionId: string): string | undefined {
    return this.labels.get(sessionId)
  }

  set(sessionId: string, label: string): void {
    if (label.length === 0) {
      this.labels.delete(sessionId)
      return
    }
    this.labels.set(sessionId, label)
  }

  delete(sessionId: string): void {
    this.labels.delete(sessionId)
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.labels)
  }
}

export interface PlanPriorEntry {
  prior: ModelSelectionConfig
  applied: ModelSelectionConfig
}

/** Tracks the model each main session used before entering plan mode. */
export class PlanPriorRegistry {
  private readonly entries = new Map<string, PlanPriorEntry>()

  has(sessionId: string): boolean {
    return this.entries.has(sessionId)
  }

  get(sessionId: string): PlanPriorEntry | undefined {
    return this.entries.get(sessionId)
  }

  set(sessionId: string, entry: PlanPriorEntry): void {
    this.entries.set(sessionId, entry)
  }

  take(sessionId: string): PlanPriorEntry | undefined {
    const entry = this.entries.get(sessionId)
    if (entry !== undefined) this.entries.delete(sessionId)
    return entry
  }

  delete(sessionId: string): void {
    this.entries.delete(sessionId)
  }

  /** Leaves out a session whose user chose another model since. */
  priorSnapshot(currentOf: (sessionId: string) => ModelSelectionConfig | undefined): Record<string, ModelSelectionConfig> {
    const out: Record<string, ModelSelectionConfig> = {}
    for (const [sessionId, entry] of this.entries) {
      if (sameModelSelection(currentOf(sessionId), entry.applied)) out[sessionId] = entry.prior
    }
    return out
  }
}

/** Resolve a readable label from an agent's active selection and optional effort. */
export async function resolveAgentLabel(
  ctx: Context,
  agent: Agent,
  effortId?: string,
): Promise<string | undefined> {
  const current = agent.model?.current()
  const provider = current?.provider ?? agent.options.provider
  const model = current?.model ?? agent.options.model
  if (provider === undefined || model === undefined) return undefined

  const effectiveEffort = effortId ?? (
    current !== undefined
      ? (current.reasoningEffort !== undefined ? String(current.reasoningEffort) : undefined)
      : (agent.options.reasoningEffort !== undefined ? String(agent.options.reasoningEffort) : undefined)
  )
  const parts: ModelLabelParts = { modelName: model }
  const llm = ctx.get('llm') as LlmInfoHost | undefined

  if (llm?.resolveModelInfo !== undefined) {
    try {
      const info = await llm.resolveModelInfo(provider, model)
      if (info.name !== undefined && info.name.length > 0) parts.modelName = info.name
      if (info.context?.contextWindow !== undefined) {
        parts.contextWindow = info.context.contextWindow
      }
      const effort = effectiveEffort ?? info.reasoning?.defaultEffort
      if (effort !== undefined && info.reasoning !== undefined) {
        parts.effortName = info.reasoning.efforts.find(row => row.id === effort)?.name ?? effort
      } else if (effort !== undefined) {
        parts.effortName = effort
      }
    } catch {
      if (effectiveEffort !== undefined) parts.effortName = effectiveEffort
    }
  } else if (effectiveEffort !== undefined) {
    parts.effortName = effectiveEffort
  }

  return formatModelLabel(parts)
}

/** Track subagent labels on creation and on subsequent model/request events. */
export function installSessionLabelTracking(
  ctx: Context,
  registry: SessionLabelRegistry,
): void {
  const generations = new Map<string, number>()
  const refresh = (agent: Agent, explicitEffort?: string): void => {
    const sessionId = String(agent.session.header.id)
    const seq = (generations.get(sessionId) ?? 0) + 1
    generations.set(sessionId, seq)
    void resolveAgentLabel(ctx, agent, explicitEffort).then((label) => {
      if (generations.get(sessionId) === seq && label !== undefined) registry.set(sessionId, label)
    })
  }

  ctx.on('agent/created', ({ agent }) => {
    if (agent.session.header.origin !== 'subagent') return undefined
    refresh(agent)
    return undefined
  })

  ctx.on('agent/disposed', ({ agent }) => {
    const sessionId = String(agent.session.header.id)
    generations.delete(sessionId)
    registry.delete(sessionId)
  })
  ctx.on('session/event', (session, event) => {
    if (session.header.origin !== 'subagent') return
    if (event.type !== 'model/selection' && event.type !== 'request/header') return
    const agent = ctx.get('agents')?.get(session.id)
    if (agent === undefined) return
    const data = event.data as {
      reasoningEffort?: string
      header?: { config?: { reasoningEffort?: string } }
    } | undefined
    const effort = event.type === 'model/selection'
      ? data?.reasoningEffort
      : data?.header?.config?.reasoningEffort
    refresh(agent, effort === undefined ? undefined : String(effort))
  })
}

/** Mount the local GET-only session labels route when `webServer` is available. */
export function installSessionLabelsHttp(
  ctx: Context,
  registry: SessionLabelRegistry,
  planPriors: PlanPriorRegistry,
): void {
  const currentOf = (sessionId: string): ModelSelectionConfig | undefined =>
    toSelectionConfig(ctx.get('agents')?.list().find(({ session }) => String(session.id) === sessionId)?.model.current())
  const mount = (scope: Context, web: WebRouteHost): void => {
    scope.effect(() => web.register({
      kind: 'exact',
      path: SESSION_LABELS_ROUTE,
      handler: (req, res) => {
        if (req.method !== 'GET') {
          res.writeHead(405, { allow: 'GET' })
          res.end()
          return
        }
        sendJson(res, 200, {
          ok: true,
          value: registry.snapshot(),
          planPrior: planPriors.priorSnapshot(currentOf),
        })
      },
    }), 'bundsh-model-switch: session-labels route')
  }

  ctx.inject(['webServer'], (webCtx) => {
    mount(webCtx, (webCtx as Context & { webServer: WebRouteHost }).webServer)
  })
}
