/** Starts a session for a card when the user asks for it, and moves the card as that session works, waits and ends. */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-subagent'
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
  /** How the latest turn of a session ended, and its last words, until the session rests and none of its helpers works. */
  private readonly ends = new Map<string, { reason?: End; text?: string; resting?: boolean }>()
  /**
   * Child agents, by id, with the session at the top of their tree. One that ended stays until that session closes,
   * because its own children can outlive it, and then nothing else leads from them to the top.
   */
  private readonly helpers = new Map<string, { readonly root: string; live: boolean }>()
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

  /** Whether a child agent of this session, or a child of one, still works. */
  private helped(root: string): boolean {
    for (const [id, helper] of this.helpers) {
      if (!helper.live || helper.root !== root) continue
      const agent = this.engine.agents.get(id)
      // One that rests with messages left waits for somebody to wake it, maybe for ever. Without any, the engine is about
      // to end it. One that is no agent here is a program, or is being closed, and its end is still to come.
      if (!agent || agent.status === 'running' || (agent.inbox.nextTurn.length === 0 && agent.inbox.nextStep.length === 0)) return true
    }
    return false
  }

  /** Moves the card of a session that rests, unless a helper still works: then the end of the last one does. */
  private settle(root: string): void {
    const end = this.ends.get(root)
    if (!end?.resting || this.helped(root)) return
    this.ends.delete(root)
    if (!end.reason) return
    const block = blockOf(end.reason)
    this.store.settle(root, block ? 'blocked' : 'review', { ...block && { block }, ...end.text && { summary: end.text } })
  }

  /** A helper may have stopped with messages left. Whoever wakes it puts the message there first, so look after that. */
  private look(agent: Agent): void {
    const helper = this.helpers.get(agent.id)
    if (helper?.live) queueMicrotask(() => { this.settle(helper.root) })
  }

  /** Every listener is global, because the sessions belong to other parts of the engine. */
  follow(ctx: Context): void {
    // Those that started before this plugin did. One that rests has ended, or gets no end that would be told.
    for (const { id, session, status } of this.engine.agents.list()) {
      if (session.header.origin === 'subagent' && status === 'running') this.helpers.set(id, { root: rootOf(this.engine, session).id, live: true })
    }
    ctx.on('subagent/start', ({ id, parentSessionId }) => {
      const parent = this.engine.agents.get(parentSessionId)
      const root = this.helpers.get(parentSessionId)?.root ?? (parent ? rootOf(this.engine, parent.session).id : parentSessionId)
      this.helpers.set(id, { root, live: true })
    }, { global: true })
    ctx.on('subagent/end', ({ id }) => {
      const helper = this.helpers.get(id)
      if (!helper) return
      helper.live = false
      // The engine has already told the parent, which works again by now. If the notice only lies there, the session is
      // being closed with its helpers, and is interrupted.
      const unread = this.engine.agents.get(helper.root)?.inbox.nextStep.some(({ source }) => source.kind === 'subagent-settled' && source.senderSessionId === id)
      if (!unread) this.settle(helper.root)
    }, { global: true })
    ctx.on('agent/inbox/inserted', ({ agent }) => { this.look(agent) }, { global: true })
    ctx.on('session/event', (session, event) => {
      if (session.header.origin === 'subagent') return
      // An answer can come before the session rests, such as right after it blocked its card. Its status stays `running`
      // then, so only the next turn, or the user's message within this one, shows that it goes on.
      if (event.type === 'turn/start' || (event.type === 'user/message' && event.data.source.kind === 'user')) {
        if (!this.store.knowsSession(session.id)) return
        if (event.type === 'turn/start') this.ends.delete(session.id)
        this.store.resume(session.id)
        return
      }
      if (event.type !== 'turn/end' && event.type !== 'assistant/message') return
      if (!this.store.knowsSession(session.id) || !this.store.cardOfSession(session.id)) return
      const end = this.ends.get(session.id) ?? {}
      if (event.type === 'turn/end') end.reason = event.data.reason
      else end.text = event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim() || end.text
      this.ends.set(session.id, end)
    }, { global: true })
    ctx.on('agent/status', ({ agent, status }) => {
      if (agent.session.header.origin === 'subagent') {
        if (status === 'idle') this.look(agent)
        return
      }
      if (status === 'running') {
        if (!this.store.knowsSession(agent.id)) return
        this.ends.delete(agent.id)
        this.store.resume(agent.id)
        return
      }
      const end = this.ends.get(agent.id)
      if (!end) return
      end.resting = true
      this.settle(agent.id)
    }, { global: true })
    ctx.on('agent/paused', ({ agent, id }) => {
      // A question of a child agent is one for the card, too.
      const root = rootOf(this.engine, agent.session).id
      if (!this.store.knowsSession(root) || !this.store.cardOfSession(root)) return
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
        for (const [id, { root }] of this.helpers) if (root === agent.id) this.helpers.delete(id)
        if (this.store.knowsSession(agent.id)) {
          this.store.settle(agent.id, 'blocked', { block: { kind: 'interrupted', reason: 'The session was closed while it worked.' } })
        }
      }
    }, { global: true })
  }
}
