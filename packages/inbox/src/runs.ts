/** Lets a session work on an entry, in a worktree of its own, until it is done, reaches a limit or is stopped. */
import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { cardOf, nameOf } from './card.ts'
import { relative, sep } from 'node:path'
import { confine, isRunSession, newSessionId, type Hold } from './confine.ts'
import type { AgentLike, Engine, Worktrees } from './engine.ts'
import type { Inbox } from './inbox.ts'
import type { NewRun, RunLog } from './log.ts'
import type { Prepared, RunChange, RunStatus, RunsView } from './shared.ts'
import { InboxError, type Store } from './store.ts'

const TICK_MS = 1_000
/** How long a stopped session may take to rest before the run counts as over. */
const REST_MS = 10_000
const MAX_PREPARED = 20
const NOTICE = 'You work in a new Git worktree of this project, which starts from its last commit. You can read and change the files in it. You cannot run commands, go online or use other files, and nobody answers questions while you work. Leave your changes uncommitted. At the end, say what you changed, what you could not check, and what I should look at.'

interface Active {
  readonly id: number
  readonly session: string
  readonly startedAt: number
  /** Ends the making of the session and its worktree. */
  readonly making: AbortController
  /** Why it has to end, from the moment that is known until its session rests. */
  ending?: { readonly status: RunStatus; readonly reason: string; readonly at: number }
  end?: { readonly kind: string; readonly error?: { readonly message?: string } }
}
interface SessionEvent { type: string; data: { reason?: Active['end']; usage?: Record<string, number | undefined>; message?: { content?: readonly { type: string; text?: string }[] } } }

const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

function outcomeOf(end: NonNullable<Active['end']>): [RunStatus, string?] {
  switch (end.kind) {
    case 'completed': return ['done']
    case 'error': return ['failed', end.error?.message || 'The session failed.']
    case 'max-tokens': return ['failed', 'The answer reached the limit of the model.']
    default: return ['stopped', 'Its session was stopped.']
  }
}

export class Runs {
  readonly #prepared = new Map<string, Omit<NewRun, 'session' | 'workspace'> & { text: string; key: string }>()
  #active: Active | undefined
  /** What each run said last. Only in memory, because it can quote others. */
  readonly answers = new Map<string, string>()

  /** @param worktrees - asked for each time: the plugin can be turned on and off. */
  constructor(
    private readonly engine: Engine, private readonly inbox: Inbox, private readonly store: Store, private readonly log: RunLog,
    private readonly worktrees: () => Worktrees | undefined, private readonly now: () => number = Date.now,
  ) {}

  view(): RunsView {
    const { workspaceRegistry: { environments, list } } = this.engine
    const workspaces = list.call(this.engine.workspaceRegistry).map(({ id, title, defaultEnvironmentId }) => ({ id, title, folder: environments.mainDirectory(defaultEnvironmentId) }))
    return { available: this.worktrees() !== undefined, workspaces, limits: this.log.limits(), used: this.log.used(), runs: this.log.list() }
  }

  /** Only a click of the user may lead here. */
  change(change: RunChange): RunsView | Prepared {
    switch (change.action) {
      case 'view': break
      case 'prepare': return this.#prepare(change.key, change.id)
      case 'start':
        this.#start(change.prepared, change.workspace)
        break
      case 'stop':
        this.log.askToStop(change.run)
        if (this.#active?.id === change.run) this.#stop('stopped', 'You stopped it.')
        break
      case 'limits': this.log.setLimits(change.limits)
    }
    return this.view()
  }

  /** What the user reads is what is sent: it is kept here, because the entry can change in the meantime. */
  #prepare(key: string, id: string): Prepared {
    const { watched: { repository, account }, event, item } = this.inbox.entry(key, id)
    const { title, body, writer } = cardOf(repository, account, item.reason, event, NOTICE)
    const prepared = randomUUID()
    const text = `${title}\n\n${body}`
    const name = `${writer.login} on ${writer.host}`
    this.#prepared.set(prepared, { key, repository: key, entry: id, what: nameOf(repository, event.request, event.number), writer: name, writerId: event.author?.id ?? null, number: event.number, request: event.request, text })
    for (const old of [...this.#prepared.keys()].slice(0, -MAX_PREPARED)) this.#prepared.delete(old)
    return { prepared, text, writer: name }
  }

  #start(prepared: string, workspace: string): void {
    const wanted = this.#prepared.get(prepared)
    if (wanted === undefined) throw new InboxError('Open the entry again: what you saw is not known any more.')
    if (!this.worktrees()) throw new InboxError('Turn on the plugin Project picker first.')
    if (!this.engine.workspaceRegistry.list().some(({ id }) => id === workspace)) throw new InboxError('There is no such workspace.')
    const { text, key, ...entry } = wanted
    if (!this.store.list().some(watched => watched.key === key)) throw new InboxError('That repository is not in the inbox any more.')
    const session = newSessionId()
    const id = this.log.begin({ ...entry, session, workspace })
    this.#prepared.delete(prepared)
    const active: Active = this.#active = { id, session, startedAt: this.now(), making: new AbortController() }
    this.#startTimer()
    // The page does not wait: a checkout of a large repository takes minutes.
    void this.#work(active, workspace, text).catch((error: unknown) => {
      this.#finish(active, active.ending?.status ?? 'failed', active.ending?.reason ?? messageOf(error))
    })
    try { this.store.mark(key, entry.entry, true) } catch { /* The run has already started and holds the lock. */ }
  }

  async #work(active: Active, workspaceId: string, text: string): Promise<void> {
    const { sessionController } = this.engine
    // `opened` makes the worktree meanwhile. The preset is one whose tools the confinement knows.
    await sessionController.create({ sessionId: active.session, workspaceId, agentPreset: 'standard' })
    active.making.signal.throwIfAborted()
    this.log.working(active.id)
    await sessionController.prompt({ sessionId: active.session, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text }] }, active.making.signal)
    // It was stopped just before the session got the text.
    if (active.ending) this.engine.agents.get(active.session)?.cancel({ kind: 'user' })
  }

  /** The engine waits for this before the session gets any message, also when it is opened again later. */
  async #opened(agent: AgentLike): Promise<void> {
    const active = this.#active?.session === agent.id ? this.#active : undefined
    const hold: Hold = {
      root: undefined,
      // Also later, when the user goes on with the session.
      writes: (path) => {
        const rel = relative(hold.root!, path).split(sep).join('/')
        if (rel !== '') this.log.wrote(agent.id, rel)
      },
      refused: () => { if (this.#active?.session === agent.id) this.log.count(this.#active.id, { refused: 1 }) },
      asked: () => { if (this.#active?.session === agent.id) this.#stop('needs-you', 'It asked for wider permissions, which a run never gets.') },
    }
    confine(agent, session => this.engine.sandboxPolicy.overrideOf(session), hold)
    if (active === undefined) {
      hold.root = this.log.worktreeOf(agent.id)
      return
    }
    const worktrees = this.worktrees()
    if (!worktrees) throw new InboxError('Turn on the plugin Project picker first.')
    const { path, branch, baseCommit } = await worktrees.create(agent, {}, active.making.signal)
    const root = realpathSync.native(path)
    this.log.place(active.id, root, branch, baseCommit)
    hold.root = root
  }

  /** Every listener is global, because sessions belong to other parts of the engine. */
  follow(ctx: Context): void {
    const on = ctx.on.bind(ctx) as unknown as (name: string, listener: (...args: never[]) => unknown, options: { global: true }) => void
    on('agent/created', async ({ agent }: { agent: AgentLike }) => { if (isRunSession(agent.id)) await this.#opened(agent) }, { global: true })
    on('session/event', ({ id }: { id: string }, { type, data }: SessionEvent) => {
      if (type === 'assistant/message' && isRunSession(id)) {
        const said = data.message?.content?.flatMap(block => block.type === 'text' && block.text ? [block.text] : []).join('\n\n')
        if (said) {
          this.answers.delete(id)
          this.answers.set(id, said)
        }
        for (const old of [...this.answers.keys()].slice(0, -MAX_PREPARED)) this.answers.delete(old)
      }
      const active = this.#active
      if (active?.session !== id) return
      if (type === 'turn/end' && data.reason) active.end = data.reason
      const usage = type === 'assistant/message' ? data.usage : undefined
      if (!usage) return
      this.log.count(active.id, { tokens: ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'].reduce((sum, name) => sum + (usage[name] ?? 0), 0) })
      this.#check(active)
    }, { global: true })
    on('agent/status', ({ agent, status }: { agent: AgentLike; status: string }) => {
      const active = this.#active
      if (active?.session !== agent.id || status === 'running') return
      if (active.ending) this.#finish(active, active.ending.status, active.ending.reason)
      else if (active.end) this.#finish(active, ...outcomeOf(active.end))
    }, { global: true })
    // Nobody may be there to answer, and an approval would widen what the session may do.
    on('agent/paused', ({ agent }: { agent: AgentLike }) => {
      if (this.#active?.session === agent.id) this.#stop('needs-you', 'It asked for something that needs your answer.')
    }, { global: true })
    on('agent/disposed', ({ agent }: { agent: AgentLike }) => {
      const active = this.#active
      // While it is made, the error says more.
      if (active?.session === agent.id && this.log.worktreeOf(agent.id) !== undefined) {
        this.#finish(active, active.ending?.status ?? 'interrupted', active.ending?.reason ?? 'Its session was closed while it worked.')
      }
    }, { global: true })
    ctx.effect(() => {
      return () => {
        this.#stopTimer()
        if (this.#active) this.#finish(this.#active, 'interrupted', 'bundsh ended while it worked.')
        this.log.close()
      }
    }, 'bundsh-inbox: runs')
  }

  #timer: ReturnType<typeof setInterval> | undefined

  #startTimer(): void {
    this.#timer ??= setInterval(() => { if (this.#active) this.#check(this.#active) }, TICK_MS)
  }

  #stopTimer(): void {
    if (this.#timer === undefined) return
    clearInterval(this.#timer)
    this.#timer = undefined
  }

  #check(active: Active): void {
    if (active.ending) {
      if (this.now() - active.ending.at > REST_MS) this.#finish(active, active.ending.status, active.ending.reason)
      return
    }
    const { minutes, tokens } = this.log.limits()
    if (this.log.mustStop(active.id)) this.#stop('stopped', 'You stopped it.')
    else if (this.now() - active.startedAt > minutes * 60_000) this.#stop('limit', `It worked for ${minutes} minutes, which is the limit you set.`)
    else if (this.log.used().tokens >= tokens) this.#stop('limit', 'The runs of the last 24 hours reached the limit of tokens you set.')
  }

  /** Final: what waits in the session is dropped too, and nothing starts the run again. */
  #stop(status: RunStatus, reason: string): void {
    const active = this.#active
    if (!active || active.ending) return
    active.ending = { status, reason, at: this.now() }
    active.making.abort(new InboxError(reason))
    this.engine.agents.get(active.session)?.cancel({ kind: 'user' })
  }

  #finish(active: Active, status: RunStatus, reason?: string): void {
    if (this.#active !== active) return
    this.#active = undefined
    this.#stopTimer()
    this.log.end(active.id, status, reason)
  }
}
