/**
 * The part of IndexedDB that the sidebar's drafts use, because jsdom and Bun have none. Transactions run one after another,
 * and end later than the call, as in a browser.
 */
export function fakeIndexedDB() {
  const rows = new Map<string, unknown>()
  const state = { rows, full: false, broken: false }
  let queue = Promise.resolve()
  const request = (): any => ({ result: undefined, error: null })
  const database = {
    createObjectStore() {},
    close() {},
    transaction() {
      const transaction: any = { error: null }
      const work: (() => void)[] = []
      const before = new Map(rows)
      const add = (run: () => unknown): any => {
        const made = request()
        work.push(() => { made.result = run(); made.onsuccess?.() })
        return made
      }
      transaction.objectStore = () => ({
        get: (key: string) => add(() => structuredClone(rows.get(key))),
        put: (value: unknown, key: string) => add(() => { if (state.full) throw new Error('QuotaExceededError'); rows.set(key, structuredClone(value)) }),
        delete: (key: string) => add(() => { rows.delete(key) }),
      })
      queue = queue.then(async () => {
        await Bun.sleep(1)
        try {
          for (let step = work.shift(); step; step = work.shift()) step()
          transaction.oncomplete?.()
        } catch (error) {
          rows.clear()
          for (const [key, value] of before) rows.set(key, value)
          transaction.error = error
          transaction.onabort?.()
        }
      })
      return transaction
    },
  }
  return Object.assign(state, {
    open() {
      const made = request()
      setTimeout(() => {
        if (state.broken) { made.error = new Error('UnknownError'); made.onerror?.(); return }
        made.result = database
        made.onupgradeneeded?.()
        made.onsuccess?.()
      }, 1)
      return made
    },
  })
}
