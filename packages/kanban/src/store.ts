/**
 * The boards, in one SQLite file. Every rule about who may do what is here and not in the tool or the page, so that a
 * new way to reach the board cannot forget one. Several bundsh processes may share the file.
 */
import { Database } from 'bun:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import type { Actor, Block, Card, CardSummary, Comment, History, Run, Status } from './shared.ts'

/** Agents can write here without a question, so nothing may grow without an end. */
export const LIMITS = { title: 200, body: 20_000, comment: 10_000, reason: 1_000, summary: 2_000, cards: 1_000, comments: 200, events: 500 }

export type Refusal = 'not-found' | 'conflict' | 'forbidden' | 'invalid'
export class BoardError extends Error {
  /** `card` is the current one, when what the caller read is out of date. */
  constructor(readonly code: Refusal, message: string, readonly card?: Card) { super(message) }
}

/** The process that a run belongs to. `instance` tells two apart that got the same number, as in a container. */
export interface Owner { readonly pid: number; readonly instance: string }

const USER: Actor = { kind: 'user' }

/** Each entry brings the file from its index to the next version. Never change one that was released. */
const MIGRATIONS = [`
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
`]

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
  const text = value.trim()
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

export class BoardStore {
  private readonly db: Database
  private readonly listeners = new Set<() => void>()

  constructor(directory: string, private readonly owner: Owner) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const file = join(directory, 'board.db')
    // SQLite would create it readable for everyone. Its two companion files get the same mode as this one.
    closeSync(openSync(file, 'a', 0o600))
    this.db = new Database(file, { strict: true })
    // First, because switching to WAL can already wait for another process.
    this.db.run('PRAGMA busy_timeout = 5000')
    this.db.run('PRAGMA journal_mode = WAL')
    this.db.run('PRAGMA foreign_keys = ON')
    this.write(() => {
      const { user_version: version } = this.db.query('PRAGMA user_version').get() as { user_version: number }
      if (version > MIGRATIONS.length) throw new Error('The boards were written by a newer version of bundsh. Update bundsh to use them.')
      for (const migration of MIGRATIONS.slice(version)) this.db.run(migration)
      this.db.run(`PRAGMA user_version = ${MIGRATIONS.length}`)
    })
  }

  close(): void {
    this.listeners.clear()
    this.db.close()
  }

  /** Called after every change made through this object. Other processes show only in `version()`. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Moves when another process changed the file. */
  version(): number {
    return (this.db.query('PRAGMA data_version').get() as { data_version: number }).data_version
  }

  hasBoard(workspace: string): boolean {
    return this.db.query('SELECT 1 FROM boards WHERE workspace = ?').get(workspace) !== null
  }

  createBoard(workspace: string): void {
    this.write(() => { this.db.query('INSERT OR IGNORE INTO boards VALUES (?, ?)').run(workspace, Date.now()) })
  }

  /** With every card. Sessions stay. */
  deleteBoard(workspace: string): void {
    this.write(() => {
      const { n } = this.db.query(`SELECT count(*) AS n FROM cards WHERE workspace = ? AND status = 'running'`).get(workspace) as { n: number }
      if (n > 0) throw new BoardError('forbidden', 'A card of this board is running. Stop its session first.')
      this.db.query('DELETE FROM boards WHERE workspace = ?').run(workspace)
    })
  }

  /** Only for the user: a new token for agents outside bundsh, in place of an earlier one. It is returned once and never stored. */
  createToken(workspace: string): string {
    const token = `bundsh_kanban_${randomBytes(32).toString('base64url')}`
    this.write(() => {
      if (!this.hasBoard(workspace)) throw new BoardError('not-found', 'This workspace has no board.')
      this.db.query('INSERT OR REPLACE INTO tokens VALUES (?, ?, ?)').run(workspace, hashOf(token).toString('hex'), Date.now())
    })
    return token
  }

  /** Only for the user. */
  revokeToken(workspace: string): void {
    this.write(() => { this.db.query('DELETE FROM tokens WHERE workspace = ?').run(workspace) })
  }

  hasToken(workspace: string): boolean {
    return this.db.query('SELECT 1 FROM tokens WHERE workspace = ?').get(workspace) !== null
  }

  hasTokens(): boolean {
    return this.db.query('SELECT 1 FROM tokens LIMIT 1').get() !== null
  }

  /** Read from the file each time, so that a token is refused as soon as any bundsh revoked it. */
  workspaceOfToken(token: string): string | undefined {
    const given = hashOf(token)
    let found: string | undefined
    // All are compared, each in constant time, so that the time says nothing about any of them.
    for (const { workspace, hash } of this.db.query('SELECT workspace, hash FROM tokens').all() as { workspace: string; hash: string }[]) {
      if (timingSafeEqual(Buffer.from(hash, 'hex'), given)) found = workspace
    }
    return found
  }

  list(workspace: string, { archived = false, status }: { archived?: boolean; status?: Status } = {}): CardSummary[] {
    const rows = this.db.query(`SELECT ${COLUMNS} FROM cards WHERE workspace = ? AND archived <= ? ORDER BY position, id`).all(workspace, archived ? 1 : 0) as Row[]
    return rows.filter(row => status === undefined || row.status === status).map(summaryOf)
  }

  /** `workspace` is given for everyone but the user, who may see all boards. A card elsewhere looks like one that does not exist. */
  get(id: number, workspace?: string): Card {
    const row = this.db.query(`SELECT ${COLUMNS} FROM cards WHERE id = ?`).get(id) as Row | null
    if (!row || (workspace !== undefined && row.workspace !== workspace)) throw new BoardError('not-found', `There is no card ${id} on this board.`)
    return cardOf(row)
  }

  comments(id: number): Comment[] {
    const rows = this.db.query('SELECT id, author, text, at FROM comments WHERE card = ? ORDER BY id').all(id) as { id: number; author: string; text: string; at: number }[]
    return rows.map(row => ({ ...row, author: JSON.parse(row.author) as Actor }))
  }

  runs(id: number): Run[] {
    const rows = this.db.query('SELECT id, session, started_at, ended_at, outcome, summary FROM runs WHERE card = ? AND session IS NOT NULL ORDER BY id').all(id) as
      { id: number; session: string; started_at: number; ended_at: number | null; outcome: string | null; summary: string | null }[]
    return rows.map(row => ({
      id: row.id, session: row.session, startedAt: row.started_at, ...row.ended_at !== null && { endedAt: row.ended_at },
      ...row.outcome !== null && { outcome: row.outcome }, ...row.summary !== null && { summary: row.summary },
    }))
  }

  history(id: number): History[] {
    const rows = this.db.query('SELECT at, actor, what FROM events WHERE card = ? ORDER BY id').all(id) as { at: number; actor: string; what: string }[]
    return rows.map(row => ({ ...row, actor: JSON.parse(row.actor) as History['actor'] }))
  }

  create(actor: Actor, workspace: string, title: string, body = ''): Card {
    const [name, text] = [oneLine(title), checked('text', body, LIMITS.body, true)]
    return this.write(() => {
      if (!this.hasBoard(workspace)) throw new BoardError('not-found', 'This workspace has no board.')
      const { n, last } = this.db.query('SELECT count(*) AS n, coalesce(max(position), 0) AS last FROM cards WHERE workspace = ?').get(workspace) as { n: number; last: number }
      if (n >= LIMITS.cards) throw new BoardError('invalid', `The board has ${n} cards, which is the most it can hold. The user can delete old ones.`)
      const [by, now] = [JSON.stringify(actor), Date.now()]
      const { id } = this.db.query(`INSERT INTO cards (workspace, title, body, status, position, revision, author, editor, created_at, updated_at)
        VALUES (?, ?, ?, 'todo', ?, 1, ?, ?, ?, ?) RETURNING id`).get(workspace, name, text, last + 1, by, by, now, now) as { id: number }
      this.log(id, actor, 'created')
      return this.get(id)
    })
  }

  edit(actor: Actor, id: number, revision: number, change: { title?: string; body?: string }, workspace?: string): Card {
    const title = change.title === undefined ? undefined : oneLine(change.title)
    const body = change.body === undefined ? undefined : checked('text', change.body, LIMITS.body, true)
    if (title === undefined && body === undefined) throw new BoardError('invalid', 'Nothing to change was given.')
    return this.write(() => {
      const card = this.expect(id, revision, workspace)
      if (actor.kind !== 'user' && (card.status !== 'todo' || card.archived)) throw new BoardError('forbidden', 'Agents can change the text only of cards in todo. Add a comment instead.')
      // The text stays that of whoever wrote it.
      if ((title ?? card.title) === card.title && (body ?? card.body) === card.body) return card
      this.db.query('UPDATE cards SET title = ?, body = ?, editor = ? WHERE id = ?').run(title ?? card.title, body ?? card.body, JSON.stringify(actor), id)
      return this.touched(id, actor, 'changed the text')
    })
  }

  comment(actor: Actor, id: number, text: string, workspace?: string): Comment {
    const said = checked('comment', text, LIMITS.comment)
    return this.write(() => {
      const card = this.get(id, workspace)
      if (card.comments >= LIMITS.comments) throw new BoardError('invalid', `Card ${id} has ${card.comments} comments, which is the most it can hold.`)
      const at = Date.now()
      const row = this.db.query('INSERT INTO comments (card, author, text, at) VALUES (?, ?, ?, ?) RETURNING id').get(id, JSON.stringify(actor), said, at) as { id: number }
      // No new revision: a comment does not change what a card would start.
      return { id: row.id, author: actor, text: said, at }
    })
  }

  /** Only for the user. A card gets into `running` through `claim()` and in no other way. */
  move(id: number, revision: number, status: Status, before?: number): Card {
    return this.write(() => {
      const card = this.expect(id, revision)
      if (status === 'running' && card.status !== 'running') throw new BoardError('forbidden', 'A card runs only after you press Start.')
      if (status !== card.status) {
        this.endRun(id, 'moved')
        this.db.query('UPDATE cards SET status = ?, block = NULL WHERE id = ?').run(status, id)
      }
      const ids = (this.db.query('SELECT id FROM cards WHERE workspace = ? AND status = ? AND archived = 0 AND id <> ? ORDER BY position, id').all(card.workspace, status, id) as { id: number }[]).map(row => row.id)
      const at = before === undefined ? -1 : ids.indexOf(before)
      ids.splice(at < 0 ? ids.length : at, 0, id)
      const place = this.db.query('UPDATE cards SET position = ? WHERE id = ?')
      ids.forEach((other, index) => { place.run(index + 1, other) })
      return this.touched(id, USER, status === card.status ? undefined : `moved to ${status}`)
    })
  }

  /** Only for the user. */
  archive(id: number, revision: number, archived: boolean): Card {
    return this.write(() => {
      if (this.expect(id, revision).status === 'running') throw new BoardError('forbidden', 'The card is running. Stop its session first.')
      this.db.query('UPDATE cards SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id)
      return this.touched(id, USER, archived ? 'archived' : 'took it out of the archive')
    })
  }

  /** Only for the user. */
  delete(id: number, revision: number): void {
    this.write(() => {
      if (this.expect(id, revision).status === 'running') throw new BoardError('forbidden', 'The card is running. Stop its session first.')
      this.db.query('DELETE FROM cards WHERE id = ?').run(id)
    })
  }

  /** Only for the user: take the card for a new run, if it still is what they saw. Give the claim back if no session starts. */
  claim(id: number, revision: number): { card: Card; run: number; undo: () => void } {
    return this.write(() => {
      const before = this.expect(id, revision)
      if (before.archived || before.status === 'running' || before.status === 'done') throw new BoardError('forbidden', before.status === 'running' ? 'The card is already running.' : 'Move the card to todo first.')
      this.db.query(`UPDATE cards SET status = 'running', block = NULL WHERE id = ?`).run(id)
      const { id: run } = this.db.query('INSERT INTO runs (card, pid, instance, started_at) VALUES (?, ?, ?, ?) RETURNING id').get(id, this.owner.pid, this.owner.instance, Date.now()) as { id: number }
      const undo = (): void => {
        this.write(() => {
          const { changes } = this.db.query('DELETE FROM runs WHERE id = ? AND ended_at IS NULL').run(run)
          if (changes === 0) return
          this.db.query('UPDATE cards SET status = ?, block = ? WHERE id = ?').run(before.status, before.block ? JSON.stringify(before.block) : null, id)
          this.touched(id, undefined, 'could not start')
        })
      }
      return { card: this.touched(id, USER, 'started'), run, undo }
    })
  }

  attach(run: number, session: string): void {
    this.write(() => { this.db.query('UPDATE runs SET session = ? WHERE id = ?').run(session, run) })
  }

  /** The card whose latest run is this session. */
  cardOfSession(session: string): Card | undefined {
    const row = this.db.query('SELECT card FROM runs WHERE session = ? AND id = (SELECT max(id) FROM runs AS latest WHERE latest.card = runs.card)').get(session) as { card: number } | null
    return row ? this.get(row.card) : undefined
  }

  /** The session of a card stopped working. Does nothing when an agent or the user has already moved the card. */
  settle(session: string, status: 'review' | 'blocked', { block, summary, actor }: { block?: Block; summary?: string; actor?: Actor } = {}): Card | undefined {
    // Called for every session that rests. Only those of a card may take the lock.
    if (!this.cardOfSession(session)) return undefined
    return this.write(() => {
      const card = this.cardOfSession(session)
      if (card?.status !== 'running') return undefined
      this.endRun(card.id, block?.kind ?? 'review', summary)
      this.db.query('UPDATE cards SET status = ?, block = ? WHERE id = ?').run(status, block ? JSON.stringify({ ...block, reason: cut(block.reason, LIMITS.reason) }) : null, card.id)
      return this.touched(card.id, actor, status === 'review' ? 'is ready for review' : `is blocked (${block?.kind ?? 'failed'})`)
    })
  }

  /** The session of a card works again, because the user answered it or a helper of it reported back. */
  resume(session: string): Card | undefined {
    if (!this.cardOfSession(session)) return undefined
    return this.write(() => {
      const card = this.cardOfSession(session)
      if (!card || card.archived || (card.status !== 'blocked' && card.status !== 'review')) return undefined
      this.db.query('UPDATE runs SET ended_at = NULL, outcome = NULL, pid = ?, instance = ? WHERE session = ?').run(this.owner.pid, this.owner.instance, session)
      this.db.query(`UPDATE cards SET status = 'running', block = NULL WHERE id = ?`).run(card.id)
      return this.touched(card.id, undefined, 'continued in its session')
    })
  }

  /** At startup: block the cards whose bundsh ended while they ran. Those of another one that still runs are left alone. */
  recover(): number {
    return this.write(() => {
      const open = this.db.query(`SELECT cards.id, runs.pid, runs.instance FROM cards LEFT JOIN runs ON runs.card = cards.id AND runs.ended_at IS NULL WHERE cards.status = 'running'`).all() as
        { id: number; pid: number | null; instance: string | null }[]
      const lost = open.filter(({ pid, instance }) => pid === null || (pid === this.owner.pid ? instance !== this.owner.instance : !alive(pid)))
      for (const { id } of lost) {
        this.endRun(id, 'interrupted')
        this.db.query(`UPDATE cards SET status = 'blocked', block = ? WHERE id = ?`).run(JSON.stringify({ kind: 'interrupted', reason: 'bundsh ended while this card was running.' }), id)
        this.touched(id, undefined, 'was interrupted')
      }
      return lost.length
    })
  }

  private endRun(card: number, outcome: string, summary?: string): void {
    this.db.query('UPDATE runs SET ended_at = ?, outcome = ?, summary = coalesce(?, summary) WHERE card = ? AND ended_at IS NULL').run(Date.now(), outcome, summary ? cut(summary, LIMITS.summary) : null, card)
  }

  private expect(id: number, revision: number, workspace?: string): Card {
    const card = this.get(id, workspace)
    if (card.revision !== revision) throw new BoardError('conflict', `Card ${id} was changed in the meantime. It is at revision ${card.revision} now.`, card)
    return card
  }

  private touched(id: number, actor: Actor | undefined, what: string | undefined): Card {
    this.db.query('UPDATE cards SET revision = revision + 1, updated_at = ? WHERE id = ?').run(Date.now(), id)
    if (what) this.log(id, actor, what)
    return this.get(id)
  }

  private log(id: number, actor: Actor | undefined, what: string): void {
    this.db.query('INSERT INTO events (card, at, actor, what) VALUES (?, ?, ?, ?)').run(id, Date.now(), JSON.stringify(actor ?? { kind: 'system' }), what)
    this.db.query('DELETE FROM events WHERE card = ?1 AND id <= (SELECT id FROM events WHERE card = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)').run(id, LIMITS.events)
  }

  /** `immediate` takes the lock before the first read, so that no other process can change what a rule was checked against. */
  private write<T>(run: () => T): T {
    const result = this.db.transaction(run).immediate()
    for (const listener of this.listeners) listener()
    return result
  }
}
