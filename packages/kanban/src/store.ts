/**
 * The boards, in one SQLite file. Every rule about who may do what is here and not in the tool or the page, so that a
 * new way to reach the board cannot forget one. Several bundsh processes may share the file.
 */
import { Database } from 'bun:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Actor, Block, Card, CardSummary, Comment, History, Run, Status } from './shared.ts'

/** Agents can write here without a question, so nothing may grow without an end. */
export const LIMITS = { title: 200, body: 20_000, comment: 10_000, reason: 1_000, summary: 2_000, cards: 1_000, comments: 200, history: 500 }

export type Refusal = 'not-found' | 'conflict' | 'forbidden' | 'invalid'
export class BoardError extends Error {
  /** `card` is the current one, when what the caller read is out of date. */
  constructor(readonly code: Refusal, message: string, readonly card?: Card) { super(message) }
}

/** The process that a run belongs to. `instance` tells two apart that got the same number, as in a container. */
export interface Owner { readonly pid: number; readonly instance: string }

const USER: Actor = { kind: 'user' }

/**
 * Starting a card makes its text a message of the user, and the engine takes some of that for more than text: `dsh-session:`
 * adds what another session holds, or fails if it is malformed, `dsh-plugin:` adds what is installed, and `/name` between
 * spaces loads that skill. One character of each is written as its number. That happens when somebody else than the user
 * writes, not when the card starts: so what is shown is what is sent, and what the user types into the same card still works.
 * `inert()` in `card.ts` of `inbox` belongs together with this one. What it wrote stays as it is here.
 */
export const inert = (text: string): string => text.replace(/(dsh-[a-z]+):/giu, '$1[U+003A]').replace(/(^|\s)\/(?=[a-z0-9-]+(?:\s|$))/giu, '$1[U+002F]')
const writtenBy = (actor: Actor, text: string): string => actor.kind === 'user' ? text : inert(text)

/** Each entry brings the file from its index to the next version. Never change one that was released. */
const MIGRATIONS: (string | ((db: Database) => void))[] = [`
  CREATE TABLE boards (workspace TEXT PRIMARY KEY, created_at INTEGER NOT NULL) STRICT;
  CREATE TABLE cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace TEXT NOT NULL REFERENCES boards(workspace) ON DELETE CASCADE,
    title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, position INTEGER NOT NULL, revision INTEGER NOT NULL,
    author TEXT NOT NULL, editor TEXT NOT NULL, block TEXT, archived INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX cards_by_column ON cards(workspace, archived, status, position);
  CREATE TABLE comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    author TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX comments_by_card ON comments(card);
  CREATE TABLE runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    session TEXT, pid INTEGER NOT NULL, instance TEXT NOT NULL,
    started_at INTEGER NOT NULL, ended_at INTEGER, outcome TEXT, summary TEXT
  ) STRICT;
  CREATE INDEX runs_by_card ON runs(card);
  CREATE INDEX runs_by_session ON runs(session);
  CREATE TABLE events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, actor TEXT NOT NULL, what TEXT NOT NULL
  ) STRICT;
  CREATE INDEX events_by_card ON events(card);
`, `
  CREATE TABLE tokens (
    workspace TEXT PRIMARY KEY REFERENCES boards(workspace) ON DELETE CASCADE, hash TEXT NOT NULL, created_at INTEGER NOT NULL
  ) STRICT;
`, (db) => {
  // Texts from before `inert()`. The file does not say who wrote which part, so this covers all of a card that others ever changed.
  const cards = db.query(`SELECT id, title, body FROM cards WHERE json_extract(author, '$.kind') <> 'user' OR json_extract(editor, '$.kind') <> 'user'
    OR EXISTS (SELECT 1 FROM events WHERE card = cards.id AND what = 'changed the text' AND json_extract(actor, '$.kind') <> 'user')`).all() as { id: number; title: string; body: string }[]
  for (const { id, title, body } of cards) {
    if (inert(title) === title && inert(body) === body) continue
    // A new revision, so that no page can start it after it showed the old text.
    db.query('UPDATE cards SET title = ?, body = ?, revision = revision + 1 WHERE id = ?').run(inert(title), inert(body), id)
  }
  const comments = db.query(`SELECT id, text FROM comments WHERE json_extract(author, '$.kind') <> 'user'`).all() as { id: number; text: string }[]
  for (const { id, text } of comments) if (inert(text) !== text) db.query('UPDATE comments SET text = ? WHERE id = ?').run(inert(text), id)
}]

interface Row {
  id: number; workspace: string; title: string; body: string; status: Status; revision: number; author: string; editor: string
  block: string | null; archived: number; created_at: number; updated_at: number; comments: number; session: string | null
}

const COLUMNS = `cards.*, (SELECT count(*) FROM comments WHERE card = cards.id) AS comments,
  (SELECT session FROM runs WHERE card = cards.id ORDER BY id DESC LIMIT 1) AS session`

function summaryOf(row: Row): CardSummary {
  return {
    id: row.id, title: row.title, status: row.status, revision: row.revision,
    author: JSON.parse(row.author) as Actor, editor: JSON.parse(row.editor) as Actor,
    ...row.block !== null && { block: JSON.parse(row.block) as Block },
    archived: row.archived === 1, comments: row.comments, ...row.session !== null && { session: row.session }, updatedAt: row.updated_at,
  }
}
const cardOf = (row: Row): Card => ({ ...summaryOf(row), workspace: row.workspace, body: row.body, createdAt: row.created_at })

function checked(name: string, value: string, limit: number, empty = false): string {
  const text = value.replace(/\r\n/gu, '\n').trim()
  if (!text && !empty) throw new BoardError('invalid', `The ${name} is empty.`)
  if (text.length > limit) throw new BoardError('invalid', `The ${name} has ${text.length} characters. At most ${limit} fit.`)
  return text
}
/** Enough for a token of 256 random bits, which nobody can guess from its hash. */
const hashOf = (token: string): Buffer => createHash('sha256').update(token).digest()
const oneLine = (title: string): string => checked('title', title.replace(/\s+/gu, ' '), LIMITS.title)
const cut = (text: string, limit: number): string => text.length > limit ? `${text.slice(0, limit - 1)}…` : text

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // It exists, but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Open and locked, or undefined when another process has it locked or it cannot be used. */
function lockFile(file: string): Database | undefined {
  let db: Database | undefined
  try {
    db = new Database(file, { readwrite: true, create: false })
    db.run('BEGIN EXCLUSIVE')
    return db
  } catch {
    db?.close()
    return undefined
  }
}

/**
 * Locked from the first run until this process ends, however it ends, so also after `close()`. Another program can get the
 * process number later, but not this lock. It is a file of its own, because older versions refuse a board with a newer format.
 */
const held = new Set<Database>()

export class BoardStore {
  private db: Database | undefined
  private holds = false
  private readonly file: string
  private closed = false
  private existsCheckedAt = 0
  private existsCached = false
  private sessionCache: Set<string> | undefined
  private sessionCacheVersion = -1
  private readonly listeners = new Set<() => void>()

  constructor(private readonly directory: string, private readonly owner: Owner) {
    this.file = join(directory, 'board.db')
    if (existsSync(this.file)) {
      this.existsCached = true
      this.init()
    }
  }

  private open(): Database | undefined {
    if (this.closed) return undefined
    if (this.db) return this.db
    const exists = existsSync(this.file)
    this.existsCached = exists
    this.existsCheckedAt = Date.now()
    return exists ? this.init() : undefined
  }

  /** Fast check used by global session listeners so unrelated sessions never touch SQLite. */
  knowsSession(sessionId: string): boolean {
    if (this.closed) return false
    if (!this.db) {
      const now = Date.now()
      if (!this.existsCached && now - this.existsCheckedAt < 2_000) return false
      this.existsCheckedAt = now
      const exists = existsSync(this.file)
      this.existsCached = exists
      if (!exists) return false
      this.init()
    }
    const db = this.db!
    const ver = (db.query('PRAGMA data_version').get() as { data_version: number }).data_version
    if (this.sessionCache === undefined || this.sessionCacheVersion !== ver) {
      const rows = db.query('SELECT DISTINCT session FROM runs WHERE session IS NOT NULL').all() as { session: string }[]
      this.sessionCache = new Set(rows.map(row => row.session))
      this.sessionCacheVersion = ver
    }
    return this.sessionCache.has(sessionId)
  }

  /** Batch workspace membership queries for SSE snapshots. */
  boardWorkspaceIds(): Set<string> {
    const db = this.open()
    if (!db) return new Set()
    const rows = db.query('SELECT workspace FROM boards').all() as { workspace: string }[]
    return new Set(rows.map(row => row.workspace))
  }

  tokenWorkspaceIds(): Set<string> {
    const db = this.open()
    if (!db) return new Set()
    const rows = db.query('SELECT workspace FROM tokens').all() as { workspace: string }[]
    return new Set(rows.map(row => row.workspace))
  }

  private init(): Database {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    // SQLite would create it readable for everyone. Its two companion files get the same mode as this one.
    closeSync(openSync(this.file, 'a', 0o600))
    const db = new Database(this.file, { strict: true })
    try {
      // First, because switching to WAL can already wait for another process.
      db.run('PRAGMA busy_timeout = 5000')
      db.run('PRAGMA journal_mode = WAL')
      db.run('PRAGMA foreign_keys = ON')
      db.transaction(() => {
        const { user_version: version } = db.query('PRAGMA user_version').get() as { user_version: number }
        if (version > MIGRATIONS.length) throw new Error('The boards were written by a newer version of bundsh. Update bundsh to use them.')
        for (const migration of MIGRATIONS.slice(version)) typeof migration === 'string' ? db.run(migration) : migration(db)
        db.run(`PRAGMA user_version = ${MIGRATIONS.length}`)
      }).immediate()
    } catch (error) {
      // The next look at the board opens it again.
      db.close()
      throw error
    }
    this.db = db
    return db
  }

  close(): void {
    this.closed = true
    this.listeners.clear()
    const db = this.db
    this.db = undefined
    db?.close()
  }

  /** Called while the board is locked, so that no other process takes the new file for an old one. */
  private hold(): void {
    if (this.holds) return
    const file = join(this.directory, `owner-${this.owner.instance}.lock`)
    const isNew = !existsSync(file)
    if (isNew) closeSync(openSync(file, 'a', 0o600))
    const lock = lockFile(file)
    if (lock) {
      held.add(lock)
      this.holds = true
    } else if (isNew) {
      // Without the file only the process number counts, as for older versions.
      rmSync(file, { force: true })
    }
  }

  /** The lock files whose process has ended, by instance. */
  private abandoned(): Map<string, string> {
    const found = new Map<string, string>()
    for (const name of readdirSync(this.directory)) {
      const instance = /^owner-(.+)\.lock$/u.exec(name)?.[1]
      const file = join(this.directory, name)
      const lock = instance === undefined ? undefined : lockFile(file)
      if (instance === undefined || !lock) continue
      lock.close()
      found.set(instance, file)
    }
    return found
  }

  /** Called after every change made through this object. Other processes show only in `version()`. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Moves when another process changed the file. */
  version(): number {
    const db = this.open()
    return db ? (db.query('PRAGMA data_version').get() as { data_version: number }).data_version : 0
  }

  hasBoard(workspace: string): boolean {
    const db = this.open()
    return db !== undefined && db.query('SELECT 1 FROM boards WHERE workspace = ?').get(workspace) !== null
  }

  createBoard(workspace: string): void {
    if (this.closed) return
    this.existsCached = true
    this.write(db => { db.query('INSERT OR IGNORE INTO boards VALUES (?, ?)').run(workspace, Date.now()) }, { create: true })
  }

  /** With every card. Sessions stay. */
  deleteBoard(workspace: string): void {
    if (!this.open()) return
    this.write((db) => {
      const { n } = db.query(`SELECT count(*) AS n FROM cards WHERE workspace = ? AND status = 'running'`).get(workspace) as { n: number }
      if (n > 0) throw new BoardError('forbidden', 'A card of this board is running. Stop its session first.')
      db.query('DELETE FROM boards WHERE workspace = ?').run(workspace)
    })
  }

  /** Only for the user: a new token for agents outside bundsh, in place of an earlier one. It is returned once and never stored. */
  createToken(workspace: string): string {
    const token = `bundsh_kanban_${randomBytes(32).toString('base64url')}`
    if (!this.open()) throw new BoardError('not-found', 'This workspace has no board.')
    this.write((db) => {
      if (!this.hasBoard(workspace)) throw new BoardError('not-found', 'This workspace has no board.')
      db.query('INSERT OR REPLACE INTO tokens VALUES (?, ?, ?)').run(workspace, hashOf(token).toString('hex'), Date.now())
    })
    return token
  }

  /** Only for the user. */
  revokeToken(workspace: string): void {
    if (!this.open()) return
    this.write((db) => { db.query('DELETE FROM tokens WHERE workspace = ?').run(workspace) })
  }

  hasToken(workspace: string): boolean {
    const db = this.open()
    return db !== undefined && db.query('SELECT 1 FROM tokens WHERE workspace = ?').get(workspace) !== null
  }

  hasTokens(): boolean {
    const db = this.open()
    return db !== undefined && db.query('SELECT 1 FROM tokens LIMIT 1').get() !== null
  }

  /** Read from the file each time, so that a token is refused as soon as any bundsh revoked it. */
  workspaceOfToken(token: string): string | undefined {
    const db = this.open()
    if (!db) return undefined
    const given = hashOf(token)
    let found: string | undefined
    // All are compared, each in constant time, so that the time says nothing about any of them.
    for (const { workspace, hash } of db.query('SELECT workspace, hash FROM tokens').all() as { workspace: string; hash: string }[]) {
      if (timingSafeEqual(Buffer.from(hash, 'hex'), given)) found = workspace
    }
    return found
  }

  list(workspace: string, { archived = false, status }: { archived?: boolean; status?: Status } = {}): CardSummary[] {
    const db = this.open()
    if (!db) return []
    const rows = (status === undefined
      ? db.query(`SELECT ${COLUMNS} FROM cards WHERE workspace = ? AND archived <= ? ORDER BY position, id`).all(workspace, archived ? 1 : 0)
      : db.query(`SELECT ${COLUMNS} FROM cards WHERE workspace = ? AND archived <= ? AND status = ? ORDER BY position, id`).all(workspace, archived ? 1 : 0, status)) as Row[]
    return rows.map(summaryOf)
  }

  /** `workspace` is given for everyone but the user, who may see all boards. A card elsewhere looks like one that does not exist. */
  get(id: number, workspace?: string): Card {
    const db = this.open()
    const row = db ? db.query(`SELECT ${COLUMNS} FROM cards WHERE id = ?`).get(id) as Row | null : null
    if (!row || (workspace !== undefined && row.workspace !== workspace)) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return cardOf(row)
  }

  comments(id: number): Comment[] {
    const db = this.open()
    if (!db) return []
    const rows = db.query('SELECT id, author, text, at FROM comments WHERE card = ? ORDER BY id').all(id) as { id: number; author: string; text: string; at: number }[]
    return rows.map(row => ({ ...row, author: JSON.parse(row.author) as Actor }))
  }

  runs(id: number): Run[] {
    const db = this.open()
    if (!db) return []
    const rows = db.query('SELECT id, session, started_at, ended_at, outcome, summary FROM runs WHERE card = ? AND session IS NOT NULL ORDER BY id').all(id) as
      { id: number; session: string; started_at: number; ended_at: number | null; outcome: string | null; summary: string | null }[]
    return rows.map(row => ({
      id: row.id, session: row.session, startedAt: row.started_at, ...row.ended_at !== null && { endedAt: row.ended_at },
      ...row.outcome !== null && { outcome: row.outcome }, ...row.summary !== null && { summary: row.summary },
    }))
  }

  history(id: number): History[] {
    const db = this.open()
    if (!db) return []
    const rows = db.query('SELECT at, actor, what FROM events WHERE card = ? ORDER BY id').all(id) as { at: number; actor: string; what: string }[]
    return rows.map(row => ({ ...row, actor: JSON.parse(row.actor) as History['actor'] }))
  }

  /** @param maker - who made the card, if somebody else wrote its text. */
  create(actor: Actor, workspace: string, title: string, body = '', maker = actor): Card {
    const [name, text] = [oneLine(writtenBy(actor, title)), checked('text', writtenBy(actor, body), LIMITS.body, true)]
    if (!this.open()) throw new BoardError('not-found', 'This workspace has no board.')
    return this.write((db) => {
      if (!this.hasBoard(workspace)) throw new BoardError('not-found', 'This workspace has no board.')
      const { n, last } = db.query('SELECT count(*) AS n, coalesce(max(position), 0) AS last FROM cards WHERE workspace = ?').get(workspace) as { n: number; last: number }
      if (n >= LIMITS.cards) throw new BoardError('invalid', `The board has ${n} cards, which is the most it can hold. The user can delete old ones.`)
      const [by, now] = [JSON.stringify(actor), Date.now()]
      const { id } = db.query(`INSERT INTO cards (workspace, title, body, status, position, revision, author, editor, created_at, updated_at)
        VALUES (?, ?, ?, 'todo', ?, 1, ?, ?, ?, ?) RETURNING id`).get(workspace, name, text, last + 1, by, by, now, now) as { id: number }
      this.log(db, id, maker, 'created')
      return this.get(id)
    })
  }

  edit(actor: Actor, id: number, revision: number, change: { title?: string; body?: string }, workspace?: string): Card {
    if (change.title === undefined && change.body === undefined) throw new BoardError('invalid', 'Nothing to change was given.')
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return this.write((db) => {
      const card = this.expect(id, revision, workspace)
      if (actor.kind !== 'user' && (card.status !== 'todo' || card.archived)) throw new BoardError('forbidden', 'Agents can change the text only of cards in todo. Add a comment instead.')
      // A part that was sent back as it was stays that of whoever wrote it.
      const text = (now: string, given: string | undefined, check: (text: string) => string): string => given === undefined || check(given) === now ? now : check(writtenBy(actor, given))
      const title = text(card.title, change.title, oneLine)
      const body = text(card.body, change.body, given => checked('text', given, LIMITS.body, true))
      if (title === card.title && body === card.body) return card
      db.query('UPDATE cards SET title = ?, body = ?, editor = ? WHERE id = ?').run(title, body, JSON.stringify(actor), id)
      return this.touched(db, id, actor, 'changed the text')
    })
  }

  comment(actor: Actor, id: number, text: string, workspace?: string): Comment {
    // The README tells the user to copy what matters from here into the card.
    const said = checked('comment', writtenBy(actor, text), LIMITS.comment)
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return this.write((db) => {
      const card = this.get(id, workspace)
      if (actor.kind !== 'user' && card.archived) throw new BoardError('forbidden', 'Agents cannot comment on archived cards.')
      if (card.comments >= LIMITS.comments) throw new BoardError('invalid', `Card ${id} has ${card.comments} comments, which is the most it can hold.`)
      const at = Date.now()
      const row = db.query('INSERT INTO comments (card, author, text, at) VALUES (?, ?, ?, ?) RETURNING id').get(id, JSON.stringify(actor), said, at) as { id: number }
      // No new revision: a comment does not change what a card would start.
      return { id: row.id, author: actor, text: said, at }
    })
  }

  /** Only for the user. A card gets into `running` through `claim()` and in no other way. */
  move(id: number, revision: number, status: Status, before?: number): Card {
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return this.write((db) => {
      const card = this.expect(id, revision)
      if (card.archived) throw new BoardError('forbidden', 'Take the card out of the archive first.')
      if (status === 'running' && card.status !== 'running') throw new BoardError('forbidden', 'A card runs only after you press Start.')
      if (status !== card.status) {
        this.endRun(db, id, 'moved')
        db.query('UPDATE cards SET status = ?, block = NULL WHERE id = ?').run(status, id)
      }
      const ids = (db.query('SELECT id FROM cards WHERE workspace = ? AND status = ? AND archived = 0 AND id <> ? ORDER BY position, id').all(card.workspace, status, id) as { id: number }[]).map(row => row.id)
      const at = before === undefined ? -1 : ids.indexOf(before)
      ids.splice(at < 0 ? ids.length : at, 0, id)
      const place = db.query('UPDATE cards SET position = ? WHERE id = ?')
      ids.forEach((other, index) => { place.run(index + 1, other) })
      return this.touched(db, id, USER, status === card.status ? undefined : `moved to ${status}`)
    })
  }

  /** Only for the user. */
  archive(id: number, revision: number, archived: boolean): Card {
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return this.write((db) => {
      if (this.expect(id, revision).status === 'running') throw new BoardError('forbidden', 'The card is running. Stop its session first.')
      db.query('UPDATE cards SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id)
      return this.touched(db, id, USER, archived ? 'archived' : 'took it out of the archive')
    })
  }

  /** Only for the user. */
  delete(id: number, revision: number): void {
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    this.write((db) => {
      if (this.expect(id, revision).status === 'running') throw new BoardError('forbidden', 'The card is running. Stop its session first.')
      db.query('DELETE FROM cards WHERE id = ?').run(id)
    })
  }

  /** Only for the user: take the card for a new run, if it still is what they saw. Give the claim back if no session starts. */
  claim(id: number, revision: number): { card: Card; run: number; undo: () => void } {
    if (!this.open()) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return this.write((db) => {
      const before = this.expect(id, revision)
      if (before.archived || before.status === 'running' || before.status === 'done') throw new BoardError('forbidden', before.status === 'running' ? 'The card is already running.' : 'Move the card to todo first.')
      this.hold()
      db.query(`UPDATE cards SET status = 'running', block = NULL WHERE id = ?`).run(id)
      const { id: run } = db.query('INSERT INTO runs (card, pid, instance, started_at) VALUES (?, ?, ?, ?) RETURNING id').get(id, this.owner.pid, this.owner.instance, Date.now()) as { id: number }
      const undo = (): void => {
        if (!this.open()) return
        this.write((inner) => {
          const { changes } = inner.query('DELETE FROM runs WHERE id = ? AND ended_at IS NULL').run(run)
          if (changes === 0) return
          inner.query('UPDATE cards SET status = ?, block = ? WHERE id = ?').run(before.status, before.block ? JSON.stringify(before.block) : null, id)
          this.touched(inner, id, undefined, 'could not start')
        })
      }
      return { card: this.touched(db, id, USER, 'started'), run, undo }
    })
  }

  attach(run: number, session: string): void {
    if (!this.open()) return
    this.write((db) => { db.query('UPDATE runs SET session = ? WHERE id = ?').run(session, run) })
    this.sessionCache?.add(session)
  }

  /** The card whose latest run is this session. */
  cardOfSession(session: string): Card | undefined {
    const db = this.open()
    if (!db) return undefined
    const latest = this.latestRun(db, session)
    return latest ? this.get(latest.card) : undefined
  }

  /** The session of a card stopped working. Does nothing when an agent or the user has already moved the card. */
  settle(session: string, status: 'review' | 'blocked', { block, summary, actor }: { block?: Block; summary?: string; actor?: Actor } = {}): Card | undefined {
    // Called for every session that rests. Only those of a running card may take the lock.
    const current = this.cardOfSession(session)
    if (current?.status !== 'running') return undefined
    return this.write((db) => {
      const card = this.cardOfSession(session)
      if (card?.status !== 'running') return undefined
      this.endRun(db, card.id, block?.kind ?? 'review', summary)
      db.query('UPDATE cards SET status = ?, block = ? WHERE id = ?').run(status, block ? JSON.stringify({ ...block, reason: cut(block.reason, LIMITS.reason) }) : null, card.id)
      const what = actor?.kind === 'agent'
        ? (status === 'review' ? 'marked it ready for review' : `blocked it (${block?.kind ?? 'failed'})`)
        : (status === 'review' ? 'is ready for review' : `is blocked (${block?.kind ?? 'failed'})`)
      return this.touched(db, card.id, actor, what)
    })
  }

  /** The session of a card works again, because the user answered it or a helper of it reported back. */
  resume(session: string): Card | undefined {
    const db0 = this.open()
    if (!db0) return undefined
    const latest0 = this.latestRun(db0, session)
    if (!latest0 || latest0.outcome === 'moved') return undefined
    const current = this.get(latest0.card)
    if (current.archived || (current.status !== 'blocked' && current.status !== 'review')) return undefined
    return this.write((db) => {
      const latest = this.latestRun(db, session)
      if (!latest || latest.outcome === 'moved') return undefined
      const card = this.get(latest.card)
      if (card.archived || (card.status !== 'blocked' && card.status !== 'review')) return undefined
      this.hold()
      db.query('UPDATE runs SET ended_at = NULL, outcome = NULL, summary = NULL, pid = ?, instance = ? WHERE id = ?').run(this.owner.pid, this.owner.instance, latest.id)
      db.query(`UPDATE cards SET status = 'running', block = NULL WHERE id = ?`).run(card.id)
      return this.touched(db, card.id, undefined, 'continued in its session')
    })
  }

  /** At startup: block the cards whose bundsh ended while they ran. Those of another one that still runs are left alone. */
  recover(): number {
    if (!this.open()) return 0
    let abandoned = new Map<string, string>()
    const count = this.write((db) => {
      abandoned = this.abandoned()
      const open = db.query(`SELECT cards.id, runs.pid, runs.instance FROM cards LEFT JOIN runs ON runs.card = cards.id AND runs.ended_at IS NULL WHERE cards.status = 'running'`).all() as
        { id: number; pid: number | null; instance: string | null }[]
      const lost = open.filter(({ pid, instance }) => pid === null || (pid === this.owner.pid ? instance !== this.owner.instance : !alive(pid) || abandoned.has(instance ?? '')))
      for (const { id } of lost) {
        this.endRun(db, id, 'interrupted')
        db.query(`UPDATE cards SET status = 'blocked', block = ? WHERE id = ?`).run(JSON.stringify({ kind: 'interrupted', reason: 'bundsh ended while this card was running.' }), id)
        this.touched(db, id, undefined, 'was interrupted')
      }
      return lost.length
    })
    // Only now that no run needs them any more.
    for (const file of abandoned.values()) rmSync(file, { force: true })
    return count
  }

  private latestRun(db: Database, session: string): { id: number; card: number; outcome: string | null } | undefined {
    const row = db.query('SELECT id, card, outcome FROM runs WHERE session = ? AND id = (SELECT max(id) FROM runs AS latest WHERE latest.card = runs.card)').get(session) as
      { id: number; card: number; outcome: string | null } | null
    return row ?? undefined
  }

  private endRun(db: Database, card: number, outcome: string, summary?: string): void {
    db.query('UPDATE runs SET ended_at = ?, outcome = ?, summary = coalesce(?, summary) WHERE card = ? AND ended_at IS NULL').run(Date.now(), outcome, summary ? cut(summary, LIMITS.summary) : null, card)
  }

  private expect(id: number, revision: number, workspace?: string): Card {
    const card = this.get(id, workspace)
    if (card.revision !== revision) throw new BoardError('conflict', `Card ${id} was changed in the meantime. It is at revision ${card.revision} now.`, card)
    return card
  }

  private touched(db: Database, id: number, actor: Actor | undefined, what: string | undefined): Card {
    db.query('UPDATE cards SET revision = revision + 1, updated_at = ? WHERE id = ?').run(Date.now(), id)
    if (what) this.log(db, id, actor, what)
    return this.get(id)
  }

  private log(db: Database, id: number, actor: Actor | undefined, what: string): void {
    db.query('INSERT INTO events (card, at, actor, what) VALUES (?, ?, ?, ?)').run(id, Date.now(), JSON.stringify(actor ?? { kind: 'system' }), what)
    db.query('DELETE FROM events WHERE card = ? AND id NOT IN (SELECT id FROM events WHERE card = ? ORDER BY id DESC LIMIT ?)').run(id, id, LIMITS.history)
  }

  /** `immediate` takes the lock before the first read, so that no other process can change what a rule was checked against. */
  private write<T>(run: (db: Database) => T, { create = false }: { create?: boolean } = {}): T {
    const db = create ? (this.db ?? this.init()) : this.open()
    if (!db) throw new Error('The board store is closed.')
    const before = (db.query('SELECT total_changes() AS n').get() as { n: number }).n
    const result = db.transaction(() => run(db)).immediate()
    const after = (db.query('SELECT total_changes() AS n').get() as { n: number }).n
    if (after > before) for (const listener of this.listeners) listener()
    return result
  }
}
