import { AsyncLocalStorage } from 'node:async_hooks'
import type SessionPersistence from '@deepseek-ai/dsh-session-persistence'
import SessionQuery from '@deepseek-ai/dsh-session-query-sqlite'

type Stored = Awaited<ReturnType<SessionPersistence['list']>>[number]

/** How many sessions the index reads at once. They are all in memory until the batch is done. */
const BATCH = 10

/**
 * The engine's search, limited to the sessions that a question is about.
 *
 * Before its first answer the engine's index reads every stored session of every directory, holds them all in memory,
 * and fails as a whole if a single one is damaged. So the index gets a view of the storage that lists only what this
 * file admitted: the sessions of the directories that were searched, a few at a time, without the damaged ones.
 *
 * @returns `view`, which must be the `sessionPersistence` service where `Search` runs. Everything but the index sees all sessions through it.
 */
export function limitedSearch(stored: SessionPersistence, warn: (message: string) => void): { view: SessionPersistence; Search: typeof SessionQuery } {
  const indexing = new AsyncLocalStorage<true>()
  const admitted = new Map<string, Stored>()
  /** Sessions that could not be read, with the revision that failed. They are tried again once they change. */
  const damaged = new Map<string, Stored['revision']>()

  const view = new Proxy(stored, {
    get(target, key) {
      // Cordis keeps a reference to the original service behind a symbol, and would use that instead of this view.
      if (typeof key === 'symbol') return undefined
      if (key === 'list') return async (options?: Parameters<SessionPersistence['list']>[0]) => indexing.getStore() ? [...admitted.values()] : target.list(options)
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) as unknown : value
    },
  })

  async function admit(wanted: (header: Stored['header']) => boolean, index: () => Promise<unknown>, signal?: AbortSignal): Promise<void> {
    const current = await stored.list(signal && { signal })
    const revisions = new Map<string, Stored['revision']>(current.map(({ header, revision }) => [header.id, revision]))
    for (const [id, { revision }] of admitted) if (revisions.get(id) !== revision) admitted.delete(id)
    const add = async (batch: Stored[]): Promise<void> => {
      signal?.throwIfAborted()
      for (const session of batch) admitted.set(session.header.id, session)
      try {
        await index()
      } catch (error) {
        for (const { header } of batch) admitted.delete(header.id)
        signal?.throwIfAborted()
        // Any other failure is not about these sessions. Leaving them out would turn it into "nothing found".
        if ((error as { code?: unknown }).code !== 'SESSION_QUERY_PERSISTENCE_FAILED') throw error
        const [first, ...others] = batch
        if (first && others.length === 0) {
          damaged.set(first.header.id, first.revision)
          warn(`session ${first.header.id} cannot be read, so searches leave it out: ${error instanceof Error ? error.message : String(error)}`)
        } else for (const session of batch) await add([session])
      }
    }
    const missing = current.filter(({ header, revision }) => wanted(header) && !admitted.has(header.id) && damaged.get(header.id) !== revision)
    while (missing.length > 0) await add(missing.splice(0, BATCH))
  }

  /** One at a time, because the index drops whatever is not admitted at that moment. */
  let last: Promise<unknown> = Promise.resolve()
  function inTurn<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const result = last.then(() => {
      signal?.throwIfAborted()
      return indexing.run(true, work)
    })
    last = result.catch(() => {})
    return result
  }

  class Search extends SessionQuery {
    override searchSessions(...[request, exec]: Parameters<SessionQuery['searchSessions']>): ReturnType<SessionQuery['searchSessions']> {
      const directories = new Set(request.sessionFilters?.flatMap(filter => filter.kind === 'cwd' ? filter.values : []))
      return inTurn(async () => {
        // The next page of a result must come from the same index.
        if (request.cursor === undefined) await admit(header => directories.has(header.cwd ?? null), () => this.update(exec), exec?.signal)
        return super.searchSessions(request, exec)
      }, exec?.signal)
    }

    override searchEvents(...[request, exec]: Parameters<SessionQuery['searchEvents']>): ReturnType<SessionQuery['searchEvents']> {
      return inTurn(async () => {
        if (request.cursor === undefined) await admit(header => header.id === request.sessionId, () => this.update(exec), exec?.signal)
        return super.searchEvents(request, exec)
      }, exec?.signal)
    }

    /** Any search brings the index up to date first. */
    private update(exec: Parameters<SessionQuery['searchSessions']>[1]): Promise<unknown> {
      return super.searchSessions({ query: 'a', limit: 1 }, exec)
    }
  }
  return { view, Search }
}
