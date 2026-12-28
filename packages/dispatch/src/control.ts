/**
 * Ancestor-only `interrupt_agent` tool and cold-parent completion notification queue.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-subagent'
import { defineTool, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import { getWorkspaceRegistry, type DispatchConfig } from './services.ts'
import { truncate } from './text.ts'

interface QueuedNotice {
  readonly childId: SessionId
  readonly stopReason: string
  readonly preview: string
}

const PREVIEW_CAP = 500
const MAX_TRACKED_PARENTS = 64

export function registerControlTools(ctx: Context, config: DispatchConfig): void {
  const pendingNotifications = new Map<SessionId, QueuedNotice[]>()
  /** Identity token for each root Agent, so disposed Agents can be GC'd while reopened ones still mismatch. */
  const tokens = new WeakMap<Agent, symbol>()
  const tokenOf = (agent: Agent): symbol => {
    let token = tokens.get(agent)
    if (token === undefined) {
      token = Symbol()
      tokens.set(agent, token)
    }
    return token
  }
  const owners = new Map<string, symbol>()

  const rootOf = (agent: Agent | undefined): Agent | undefined => {
    try {
      return agent && ctx.subagents.rootOf(agent)
    } catch {
      return undefined
    }
  }

  ctx.on('subagent/start', (info) => {
    // An external child has no Agent here, but its parent does.
    const owner = rootOf(ctx.agents.get(info.id)) ?? rootOf(ctx.agents.get(info.parentSessionId))
    if (owner !== undefined) owners.set(info.runId, tokenOf(owner))
  }, { global: true })

  ctx.on('subagent/end', (info) => {
    const owner = owners.get(info.runId)
    owners.delete(info.runId)
    // Aborted runs commonly end because the parent was closed or archived.
    if (info.stopReason === 'aborted') return
    // dsh-subagent has already told a parent that is still in the tree that started the run.
    const parent = ctx.agents.get(info.parentSessionId)
    const parentRoot = parent === undefined ? undefined : rootOf(parent)
    if (parent !== undefined && (owner === undefined || (parentRoot !== undefined && tokenOf(parentRoot) === owner))) return
    if (getWorkspaceRegistry(ctx)?.archivedSessionIds.includes(info.parentSessionId) === true) {
      pendingNotifications.delete(info.parentSessionId)
      return
    }
    const text = (info.lastAssistantMessage ?? [])
      .flatMap(block => block.type === 'text' && block.text.length > 0 ? [block.text] : [])
      .join('\n')
      .trim()
    const preview = truncate(text, PREVIEW_CAP)
    let queue = pendingNotifications.get(info.parentSessionId)
    if (queue) {
      // Refresh LRU insertion order.
      pendingNotifications.delete(info.parentSessionId)
    } else {
      queue = []
      if (pendingNotifications.size >= MAX_TRACKED_PARENTS) {
        const oldest = pendingNotifications.keys().next().value
        if (oldest !== undefined) pendingNotifications.delete(oldest)
      }
    }
    queue.push({ childId: info.id, stopReason: info.stopReason, preview })
    if (queue.length > config.maxPendingNotices) {
      queue.splice(0, queue.length - config.maxPendingNotices)
    }
    pendingNotifications.set(info.parentSessionId, queue)
  }, { global: true })

  // Deliver queued notices on the parent's next actual model step instead of waking inside `agent/created`,
  // which avoids unsolicited turns when simply opening a session and never disrupts maintenance restores.
  ctx.on('agent/pre-step', async ({ agent }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    const queued = pendingNotifications.get(agent.id)
    if (!queued || queued.length === 0) return decision
    pendingNotifications.delete(agent.id)
    const notices = queued.map((notice) => {
      const body = [
        `After this session was closed, subagent "${notice.childId}" ended with status "${notice.stopReason}".`,
        ...notice.preview.length > 0 ? [`Preview: ${notice.preview}`] : [],
        `Call read_transcript({ agent: "${notice.childId}" }) to inspect its full outcome.`,
      ].join('\n')
      return createUserMessage({
        content: [{ type: 'text', text: body }],
        source: {
          kind: 'bundsh-dispatch',
          form: 'notice',
          summary: `Subagent ${notice.childId} ${notice.stopReason}`,
        },
      })
    })
    return {
      ...decision,
      messages: [...notices, ...decision.messages],
    }
  }, { global: true })

  ctx.on('agent/disposed', ({ agent }) => {
    if (getWorkspaceRegistry(ctx)?.archivedSessionIds.includes(agent.id) === true) {
      pendingNotifications.delete(agent.id)
    }
  }, { global: true })

  ctx.effect(() => () => {
    pendingNotifications.clear()
    owners.clear()
  }, 'bundsh-dispatch.pending-notices')

  ctx.tools.register(defineTool({
    name: 'interrupt_agent',
    host: 'independent',
    description:
      'Ask a descendant subagent to stop its current work. Returns immediately without waiting for it to stop. '
      + 'Local subagents can be continued later with send_message; self, sibling, parent, and cross-tree targets are rejected.',
    parameters: {
      agent: {
        type: 'string',
        required: true,
        description: 'Name or Session ID of a direct child or deeper descendant under you.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          accepted: { type: 'boolean', required: true },
        },
      },
      render: (args, _value) => [{
        type: 'text',
        text: `interrupt requested for agent ${args.agent}`,
      }],
    },
    async execute(args, exec) {
      const caller = exec.agent
      if (!caller) throw new ToolContextUnavailableError('interrupt_agent requires a calling agent')
      const targetId = await ctx.subagents.resolveName(caller, args.agent, exec.signal)
      const root = ctx.subagents.rootOf(caller)
      if (targetId === caller.id) {
        throw new Error(`Agent "${args.agent}" cannot interrupt itself.`)
      }
      if (targetId === root.id) {
        throw new Error(`Cannot interrupt the root agent "${args.agent}"; interrupt_agent only stops descendant subagents.`)
      }
      const descendants = await ctx.subagents.listDescendants(caller.id, exec.signal)
      if (!descendants.some(entry => entry.id === targetId)) {
        throw new Error(`Agent "${args.agent}" is not a descendant of this session.`)
      }
      ctx.subagents.interrupt(targetId, { kind: 'ancestor', agent: caller })
      return { accepted: true }
    },
  }))
}
