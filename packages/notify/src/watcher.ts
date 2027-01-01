/** Decides when a session deserves a notification. It knows nothing about the browser, so that a test can drive it. */

/** What the engine's status table says about a session, as far as it matters here. */
export interface Status {
  readonly running?: boolean | undefined
  readonly pendingInteraction?: { readonly key: string; readonly kind: string } | undefined
  readonly completionUnread?: boolean
  readonly completionFailed?: boolean
}
export type Statuses<Id extends string> = ReadonlyMap<Id, Status>

/** Why a session deserves one. They are compared with each other, so they stay English: the client shows each in the language of the user. */
export type Reason = 'Needs your approval' | 'Has a question' | 'Has a plan to review' | 'Needs you' | 'Failed' | 'Finished'

export interface Page<Id extends string> {
  /** Whether the user is looking at this session now, in this tab. */
  viewing(id: Id): boolean
  /** A child agent or a side chat. It reports its end to its parent, which has a state of its own. */
  isChild(id: Id): boolean
  /** Show it, and return what takes it back. */
  show(id: Id, reason: Reason): (() => void) | undefined
  /** Tell the other tabs that the user knows about this session, so that they stay quiet. */
  tell(id: Id): void
}

/** Auto mode or another tab may answer within this time. It also lets the user's own look at a session arrive. */
const SETTLE = 1_000
/** Tabs wait for different times, so that the first one can tell the others. */
const SPREAD = 400
/** How long the word of another tab counts. The same event reaches the tabs at slightly different times. */
const TOLD = 2_000

const REASONS: ReadonlyMap<string, Reason> = new Map([['approval', 'Needs your approval'], ['question', 'Has a question'], ['plan-review', 'Has a plan to review']])

export class Watcher<Id extends string> {
  #statuses: Statuses<Id>
  /** Sessions that worked since their last notification. Without it, marking a session as unread would look like an end. */
  readonly #worked = new Set<Id>()
  readonly #ended = new Set<Id>()
  readonly #waiting = new Map<Id, ReturnType<typeof setTimeout>>()
  readonly #shown = new Map<Id, { reason: Reason; close: () => void }>()
  readonly #told = new Map<Id, number>()

  /** What `statuses` says already is old news. */
  constructor(statuses: Statuses<Id>, private readonly page: Page<Id>) {
    this.#statuses = statuses
    for (const [id, { running }] of statuses) if (running) this.#worked.add(id)
  }

  update(statuses: Statuses<Id>): void {
    const before = this.#statuses
    this.#statuses = statuses
    for (const [id, now] of statuses) {
      const old = before.get(id)
      if (now.running && !old?.running) this.#worked.add(id)
      const stopped = old?.running === true && !now.running
      // The user saw it end.
      if (stopped && this.page.viewing(id)) {
        this.#worked.delete(id)
        this.#ended.delete(id)
      }
      // An end that nobody read stays unread through later turns, so the mark alone does not show that those ended.
      const again = stopped && this.#ended.has(id)
      if (!now.completionUnread) this.#ended.delete(id)
      else if ((((stopped || !old?.completionUnread) && this.#worked.delete(id)) || again) && !this.page.isChild(id)) {
        this.#ended.add(id)
        this.#wait(id)
      }
      if (now.pendingInteraction && now.pendingInteraction.key !== old?.pendingInteraction?.key) {
        if (this.page.viewing(id)) this.page.tell(id)
        else this.#wait(id)
      }
    }
    for (const [id, { reason, close }] of this.#shown) {
      if (this.#reason(id) === reason) continue
      this.#shown.delete(id)
      close()
    }
    for (const id of this.#worked) if (!statuses.has(id)) this.#worked.delete(id)
    for (const id of this.#ended) if (!statuses.has(id)) this.#ended.delete(id)
    for (const id of [...this.#waiting.keys()]) if (!statuses.has(id)) this.#cancel(id)
    const cutoff = Date.now() - TOLD
    for (const [id, at] of this.#told) if (at < cutoff) this.#told.delete(id)
  }

  /** Another tab showed this session, or the user is looking at it there. */
  told(id: Id): void {
    this.#told.set(id, Date.now())
    this.#cancel(id)
  }

  stop(): void {
    for (const id of [...this.#waiting.keys()]) this.#cancel(id)
    for (const { close } of this.#shown.values()) close()
    this.#shown.clear()
  }

  #cancel(id: Id): void {
    clearTimeout(this.#waiting.get(id))
    this.#waiting.delete(id)
  }

  #wait(id: Id): void {
    if (Date.now() - (this.#told.get(id) ?? -Infinity) < TOLD) return
    this.#cancel(id)
    this.#waiting.set(id, setTimeout(() => {
      this.#waiting.delete(id)
      const reason = this.#reason(id)
      if (reason === undefined || this.page.viewing(id)) return
      this.#shown.get(id)?.close()
      this.#shown.delete(id)
      const close = this.page.show(id, reason)
      if (!close) return
      this.#shown.set(id, { reason, close })
      this.page.tell(id)
    }, SETTLE + Math.random() * SPREAD))
  }

  /** Why the session deserves one now. */
  #reason(id: Id): Reason | undefined {
    const status = this.#statuses.get(id)
    if (status?.pendingInteraction) return REASONS.get(status.pendingInteraction.kind) ?? 'Needs you'
    // It may have gone on with a queued message.
    if (!status || status.running || !this.#ended.has(id)) return undefined
    return status.completionFailed ? 'Failed' : 'Finished'
  }
}
