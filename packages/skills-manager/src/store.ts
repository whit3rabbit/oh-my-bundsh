/** Persistent state and soft-delete Trash storage in <dshHome>/skills-manager/. */
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { EntryLocation, ManagerStateFile, SkillScope, TrashItem } from './types.ts'

const SAFE_TRASH_ID_RE = /^\d+-[a-f0-9-]{36}$/i

/**
 * Sources that are off until the user turns them on. Those that came after the first version start like this, so that an
 * update does not put another app's skills, which can be hundreds, into every prompt.
 */
const OPT_IN_SOURCES = ['kiro', 'crush', 'qwen', 'openclaw', 'hermes', 'project-kiro', 'project-qwen']

export function offSources(state: ManagerStateFile): Set<string> {
  return new Set([...state.disabledSources, ...OPT_IN_SOURCES.filter(key => !state.enabledSources.includes(key))])
}

export function switchSource(state: ManagerStateFile, key: string, on: boolean): void {
  const list = OPT_IN_SOURCES.includes(key) ? 'enabledSources' : 'disabledSources'
  const listed = list === 'enabledSources' ? on : !on
  state[list] = [...state[list].filter(item => item !== key), ...listed ? [key] : []]
}

export class ManagerStore {
  readonly root: string
  readonly trashDir: string
  private readonly stateFile: string

  constructor(dshHome: string) {
    this.root = join(dshHome, 'skills-manager')
    this.trashDir = join(this.root, 'trash')
    this.stateFile = join(this.root, 'state.json')
  }

  read(): ManagerStateFile {
    const empty: ManagerStateFile = { version: 1, disabledSkills: [], disabledSources: [], enabledSources: [], entryLocation: 'both' }
    if (!existsSync(this.stateFile)) return empty
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.stateFile, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return empty
      const raw = parsed as Partial<ManagerStateFile>
      const loc = raw.entryLocation
      const entryLocation: EntryLocation = loc === 'both' || loc === 'sidebar' || loc === 'settings' ? loc : 'both'
      return {
        version: 1,
        disabledSkills: Array.isArray(raw.disabledSkills) ? raw.disabledSkills.filter((x): x is string => typeof x === 'string') : [],
        disabledSources: Array.isArray(raw.disabledSources) ? raw.disabledSources.filter((x): x is string => typeof x === 'string') : [],
        enabledSources: Array.isArray(raw.enabledSources) ? raw.enabledSources.filter((x): x is string => typeof x === 'string') : [],
        entryLocation,
      }
    } catch {
      return empty
    }
  }

  async update<T>(change: (state: ManagerStateFile) => T): Promise<T> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    return withFileLock(this.stateFile, async () => {
      const state = this.read()
      const result = change(state)
      await writeFileAtomic(this.stateFile, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
      return result
    })
  }

  stagingDir(): string {
    const dir = join(this.root, 'tmp')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const target = join(dir, `stage-${randomUUID()}`)
    mkdirSync(target, { recursive: true, mode: 0o700 })
    return target
  }

  listTrash(): TrashItem[] {
    if (!statSync(this.trashDir, { throwIfNoEntry: false })?.isDirectory()) return []
    const items: TrashItem[] = []
    for (const id of readdirSync(this.trashDir)) {
      if (!SAFE_TRASH_ID_RE.test(id)) continue
      const metaFile = join(this.trashDir, id, 'meta.json')
      if (!existsSync(metaFile)) continue
      try {
        const meta = JSON.parse(readFileSync(metaFile, 'utf8')) as TrashItem
        items.push({ ...meta, id })
      } catch { /* skip unreadable trash metadata */ }
    }
    return items.sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1))
  }

  async moveToTrashAsync(meta: Omit<TrashItem, 'id' | 'deletedAt'>, sourceFolder: string): Promise<TrashItem> {
    mkdirSync(this.trashDir, { recursive: true, mode: 0o700 })
    const id = `${Date.now()}-${randomUUID()}`
    const itemDir = join(this.trashDir, id)
    const filesDir = join(itemDir, 'files')
    mkdirSync(itemDir, { recursive: true, mode: 0o700 })
    const record: TrashItem = { ...meta, id, deletedAt: new Date().toISOString() }
    await writeFileAtomic(join(itemDir, 'meta.json'), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 })
    try {
      renameSync(sourceFolder, filesDir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') {
        rmSync(itemDir, { recursive: true, force: true })
        throw error
      }
      try {
        cpSync(sourceFolder, filesDir, { recursive: true })
      } catch (copyError) {
        rmSync(itemDir, { recursive: true, force: true })
        throw copyError
      }
      try {
        rmSync(sourceFolder, { recursive: true, force: true })
      } catch (removeError) {
        // Some files may be gone from there already, so the copy is the only complete one.
        throw new Error(`${sourceFolder} could not be removed completely. A complete copy is in the trash.`, { cause: removeError })
      }
    }
    return record
  }

  readTrashMeta(id: string): { meta: TrashItem; filesDir: string; itemDir: string } {
    if (!SAFE_TRASH_ID_RE.test(id)) throw new Error('Invalid trash item ID.')
    const itemDir = join(this.trashDir, id)
    const metaFile = join(itemDir, 'meta.json')
    const filesDir = join(itemDir, 'files')
    if (!existsSync(metaFile) || !statSync(filesDir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error('Trash item not found.')
    }
    const meta = JSON.parse(readFileSync(metaFile, 'utf8')) as TrashItem
    return { meta: { ...meta, id }, filesDir, itemDir }
  }

  deleteTrash(id: string): TrashItem {
    const { meta, itemDir } = this.readTrashMeta(id)
    rmSync(itemDir, { recursive: true, force: true })
    return meta
  }

  restoreTrash(id: string, destinationRoot: string): { name: string; path: string; scope: SkillScope } {
    const { meta, filesDir, itemDir } = this.readTrashMeta(id)
    const safeName = basename(meta.name)
    if (!safeName || safeName === '.' || safeName === '..') throw new Error('Invalid skill name in trash.')
    mkdirSync(destinationRoot, { recursive: true })
    const target = join(destinationRoot, safeName)
    if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) throw new Error(`A skill named "${safeName}" already exists in ${destinationRoot}.`)
    try {
      renameSync(filesDir, target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
      try {
        cpSync(filesDir, target, { recursive: true })
      } catch (copyError) {
        rmSync(target, { recursive: true, force: true })
        throw copyError
      }
    }
    rmSync(itemDir, { recursive: true, force: true })
    return { name: safeName, path: target, scope: meta.scope }
  }
}
