/**
 * The notes, one file for each, in <dshHome>/memory/. Every rule about who may write what is here and not in the tool, so
 * that no way in can miss it.
 */
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, type Stats } from 'node:fs'
import { basename, join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { NAME, read, versionOf, write, type Fields } from './format.ts'
import { GLOBAL, LIMITS, spellOut, TYPES, type Author, type Broken, type Note, type NoteType, type Project } from './shared.ts'
import { secretIn } from './secrets.ts'

/**
 * Who changes a note. `said` is what the user typed in that session, and `quote` the part of it that the model names as the
 * reason.
 */
export type Actor =
  | { readonly kind: 'user' }
  | { readonly kind: 'agent' | 'background'; readonly session: string; readonly turn: number; readonly said: readonly string[]; readonly quote?: string | undefined }

export interface Draft { readonly name?: string | undefined; readonly description: string; readonly type: NoteType; readonly text: string }

export class MemoryError extends Error {
  constructor(readonly code: 'invalid' | 'not-found' | 'conflict' | 'forbidden', message: string) { super(message) }
}

const SUFFIX = '.md'
const KEY = /^[a-z\d][a-z\d-]{0,63}$/u
/** More than `write()` ever makes. */
const MAX_BYTES = 64_000
/** Shorter quotes are in almost every conversation. */
const MIN_QUOTE = 12
const MIN_EXACT_QUOTE = 6

/** The folder of a project: its name, to find it by hand, and a hash of the whole path. */
export function keyOf(path: string): string {
  const name = basename(path).toLowerCase().replace(/[^a-z\d]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 40).replace(/-+$/u, '')
  return `${name || 'project'}-${createHash('sha256').update(path).digest('hex').slice(0, 12)}`
}

const words = (text: string): string => text.replace(/\s+/gu, ' ').trim()
/** A Chinese or Japanese character says about as much as two or three letters. */
const weight = (text: string): number => [...text].reduce((sum, character) => sum + (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(character) ? 3 : 1), 0)

/** Whether the user typed this. It shows that the model did not make the reason up, not that the note says the same. */
function isQuoted({ said, quote = '' }: { readonly said: readonly string[]; readonly quote?: string | undefined }): boolean {
  const wanted = words(quote)
  return wanted !== '' && said.map(words).some(message =>
    (weight(wanted) >= MIN_EXACT_QUOTE && message === wanted) || (weight(wanted) >= MIN_QUOTE && message.includes(wanted)))
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

export class MemoryStore {
  private readonly settingsFile: string
  /** What a file held at a time and size, because the chat and every step of an agent ask again. */
  private readonly seen = new Map<string, { stamp: string; note: Omit<Note, 'key' | 'name'> | string }>()
  private readonly listeners = new Set<() => void>()

  constructor(readonly root: string) {
    this.settingsFile = join(root, 'settings.json')
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** `broken`: the file cannot be read. It may have said "off", so everything is, until the user sets something again. */
  settings(): { background: boolean; off: readonly string[]; broken?: true } {
    try {
      const saved: unknown = JSON.parse(readFileSync(this.settingsFile, 'utf8'))
      if (isRecord(saved)) return { background: saved.background !== false, off: Array.isArray(saved.off) ? saved.off.filter(key => typeof key === 'string') : [] }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { background: true, off: [] }
    }
    return { background: false, off: [], broken: true }
  }

  async setBackground(on: boolean): Promise<void> {
    await this.locked(() => this.writeSettings({ ...this.settings(), background: on }))
  }

  /** `path` is that of a project that has no folder yet. */
  async setProject(key: string, on: boolean, path?: string): Promise<void> {
    await this.locked(async () => {
      if (path === undefined) this.known(key)
      else await this.openFolder(key, path)
      const { off, ...settings } = this.settings()
      await this.writeSettings({ ...settings, off: [...off.filter(other => other !== key), ...on ? [] : [key]] })
    })
  }

  isOff(key: string): boolean {
    const { off, broken } = this.settings()
    return broken === true || off.includes(key)
  }

  /** Also those whose folder is gone, so that their notes can be deleted. */
  projects(): Project[] {
    const { off, broken } = this.settings()
    return this.projectKeys().map((key) => {
      let path = key
      try {
        const saved: unknown = JSON.parse(readFileSync(join(this.folder(key), 'project.json'), 'utf8'))
        if (isRecord(saved) && typeof saved.path === 'string') path = saved.path
      } catch { /* Its folder still says which one it was. */ }
      return { key, path, notes: this.list(key).notes.length, off: broken === true || off.includes(key) }
    }).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  }

  /** The newest first. */
  list(key: string): { notes: Note[]; broken: Broken[] } {
    const notes: Note[] = []
    const broken: Broken[] = []
    const folder = this.folder(key)
    const files = this.entries(folder).filter(({ name }) => name.endsWith(SUFFIX))
    for (const { name: file, stat } of files.slice(0, LIMITS.notes)) {
      const note = this.load(key, file, stat)
      if (typeof note === 'string') broken.push({ file: join(folder, file), problem: note })
      else notes.push(note)
    }
    for (const { name: file } of files.slice(LIMITS.notes)) broken.push({ file: join(folder, file), problem: `Only ${LIMITS.notes} notes are read.` })
    return { notes: notes.sort((a, b) => a.updated !== b.updated ? (a.updated < b.updated ? 1 : -1) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0), broken }
  }

  get(key: string, name: string): Note | undefined {
    if (!NAME.test(name)) return undefined
    const stat = statOf(join(this.folder(key), name + SUFFIX))
    const note = stat && this.load(key, name + SUFFIX, stat)
    return typeof note === 'string' ? undefined : note
  }

  /** What one session saved, in any project. */
  ofSession(session: string): Note[] {
    return [GLOBAL, ...this.projectKeys()].flatMap(key => this.list(key).notes).filter(note => note.session === session)
  }

  /**
   * Add a note, or change the one of that name. `version` is the one the user saw, or null for a note that must be new.
   * `path` is that of the project, for the first note there.
   */
  async save(actor: Actor, key: string, draft: Draft, { version, path }: { version?: string | null; path?: string } = {}): Promise<Note> {
    const mine = actor.kind === 'user'
    // What others wrote is shown as it is, so it may not hold anything that cannot be seen. The one after an emoji only colors it.
    const clean = (text: string): string => mine ? text : spellOut(text.replaceAll('\uFE0F', ''))
    const description = clean(words(draft.description))
    const text = clean(draft.text.replace(/\r\n?/gu, '\n').trim())
    if (!description) throw new MemoryError('invalid', 'The description is empty.')
    if (description.length > LIMITS.description) throw new MemoryError('invalid', `The description has ${description.length} characters. At most ${LIMITS.description} fit.`)
    if (text.length > LIMITS.text) throw new MemoryError('invalid', `The text has ${text.length} characters. At most ${LIMITS.text} fit.`)
    if (!TYPES.includes(draft.type)) throw new MemoryError('invalid', `The type must be one of: ${TYPES.join(', ')}.`)
    if (draft.name !== undefined && !NAME.test(draft.name)) throw new MemoryError('invalid', `A name has 1 to ${LIMITS.name} lowercase letters, digits and hyphens.`)
    const plain = (value: string): string => value.replaceAll('\uFE0F', '')
    const secret = secretIn(`${draft.name ?? ''}\n${draft.description}\n${draft.text}`) ?? secretIn(`${plain(description)}\n${plain(text)}`)
    if (secret) throw new MemoryError('forbidden', `This contains ${secret}, and every later session would send it to its model. Save where it is kept instead.`)
    if (key !== GLOBAL && !KEY.test(key)) throw new MemoryError('not-found', 'There is no such project.')
    return this.locked(async () => {
      if (key === GLOBAL || path !== undefined) await this.openFolder(key, path)
      else this.known(key)
      const name = draft.name ?? this.freeName(key, description)
      const file = this.fileOf(key, name)
      const stat = statOf(file)
      const before = stat && this.load(key, name + SUFFIX, stat)
      if (typeof before === 'string') throw new MemoryError('conflict', `${name}${SUFFIX} exists but cannot be read: ${before} Choose another name.`)
      if (version === null && before) throw new MemoryError('conflict', `There is already a note named ${name}.`)
      if (typeof version === 'string' && before?.version !== version) throw new MemoryError('conflict', before ? 'The note was changed in the meantime.' : 'The note was deleted in the meantime.')
      this.allow(actor, key, before)
      if (!before && this.entries(this.folder(key)).filter(entry => entry.name.endsWith(SUFFIX)).length >= LIMITS.notes) {
        throw new MemoryError('invalid', `There are ${LIMITS.notes} notes already. Change or delete one first.`)
      }
      const now = new Date().toISOString()
      const fields: Fields = {
        description, type: draft.type, text, created: before?.created ?? now, updated: now, by: actor.kind satisfies Author,
        // The chat shows a note below the answer that saved it, also after the user corrected it there.
        ...mine ? before?.session !== undefined && { session: before.session, ...before.turn !== undefined && { turn: before.turn } } : { session: actor.session, turn: actor.turn },
      }
      const content = write(name, fields)
      await writeFileAtomic(file, content, { mode: 0o600 })
      return { key, name, ...fields, version: versionOf(content) }
    })
  }

  async remove(actor: Actor, key: string, name: string, version?: string): Promise<Note> {
    return this.locked(() => {
      const note = this.get(key, name)
      if (!note) throw new MemoryError('not-found', `There is no note named ${name}.`)
      if (version !== undefined && note.version !== version) throw new MemoryError('conflict', 'The note was changed in the meantime.')
      this.allow(actor, key, note)
      const file = this.fileOf(key, name)
      rmSync(file)
      this.seen.delete(file)
      return note
    })
  }

  /** Deletes every note that can be read, and returns how many. Other files stay. */
  async clear(key: string): Promise<number> {
    return this.locked(() => {
      const { notes } = this.list(key)
      for (const { name } of notes) {
        const file = this.fileOf(key, name)
        rmSync(file)
        this.seen.delete(file)
      }
      return notes.length
    })
  }

  /**
   * The agent saves without a question. So text that somebody planted in one repository could reach all others, or replace
   * what the user wrote. Both need words that the user typed.
   */
  private allow(actor: Actor, key: string, before: Note | undefined): void {
    // Nobody is there to notice that it did.
    if (actor.kind === 'background' && before?.by === 'user') throw new MemoryError('forbidden', `The user wrote ${before.name}.`)
    if (actor.kind === 'user' || isQuoted(actor)) return
    if (key === GLOBAL) throw new MemoryError('forbidden', 'A note for all projects needs `quote`: the user\'s own words from this session that ask for it or state it, copied exactly. Without them, save it for this project.')
    if (before?.by === 'user') throw new MemoryError('forbidden', `The user wrote ${before.name}. To change or delete it, give \`quote\`: the user's own words from this session that ask for it, copied exactly. Otherwise save a note with another name.`)
  }

  private freeName(key: string, description: string): string {
    const slug = description.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^a-z\d]+/gu, '-').replace(/^-+/u, '').slice(0, 48).replace(/-+$/u, '')
    const base = NAME.test(slug) ? slug : 'note'
    for (let count = 1; ; count += 1) {
      const name = count === 1 && base !== 'note' ? base : `${base}-${count}`
      if (!statOf(join(this.folder(key), name + SUFFIX))) return name
    }
  }

  private folder(key: string): string {
    if (key === GLOBAL) return join(this.root, GLOBAL)
    if (!KEY.test(key)) throw new MemoryError('not-found', 'There is no such project.')
    return join(this.root, 'projects', key)
  }

  private fileOf(key: string, name: string): string {
    return join(this.folder(key), name + SUFFIX)
  }

  private projectKeys(): string[] {
    return this.entries(join(this.root, 'projects')).filter(({ name, stat }) => stat.isDirectory() && KEY.test(name)).map(({ name }) => name)
  }

  private known(key: string): void {
    if (key === GLOBAL || !statOf(this.folder(key))?.isDirectory()) throw new MemoryError('not-found', 'There is no such project.')
  }

  /** Nothing in a folder that is a link: it could lead into a repository. */
  private entries(folder: string): { name: string; stat: Stats }[] {
    if (!statOf(folder)?.isDirectory()) return []
    return readdirSync(folder).sort().flatMap((name) => {
      const stat = statOf(join(folder, name))
      return stat ? [{ name, stat }] : []
    })
  }

  private load(key: string, file: string, stat: Stats): Note | string {
    const path = join(this.folder(key), file)
    const name = file.slice(0, -SUFFIX.length)
    if (!statOf(this.folder(key))?.isDirectory()) return 'Its folder is a link.'
    if (!stat.isFile()) return 'It is not a regular file.'
    if (!NAME.test(name)) return `Its name must have 1 to ${LIMITS.name} lowercase letters, digits and hyphens.`
    if (stat.size > MAX_BYTES) return 'It is too large.'
    const stamp = `${stat.ino} ${stat.size} ${stat.mtimeMs} ${stat.ctimeMs}`
    let known = this.seen.get(path)
    if (known?.stamp !== stamp) {
      known = { stamp, note: '' }
      try {
        const content = readFileSync(path, 'utf8')
        known.note = { ...read(content, stat.mtime), version: versionOf(content) }
      } catch (error) {
        known.note = error instanceof Error ? error.message : String(error)
      }
      this.seen.set(path, known)
    }
    return typeof known.note === 'string' ? known.note : { key, name, ...known.note }
  }

  private async openFolder(key: string, path?: string): Promise<void> {
    const folder = this.folder(key)
    for (const part of key === GLOBAL ? [folder] : [join(this.root, 'projects'), folder]) {
      const stat = statOf(part)
      if (!stat) mkdirSync(part, { mode: 0o700 })
      else if (!stat.isDirectory()) throw new MemoryError('forbidden', `${part} is not a folder.`)
    }
    const project = join(folder, 'project.json')
    if (path !== undefined && !existsSync(project)) await writeFileAtomic(project, json({ path }), { mode: 0o600 })
  }

  private async writeSettings({ background, off }: { background: boolean; off: readonly string[] }): Promise<void> {
    await writeFileAtomic(this.settingsFile, json({ version: 1, background, off }), { mode: 0o600 })
  }

  /** One change at a time, also of two bundsh processes. */
  private async locked<T>(change: () => Promise<T> | T): Promise<T> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    const result = await withFileLock(this.settingsFile, async () => change())
    for (const listener of this.listeners) listener()
    return result
  }
}

/** Of the entry itself, never of what a link names. */
function statOf(path: string): Stats | undefined {
  return lstatSync(path, { throwIfNoEntry: false })
}
