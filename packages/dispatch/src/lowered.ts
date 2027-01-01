/**
 * Keeps helpers from writing where the session that started them may not any more. The engine gives a helper the sandbox
 * of its parent when it starts, and a later change of the parent does not reach it. So a session that the user set to
 * read-only could wake an older code task, which then wrote files.
 *
 * The newer choice counts. A session that gets a narrower sandbox takes its running helpers with it, and a helper that
 * wakes later compares the times in the logs. A helper that the user widened after that stays as the user set it. A
 * session that gets its wide sandbox back does not widen its helpers.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-subagent'

type Mode = ReturnType<Context['sandboxPolicy']['resolve']>['mode']

const RANK: Record<Mode, number> = { 'read-only': 0, 'workspace-write': 1, 'danger-full-access': 2 }

const lastChange = (events: readonly SessionEvent[]): { mode: Mode; time: number } | undefined => {
  const event = events.findLast(entry => entry.type === 'sandbox/mode')
  return event?.type === 'sandbox/mode' ? { mode: event.data.mode, time: event.time } : undefined
}

export function lowerHelpersWithTheirSession(ctx: Context): void {
  /** The sessions above each running helper, from its parent to the root. */
  const above = new WeakMap<Agent, ReadonlySet<SessionId>>()
  /** Helpers whose sandbox could not be lowered yet: the engine refuses that while they have a terminal open. */
  const waiting = new WeakMap<Agent, Mode>()

  const modeOf = (agent: Agent): Mode => ctx.sandboxPolicy.resolve({ session: agent.session }).mode
  const lower = (agent: Agent, mode: Mode): void => {
    if (RANK[modeOf(agent)] > RANK[mode]) agent.session.append('sandbox/mode', { mode, source: 'delegation' })
    waiting.delete(agent)
  }

  ctx.on('session/event', (session, event) => {
    if (event.type !== 'sandbox/mode') return
    const { mode } = event.data
    for (const agent of ctx.agents.list()) {
      if (!above.get(agent)?.has(session.id)) continue
      try {
        lower(agent, mode)
      } catch (error) {
        // An error here would look like a failure of the user's own change, which is already saved.
        ctx.logger.warn(`bundsh-dispatch: stopped helper "${agent.id}", because its permissions could not be lowered with those of its session: ${String(error)}`)
        waiting.set(agent, mode)
        ctx.subagents.interrupt(agent.id, { kind: 'user' })
      }
    }
  }, { global: true })

  ctx.on('agent/created', async ({ agent }) => {
    const { session } = agent
    if (session.header.origin !== 'subagent') return
    agent.ctx.effect(() => agent.ctx.tools.guard(() => {
      const mode = waiting.get(agent)
      if (mode === undefined) return undefined
      try {
        lower(agent, mode)
        return undefined
      } catch {
        return `The permissions of the session that started you were lowered to ${mode}, and yours could not follow while a terminal is open. End your turn.`
      }
    }), 'bundsh-dispatch.lowered-guard')

    // First who is above, so that a change during the reads below already reaches this helper.
    const ids = new Set<SessionId>()
    above.set(agent, ids)
    const closed = new Map<SessionId, readonly SessionEvent[]>()
    for (let id = session.header.parentSession; id !== undefined && !ids.has(id);) {
      ids.add(id)
      const live = ctx.agents.get(id)
      if (live !== undefined) {
        id = live.session.header.parentSession
        continue
      }
      const stored = await ctx.sessionQuery.readSession(id)
      closed.set(id, stored.events)
      id = stored.session.parentSession
    }

    let own: number | undefined
    for (const id of ids) {
      const live = ctx.agents.get(id)
      // Nearly always the answer, without reading a log.
      if (live !== undefined && RANK[modeOf(live)] >= RANK[modeOf(agent)]) continue
      const change = lastChange(closed.get(id) ?? (live === undefined ? [] : await live.session.readEvents()))
      if (change === undefined || RANK[change.mode] >= RANK[modeOf(agent)]) continue
      own ??= lastChange(await session.readEvents())?.time ?? 0
      if (change.time >= own) {
        if (ctx.agents.get(agent.id) !== agent) return
        try {
          lower(agent, change.mode)
        } catch {
          waiting.set(agent, change.mode)
        }
      }
    }
  }, { global: true })
}
