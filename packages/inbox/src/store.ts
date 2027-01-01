/** Which repositories the user added, and which entries are done. No title or text is ever written to disk. */
import { Database } from 'bun:sqlite'
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Repository } from './shared.ts'

export interface Watched { readonly key: string; readonly repository: Repository; readonly account: string; readonly done: readonly string[]; /** The cards that were made of entries, by the entry's id. */ readonly cards: Readonly<Record<string, number>> }

export class InboxError extends Error {
  constructor(message: string, readonly retryable = true) { super(message) }
}

const MAX_REPOSITORIES = 50
/** An entry leaves the inbox after two weeks, or when it is closed. This is far more than one can hold. */
const MAX_DONE = 5_000

export const keyOf = ({ host, owner, name }: Repository): string => `${host}/${owner}/${name}`.toLowerCase()

const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''

function watched(value: unknown): Watched {
  const { repository, account, done, cards = {} } = Object(value) as Partial<Watched>
  const { forge, host, owner, name } = Object(repository) as Partial<Repository>
  if (!isText(forge) || !isText(host) || !isText(owner) || !isText(name) || !isText(account) || !Array.isArray(done) || !done.every(isText)
    || typeof cards !== 'object' || cards === null || !Object.values(cards).every(Number.isSafeInteger)) throw new Error('an entry is not complete')
  const clean = { forge, host, owner, name }
  return { key: keyOf(clean), repository: clean, account, done, cards }
}

export class Store {
  readonly #file: string
  readonly #lockFile: string
  #cache: { mtimeMs: number; size: number; value: readonly Watched[] } | undefined
  constructor(private readonly directory: string) {
    this.#file = join(directory, 'inbox.json')
    this.#lockFile = join(directory, 'inbox.lock')
  }

  /** Serializes read-modify-write across bundsh processes sharing the same home. */
  #withLock<T>(work: () => T): T {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    closeSync(openSync(this.#lockFile, 'a', 0o600))
    const lock = new Database(this.#lockFile, { readwrite: true, create: false })
    try {
      lock.run('PRAGMA busy_timeout = 5000')
      lock.run('BEGIN EXCLUSIVE')
      const result = work()
      lock.run('COMMIT')
      return result
    } finally {
      lock.close()
    }
  }

  /** Read when changed on disk (checked via statSync so polls skip re-parsing unchanged JSON). */
  list(): readonly Watched[] {
    let info
    try {
      info = statSync(this.#file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.#cache = undefined
        return []
      }
      throw error
    }
    if (this.#cache !== undefined && this.#cache.mtimeMs === info.mtimeMs && this.#cache.size === info.size) {
      return this.#cache.value
    }
    let text: string
    try {
      text = readFileSync(this.#file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.#cache = undefined
        return []
      }
      throw error
    }
    try {
      const { repositories } = JSON.parse(text) as { repositories?: unknown }
      if (!Array.isArray(repositories)) throw new Error('it has no list')
      const value = repositories.map(watched)
      this.#cache = { mtimeMs: info.mtimeMs, size: info.size, value }
      return value
    } catch (error) {
      // Never replaced by an empty one: that would forget what the user chose.
      throw new InboxError(`${this.#file} cannot be read (${error instanceof Error ? error.message : String(error)}). Repair or delete it.`)
    }
  }

  add(repository: Repository, account: string): void {
    this.#withLock(() => {
      const all = this.list()
      const key = keyOf(repository)
      const old = all.find(entry => entry.key === key)
      if (old === undefined && all.length >= MAX_REPOSITORIES) throw new InboxError(`The inbox holds at most ${MAX_REPOSITORIES} repositories.`)
      this.#write([...all.filter(entry => entry !== old), { key, repository, account, done: old?.done ?? [], cards: old?.cards ?? {} }])
    })
  }

  remove(key: string): void {
    this.#withLock(() => {
      this.#write(this.list().filter(entry => entry.key !== key))
    })
  }

  /** @param card - the one that was made of the entry just now. */
  mark(key: string, id: string, done: boolean, card?: number): void {
    this.#withLock(() => {
      const all = this.list()
      if (!all.some(entry => entry.key === key)) throw new InboxError('That repository is not in the inbox any more.')
      this.#write(all.map(entry => entry.key !== key ? entry : { ...entry, done: [...entry.done.filter(other => other !== id), ...done ? [id] : []].slice(-MAX_DONE), ...card !== undefined && { cards: { ...entry.cards, [id]: card } } }))
    })
  }

  /** Whole or not at all, and only for the user. */
  #write(entries: readonly Watched[]): void {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    const next = `${this.#file}.${randomUUID()}`
    try {
      writeFileSync(next, `${JSON.stringify({ repositories: entries.map(({ repository, account, done, cards }) => ({ repository, account, done, ...Object.keys(cards).length > 0 && { cards } })) }, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
      chmodSync(next, 0o600)
      renameSync(next, this.#file)
    } catch (error) {
      rmSync(next, { force: true })
      throw error
    }
  }
}
