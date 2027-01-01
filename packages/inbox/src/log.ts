/**
 * Which runs there were, who asked for them and what they used, and the limits. In SQLite, because several bundsh
 * processes share the limits. A row names an entry of the inbox, but never holds its text.
 */
import { Database } from 'bun:sqlite'
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { LIMIT_RANGES, type Limits, type Run, type RunStatus } from './shared.ts'
import { InboxError } from './store.ts'

const DAY_MS = 24 * 60 * 60_000
const SHOWN = 20
const DEFAULTS: Limits = { runs: 10, minutes: 30, tokens: 5_000_000 }

/** Each entry brings the file from its index to the next version. Never change one that was released. */
const MIGRATIONS = [`
  CREATE TABLE runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL UNIQUE, repository TEXT NOT NULL, entry TEXT NOT NULL, what TEXT NOT NULL,
    writer TEXT NOT NULL, writer_id TEXT, started_by TEXT NOT NULL, workspace TEXT NOT NULL, worktree TEXT, branch TEXT,
    started_at INTEGER NOT NULL, ended_at INTEGER, status TEXT NOT NULL, reason TEXT,
    tokens INTEGER NOT NULL DEFAULT 0, refused INTEGER NOT NULL DEFAULT 0, stop INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX runs_by_time ON runs(started_at);
  CREATE TABLE limits (id INTEGER PRIMARY KEY CHECK (id = 1), runs INTEGER NOT NULL, minutes INTEGER NOT NULL, tokens INTEGER NOT NULL) STRICT;
`, `
  ALTER TABLE runs ADD COLUMN number INTEGER;
  ALTER TABLE runs ADD COLUMN request INTEGER;
  ALTER TABLE runs ADD COLUMN base TEXT;
  -- The address of what was sent, 'unknown' with a mark from the moment it is on its way, or null.
  ALTER TABLE runs ADD COLUMN reply TEXT;
  ALTER TABLE runs ADD COLUMN draft TEXT;
  CREATE TABLE written (run INTEGER NOT NULL REFERENCES runs(id), path TEXT NOT NULL, PRIMARY KEY (run, path)) STRICT, WITHOUT ROWID;
`]

export interface NewRun {
  readonly session: string; readonly repository: string; readonly entry: string; readonly what: string
  readonly writer: string; readonly writerId: string | null; readonly workspace: string
  /** Of the issue or request, where an answer goes. */
  readonly number: number; readonly request: boolean
}
/** What is needed to send something about a run. */
export interface Origin {
  readonly repository: string; readonly session: string; readonly what: string; readonly number: number; readonly request: boolean
  readonly worktree: string; readonly base: string; readonly files: readonly string[]; readonly reply: string | null; readonly draft: string | null
}
interface Row {
  id: number; what: string; writer: string; session: string; branch: string | null; started_at: number; ended_at: number | null
  status: RunStatus; reason: string | null; tokens: number; refused: number
  repository: string; files: number; reply: string | null; draft: string | null
}

const UNKNOWN = 'unknown'
/** Whether the user should look at the host first: something was on its way, and nobody knows whether it arrived. */
export const isUnclear = (where: string | null): boolean => where?.split(' ')[0] === UNKNOWN
const withoutMark = (where: string | null): string | null => isUnclear(where) ? UNKNOWN : where

export class RunLog {
  #db: Database | undefined
  /** Held while a run of this process works. It ends with the process, however that ends. */
  #lock: Database | undefined

  constructor(private readonly directory: string, private readonly now: () => number = Date.now) {}

  get #file(): string { return join(this.directory, 'runs.db') }

  /** @param make - whether to make the file. Until the first run there is none. */
  #open(make: boolean): Database | undefined {
    if (this.#db) return this.#db
    if (!make && !existsSync(this.#file)) return undefined
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    // SQLite would make them readable for everyone.
    for (const file of [this.#file, this.#lockFile]) closeSync(openSync(file, 'a', 0o600))
    const db = new Database(this.#file, { strict: true })
    try {
      db.run('PRAGMA busy_timeout = 5000')
      db.run('PRAGMA journal_mode = WAL')
      db.transaction(() => {
        const { user_version: version } = db.query('PRAGMA user_version').get() as { user_version: number }
        if (version > MIGRATIONS.length) throw new InboxError('The log of the runs was written by a newer version of bundsh.')
        for (const migration of MIGRATIONS.slice(version)) db.run(migration)
        db.run(`PRAGMA user_version = ${MIGRATIONS.length}`)
      }).immediate()
    } catch (error) {
      db.close()
      throw error
    }
    return this.#db = db
  }

  get #lockFile(): string { return join(this.directory, 'run.lock') }

  /** @returns whether no process has a run now. */
  #take(): Database | undefined {
    const lock = new Database(this.#lockFile, { readwrite: true, create: false })
    try {
      lock.run('BEGIN EXCLUSIVE')
      return lock
    } catch {
      lock.close()
      return undefined
    }
  }

  close(): void {
    this.#lock?.close()
    this.#db?.close()
    this.#lock = this.#db = undefined
  }

  #lastRecoveryAt = 0
  #cachedLimits: { value: Limits; version: number } | undefined

  /** Rows of a bundsh that ended while its run worked. Rate-limited so polls do not churn SQLite locks. */
  #recover(db: Database, force = false): void {
    const now = this.now()
    if (!force && now - this.#lastRecoveryAt < 10_000) return
    this.#lastRecoveryAt = now
    if (this.#lock || db.query('SELECT 1 FROM runs WHERE ended_at IS NULL').get() === null) return
    const lock = this.#take()
    if (!lock) return
    try {
      db.query(`UPDATE runs SET status = 'interrupted', reason = 'bundsh ended while it worked.', ended_at = ? WHERE ended_at IS NULL`).run(now)
    } finally {
      lock.close()
    }
  }

  limits(): Limits {
    const db = this.#open(false)
    if (!db) return DEFAULTS
    const version = (db.query('PRAGMA data_version').get() as { data_version: number }).data_version
    if (this.#cachedLimits !== undefined && this.#cachedLimits.version === version) return this.#cachedLimits.value
    const value = db.query('SELECT runs, minutes, tokens FROM limits').get() as Limits | null ?? DEFAULTS
    this.#cachedLimits = { value, version }
    return value
  }

  setLimits(limits: Limits): void {
    for (const [name, [least, most]] of Object.entries(LIMIT_RANGES) as [keyof Limits, readonly [number, number]][]) {
      if (!Number.isSafeInteger(limits[name]) || limits[name] < least || limits[name] > most) throw new InboxError(`The limit for ${name} must be a whole number from ${least} to ${most}.`)
    }
    const db = this.#open(true)!
    db.query('INSERT OR REPLACE INTO limits (id, runs, minutes, tokens) VALUES (1, ?, ?, ?)').run(limits.runs, limits.minutes, limits.tokens)
    const version = (db.query('PRAGMA data_version').get() as { data_version: number }).data_version
    this.#cachedLimits = { value: { ...limits }, version }
  }

  used(): { runs: number; tokens: number } {
    return this.#open(false)?.query('SELECT count(*) AS runs, coalesce(sum(tokens), 0) AS tokens FROM runs WHERE started_at > ?').get(this.now() - DAY_MS) as { runs: number; tokens: number } | null ?? { runs: 0, tokens: 0 }
  }

  list(): Run[] {
    const db = this.#open(false)
    if (!db) return []
    this.#recover(db)
    const rows = db.query('SELECT *, (SELECT count(*) FROM written WHERE run = id) AS files FROM runs ORDER BY id DESC LIMIT ?').all(SHOWN) as Row[]
    return rows.map(({ id, what, writer, session, branch, started_at: startedAt, ended_at: endedAt, status, reason, tokens, refused, repository, files, reply, draft }) => ({ id, what, writer, session, branch, startedAt, endedAt, status, reason, tokens, refused, repository, files, reply: withoutMark(reply), draft: withoutMark(draft) }))
  }

  /** Only one run works at a time, in all processes together, and none starts once a limit is reached. */
  begin(run: NewRun): number {
    const db = this.#open(true)!
    this.#recover(db, true)
    const lock = this.#lock ? undefined : this.#take()
    if (!lock) throw new InboxError('Another run works now. Wait for it, or stop it.')
    try {
      const [{ runs, tokens }, limits] = [this.used(), this.limits()]
      if (runs >= limits.runs) throw new InboxError(`There were ${runs} runs in the last 24 hours, which is the limit you set.`)
      if (tokens >= limits.tokens) throw new InboxError(`The runs of the last 24 hours used ${tokens.toLocaleString('en-US')} tokens, which is over the limit you set.`)
      const { id } = db.query(`INSERT INTO runs (session, repository, entry, what, writer, writer_id, started_by, workspace, number, request, started_at, status)
        VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, 'starting') RETURNING id`).get(run.session, run.repository, run.entry, run.what, run.writer, run.writerId, run.workspace, run.number, Number(run.request), this.now()) as { id: number }
      this.#lock = lock
      return id
    } catch (error) {
      lock.close()
      throw error
    }
  }

  place(id: number, worktree: string, branch: string, base: string): void {
    this.#open(false)?.query('UPDATE runs SET worktree = ?, branch = ?, base = ? WHERE id = ?').run(worktree, branch, base, id)
  }
  /** @param path - of a file that the session may have written, from the worktree, with `/`. */
  wrote(session: string, path: string): void {
    this.#open(false)?.query('INSERT OR IGNORE INTO written (run, path) SELECT id, ? FROM runs WHERE session = ?').run(path, session)
  }

  /** A run that is over, or undefined. */
  origin(id: number): Origin | undefined {
    const db = this.#open(false)
    const row = db?.query('SELECT repository, session, what, number, request, worktree, base, reply, draft FROM runs WHERE id = ? AND ended_at IS NOT NULL AND worktree IS NOT NULL AND base IS NOT NULL').get(id) as (Omit<Origin, 'files' | 'request'> & { request: number }) | null | undefined
    if (!db || !row) return undefined
    return { ...row, request: row.request === 1, files: (db.query('SELECT path FROM written WHERE run = ? ORDER BY path').all(id) as { path: string }[]).map(({ path }) => path) }
  }
  /**
   * Before it is sent, so that a bundsh that ends meanwhile leaves "unknown" and not "nothing was sent".
   * One step, because another window or bundsh can send at the same time.
   * @param shown - what `origin()` said when the user was shown the text.
   * @returns the mark of this try, or undefined if something was sent or tried since.
   */
  sending(id: number, what: 'reply' | 'draft', shown: string | null): string | undefined {
    if (shown !== null && !isUnclear(shown)) return undefined
    // Each try has its own, or two that both followed the same unclear one would not see each other.
    const mark = `${UNKNOWN} ${crypto.randomUUID()}`
    return this.#open(false)?.query(`UPDATE runs SET ${what} = ? WHERE id = ? AND ${what} IS ?`).run(mark, id, shown).changes === 1 ? mark : undefined
  }
  /** The host refused, so the log says again what it said before this try, unless something else was sent or tried since. */
  refused(id: number, what: 'reply' | 'draft', mark: string, before: string | null): void {
    this.#open(false)?.query(`UPDATE runs SET ${what} = ? WHERE id = ? AND ${what} = ?`).run(before, id, mark)
  }
  /** @param where - an address. It counts whatever others tried meanwhile. */
  sent(id: number, what: 'reply' | 'draft', where: string): void {
    this.#open(false)?.query(`UPDATE runs SET ${what} = ? WHERE id = ?`).run(where, id)
  }
  working(id: number): void {
    this.#open(false)?.query(`UPDATE runs SET status = 'running' WHERE id = ? AND ended_at IS NULL`).run(id)
  }
  count(id: number, { tokens = 0, refused = 0 }: { tokens?: number; refused?: number }): void {
    this.#open(false)?.query('UPDATE runs SET tokens = tokens + ?, refused = refused + ? WHERE id = ?').run(tokens, refused, id)
  }

  /** The worktree of a session, or undefined if the log does not know it. */
  worktreeOf(session: string): string | undefined {
    return (this.#open(false)?.query('SELECT worktree FROM runs WHERE session = ?').get(session) as { worktree: string | null } | null)?.worktree ?? undefined
  }

  /** The run can belong to another process, which looks for this. */
  askToStop(id: number): void {
    this.#open(false)?.query('UPDATE runs SET stop = 1 WHERE id = ? AND ended_at IS NULL').run(id)
  }
  mustStop(id: number): boolean {
    return (this.#open(false)?.query('SELECT stop FROM runs WHERE id = ?').get(id) as { stop: number } | null)?.stop === 1
  }

  /** @returns only after which another run may start. */
  end(id: number, status: RunStatus, reason?: string): void {
    try {
      this.#open(false)?.query('UPDATE runs SET status = ?, reason = ?, ended_at = ? WHERE id = ? AND ended_at IS NULL').run(status, reason ?? null, this.now(), id)
    } finally {
      this.#lock?.close()
      this.#lock = undefined
    }
  }
}
