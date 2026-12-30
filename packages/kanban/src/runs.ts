/** Starts a session for a card when the user asks for it, and moves the card as that session works, waits and ends. */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { rootOf, type Engine } from './engine.ts'
import type { Block, Card } from './shared.ts'
import { BoardError, type BoardStore } from './store.ts'

type End = Extract<SessionEvent, { type: 'turn/end' }>['data']['reason']

function blockOf(reason: End): Block | undefined {
  switch (reason.kind) {
    case 'completed': return undefined
    case 'error': return { kind: 'error', reason: reason.error.message || 'The session failed.' }
    case 'aborted': return { kind: 'stopped', reason: 'The session was stopped.' }
    case 'max-tokens': return { kind: 'error', reason: 'The answer reached the limit of the model.' }
    default: return { kind: 'stopped', reason: 'The session ended before it was done.' }
  }
}

export class Runs {
  /** How the latest turn of a session ended, and its last words, until the session rests. */
  private readonly ends = new Map<string, { reason?: End; text?: string }>()
  /** Which waits are open, by pause id. The page shows such a card as one that needs the user. */
  private readonly waits = new Map<unknown, { readonly root: string; readonly agent: string }>()

  constructor(private readonly engine: Engine, private readonly store: BoardStore, private readonly changed: () => void) {}

  waiting(sessions?: ReadonlySet<string>): string[] {
    const roots = new Set<string>()
    for (const { root } of this.waits.values()) if (!sessions || sessions.has(root)) roots.add(root)
    return [...roots]
  }

  /** Only a click of the user may lead here. `revision` is that of the text they saw. */
  async start(id: number, revision: number, signal: AbortSignal, expectedMode?: string): Promise<Card> {
    if (expectedMode !== undefined && this.engine.sandboxPolicy.defaultMode !== expectedMode) {
      throw new BoardError('conflict', `The default sandbox mode changed to ${this.engine.sandboxPolicy.defaultMode}.`)
    }
    const { card, run, undo } = this.store.claim(id, revision)
    try {
      if (!this.engine.workspaceRegistry.get(card.workspace)) throw new BoardError('not-found', 'The workspace of this card is gone.')
      const { sessionId } = await this.engine.sessionController.create({ workspaceId: card.workspace })
      this.store.attach(run, sessionId)
      // Not the comments: anyone may add one, also after the user has read the card.
      const text = card.body ? `${card.title}\n\n${card.body}` : card.title
      await this.engine.sessionController.prompt({ sessionId, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text }] }, signal)
    } catch (error) {
      undo()
      throw error
    }
    return this.store.get(id)
  }

  /** Every listener is global, because the sessions belong to other parts of the engine. */
  follow(ctx: Context): void {
    ctx.on('session/event', (session, event) => {
      if (session.header.origin === 'subagent') return
      // An answer can come before the session rests, such as right after it blocked its card. Its status stays `running`
      // then, so only the next turn, or the user's message within this one, shows that it goes on.
      if (event.type === 'turn/start' || (event.type === 'user/message' && event.data.source.kind === 'user')) {
        if (event.type === 'turn/start') this.ends.delete(session.id)
        this.store.resume(session.id)
        return
      }
      if (event.type !== 'turn/end' && event.type !== 'assistant/message') return
      if (!this.store.cardOfSession(session.id)) return
      const end = this.ends.get(session.id) ?? {}
      if (event.type === 'turn/end') end.reason = event.data.reason
      else end.text = event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim() || end.text
      this.ends.set(session.id, end)
    }, { global: true })
    ctx.on('agent/status', ({ agent, status }) => {
      if (agent.session.header.origin === 'subagent') return
      if (status === 'running') {
        this.ends.delete(agent.id)
        this.store.resume(agent.id)
        return
      }
      const end = this.ends.get(agent.id)
      this.ends.delete(agent.id)
      if (!end?.reason) return
      const block = blockOf(end.reason)
      this.store.settle(agent.id, block ? 'blocked' : 'review', { ...block && { block }, ...end.text && { summary: end.text } })
    }, { global: true })
    ctx.on('agent/paused', ({ agent, id }) => {
      // A question of a child agent is one for the card, too.
      const root = rootOf(this.engine, agent.session).id
      if (!this.store.cardOfSession(root)) return
      this.waits.set(id, { root, agent: agent.id })
      this.changed()
    }, { global: true })
    ctx.on('agent/resumed', ({ id }) => {
      if (this.waits.delete(id)) this.changed()
    }, { global: true })
    ctx.on('agent/disposed', ({ agent }) => {
      this.ends.delete(agent.id)
      let removed = false
      for (const [id, entry] of this.waits) {
        if (entry.agent === agent.id || entry.root === agent.id) {
          this.waits.delete(id)
          removed = true
        }
      }
      if (removed) this.changed()
      if (agent.session.header.origin !== 'subagent') {
        this.store.settle(agent.id, 'blocked', { block: { kind: 'interrupted', reason: 'The session was closed while it worked.' } })
      }
    }, { global: true })
  }
}
