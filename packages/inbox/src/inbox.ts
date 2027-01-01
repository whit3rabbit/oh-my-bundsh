/** Reads the repositories of the user, and keeps what it read in memory only. */
import { cardOf } from './card.ts'
import type { Bot, Cards, EventReader, ForgeEvent } from './engine.ts'
import { itemOf } from './mention.ts'
import { DAYS, type Change, type Item, type Snapshot, type Source } from './shared.ts'
import { InboxError, keyOf, type Store, type Watched } from './store.ts'

/** Several open pages, or a page that is opened again, do not ask the host again within this time. */
const FRESH_MS = 60_000
const TIMEOUT_MS = 90_000
const PARALLEL = 3
const ACCOUNT = /^@?([\w.-]{1,100}(?:\[bot\])?)$/u

interface Checked { events: readonly ForgeEvent[]; truncated: boolean; since: number; checkedAt: number | null; triedAt: number; error: string | null }

export class Inbox {
  readonly #checked = new Map<string, Checked>()
  readonly #running = new Map<string, { promise: Promise<void>; abort: AbortController }>()

  /** @param reader - asked for each time, as `cards` is: the plugins behind them can be turned on and off. */
  constructor(private readonly store: Store, private readonly reader: () => EventReader | undefined, private readonly cards: () => Cards | undefined, private readonly stopped: AbortSignal, private readonly now: () => number = Date.now, private readonly bot: () => Bot | undefined = () => undefined) {}

  /** @param again - whether to ask the hosts even if the last answer is fresh. */
  async read(again: boolean): Promise<Snapshot> {
    const reader = this.reader()
    const listed = this.store.list()
    if (reader !== undefined) {
      const queue = [...listed]
      const work = async (): Promise<void> => {
        for (let next = queue.shift(); next; next = queue.shift()) await this.#check(reader, next.key, next.repository, again)
      }
      await Promise.all(Array.from({ length: PARALLEL }, work))
    }
    const bot = this.bot()
    const tokens = new Set<string>()
    if (bot) await Promise.all(listed.map(async ({ key, repository, account }) => { if (await bot.has(repository, account)) tokens.add(key) }))
    return this.#snapshot(reader !== undefined, tokens, listed)
  }

  /** @returns the number of the card, if one was made. */
  change(change: Change): number | undefined {
    switch (change.action) {
      case 'add': {
        const reader = this.reader()
        if (reader === undefined) throw new InboxError('Turn on GitHub, GitLab & Gitea under Settings > Git first.')
        const repository = reader.repository(change.address)
        if (repository === undefined) throw new InboxError('That is not the address of a repository on a known host. You can add hosts under Settings > Git.')
        const account = ACCOUNT.exec(change.account.trim())?.[1]
        if (account === undefined) throw new InboxError('Enter the name of one account, such as my-bot.')
        this.store.add(repository, account)
        const key = keyOf(repository)
        this.#abortRunning(key)
        this.#checked.delete(key)
        return
      }
      case 'remove':
        this.store.remove(change.key)
        this.#abortRunning(change.key)
        this.#checked.delete(change.key)
        return
      case 'done':
        this.store.mark(change.key, change.id, change.done)
        return
      case 'card': return this.#card(change)
    }
  }

  /** An entry as the page shows it, with its whole text, if it is still there. */
  entry(key: string, id: string): { watched: Watched; event: ForgeEvent; item: Item } {
    const watched = this.store.list().find(entry => entry.key === key)
    const { events = [], since = 0 } = this.#checked.get(key) ?? {}
    const event = events.find(other => other.id === id)
    const item = watched && event && itemOf(event, watched.account, since, new Set())
    if (!item) throw new InboxError('That entry is not in the inbox any more. Press Check now.')
    return { watched, event, item }
  }

  /** Only a click of the user may lead here. Nothing in it waits, so two clicks cannot make two cards. */
  #card({ key, id, board }: Extract<Change, { action: 'card' }>): number {
    const cards = this.cards()
    if (cards === undefined) throw new InboxError('Turn on the plugin Kanban first.')
    const { watched, event, item } = this.entry(key, id)
    const old = watched.cards[id]
    if (old !== undefined && cards.has(old)) throw new InboxError(`Card ${old} was made of it already.`)
    let card: number
    try {
      card = cards.add(board, cardOf(watched.repository, watched.account, item.reason, event))
    } catch (error) {
      throw new InboxError(error instanceof Error ? error.message : String(error))
    }
    this.store.mark(key, id, true, card)
    return card
  }

  #abortRunning(key: string): void {
    const running = this.#running.get(key)
    if (running) {
      running.abort.abort()
      this.#running.delete(key)
    }
  }

  #check(reader: EventReader, key: string, repository: Source['repository'], again: boolean): Promise<void> {
    const old = this.#checked.get(key)
    const running = this.#running.get(key)
    if (running !== undefined) return running.promise
    if (!again && old !== undefined && this.now() - old.triedAt < FRESH_MS) return Promise.resolve()
    const since = this.now() - DAYS * 24 * 60 * 60_000
    const abort = new AbortController()
    const promise = (async () => {
      try {
        const { events, truncated } = await reader.recent(repository, new Date(since), AbortSignal.any([this.stopped, abort.signal, AbortSignal.timeout(TIMEOUT_MS)]))
        if (!abort.signal.aborted && this.#running.get(key)?.abort === abort) {
          this.#checked.set(key, { events, truncated, since, checkedAt: this.now(), triedAt: this.now(), error: null })
        }
      } catch (error) {
        if (!abort.signal.aborted && this.#running.get(key)?.abort === abort) {
          const message = error instanceof Error && error.name === 'TimeoutError' ? 'The host took too long to answer.' : error instanceof Error ? error.message : String(error)
          this.#checked.set(key, { events: [], truncated: false, since, checkedAt: null, ...old, triedAt: this.now(), error: message })
        }
      } finally {
        if (this.#running.get(key)?.abort === abort) this.#running.delete(key)
      }
    })()
    this.#running.set(key, { promise, abort })
    return promise
  }

  #snapshot(available: boolean, tokens: ReadonlySet<string>, listed: readonly Watched[]): Snapshot {
    const cards = this.cards()
    const sources = listed.map(({ key, repository, account, done, cards: made }): Source => {
      const { events = [], truncated = false, since = 0, checkedAt = null, error = null } = this.#checked.get(key) ?? {}
      const ids = new Set(done)
      return { key, repository, account, bot: tokens.has(key), truncated, checkedAt, error, items: events.flatMap(event => itemOf(event, account, since, ids, made[event.id] !== undefined && cards?.has(made[event.id]!) ? made[event.id] : null) ?? []) }
    })
    return { available, boards: cards?.boards() ?? null, sources }
  }
}
