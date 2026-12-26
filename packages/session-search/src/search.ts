import type SessionSearchService from '@deepseek-ai/dsh-session-search'

type Frame = ReturnType<SessionSearchService['stream']> extends AsyncIterable<infer T> ? T : never
type Hits = Awaited<ReturnType<SessionSearchService['search']>>

/** Between two looks at an index that is still being filled. */
const PAUSE_MS = 250

/**
 * The engine's search, which waits for the index.
 *
 * The engine answers within a quarter of a second from whatever it has indexed so far. Right after a start that is
 * often nothing, and an agent that reads "no matches" does not ask again.
 *
 * @param waitMs - how long to wait at most. After that the answer is what was found, and the tool says that it is partial.
 * @returns a view of `engine` for the search tools. Everything but `search` is the engine's own.
 */
export function patientSearch(engine: SessionSearchService, waitMs: number): SessionSearchService {
  const search: SessionSearchService['search'] = async (query, options) => {
    const until = Date.now() + waitMs
    for (let continuation = options?.continuation ?? false; ; continuation = true) {
      const items: Hits['items'][number][] = []
      let done: Extract<Frame, { type: 'done' }> | undefined
      for await (const frame of engine.stream(query, { ...options, continuation })) {
        if (frame.type === 'matches') items.push(...frame.items)
        else done = frame
      }
      if (!done) throw new Error('the engine ended a session search without a result')
      // `failed` means that only sessions it cannot read are missing. Waiting does not bring those back.
      if (done.complete || done.progress?.state === 'failed' || Date.now() >= until) return { items, hasMore: done.hasMore, complete: done.complete }
      await Bun.sleep(PAUSE_MS)
    }
  }
  return new Proxy(engine, {
    get(target, key) {
      // Cordis keeps a reference to the original service behind a symbol, and would use that instead of this view.
      if (typeof key === 'symbol') return undefined
      if (key === 'search') return search
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) as unknown : value
    },
  })
}
