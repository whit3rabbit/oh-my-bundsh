/** Reads the repositories of the user, and keeps what it read in memory only. */
import type { EventReader, ForgeEvent } from './engine.ts'
import { itemOf } from './mention.ts'
import { DAYS, type Change, type Snapshot, type Source } from './shared.ts'
import { InboxError, keyOf, type Store } from './store.ts'

/** Several open pages, or a page that is opened again, do not ask the host again within this time. */
const FRESH_MS = 60_000
const TIMEOUT_MS = 90_000
const PARALLEL = 3
const ACCOUNT = /^@?([\w.-]{1,100}(?:\[bot\])?)$/u

interface Checked { events: readonly ForgeEvent[]; truncated: boolean; since: number; checkedAt: number | null; triedAt: number; error: string | null }

export class Inbox {
  readonly #checked = new Map<string, Checked>()
  readonly #running = new Map<string, Promise<void>>()

  /** @param reader - asked for each time: the forge plugin can be turned on and off. */
  constructor(private readonly store: Store, private readonly reader: () => EventReader | undefined, private readonly stopped: AbortSignal, private readonly now: () => number = Date.now) {}

  /** @param again - whether to ask the hosts even if the last answer is fresh. */
  async read(again: boolean): Promise<Snapshot> {
    const reader = this.reader()
    if (reader !== undefined) {
      const queue = [...this.store.list()]
      const work = async (): Promise<void> => {
        for (let next = queue.shift(); next; next = queue.shift()) await this.#check(reader, next.key, next.repository, again)
      }
      await Promise.all(Array.from({ length: PARALLEL }, work))
    }
    return this.#snapshot(reader !== undefined)
  }

  change(change: Change): void {
    switch (change.action) {
      case 'add': {
        const reader = this.reader()
        if (reader === undefined) throw new InboxError('Turn on the plugin GitHub & GitLab first.')
        const repository = reader.repository(change.address)
        if (repository === undefined) throw new InboxError('That is not the address of a repository on a known host. You can add hosts under Settings > GitHub & GitLab.')
        const account = ACCOUNT.exec(change.account.trim())?.[1]
        if (account === undefined) throw new InboxError('Enter the name of one account, such as my-bot.')
        this.store.add(repository, account)
        this.#checked.delete(keyOf(repository))
        return
      }
      case 'remove':
        this.store.remove(change.key)
        this.#checked.delete(change.key)
        return
      case 'done':
        this.store.mark(change.key, change.id, change.done)
    }
  }

  #check(reader: EventReader, key: string, repository: Source['repository'], again: boolean): Promise<void> {
    const old = this.#checked.get(key)
    const running = this.#running.get(key)
    if (running !== undefined) return running
    if (!again && old !== undefined && this.now() - old.triedAt < FRESH_MS) return Promise.resolve()
    const since = this.now() - DAYS * 24 * 60 * 60_000
    const run = (async () => {
      try {
        const { events, truncated } = await reader.recent(repository, new Date(since), AbortSignal.any([this.stopped, AbortSignal.timeout(TIMEOUT_MS)]))
        this.#checked.set(key, { events, truncated, since, checkedAt: this.now(), triedAt: this.now(), error: null })
      } catch (error) {
        const message = error instanceof Error && error.name === 'TimeoutError' ? 'The host took too long to answer.' : error instanceof Error ? error.message : String(error)
        this.#checked.set(key, { events: [], truncated: false, since, checkedAt: null, ...old, triedAt: this.now(), error: message })
      } finally {
        this.#running.delete(key)
      }
    })()
    this.#running.set(key, run)
    return run
  }

  #snapshot(available: boolean): Snapshot {
    const sources = this.store.list().map(({ key, repository, account, done }): Source => {
      const { events = [], truncated = false, since = 0, checkedAt = null, error = null } = this.#checked.get(key) ?? {}
      const ids = new Set(done)
      return { key, repository, account, truncated, checkedAt, error, items: events.flatMap(event => itemOf(event, account, since, ids) ?? []) }
    })
    return { available, sources }
  }
}
