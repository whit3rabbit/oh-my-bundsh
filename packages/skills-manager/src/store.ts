/** Persistent state and soft-delete Trash storage in <dshHome>/skills-manager/. */
import { randomUUID } from 'node:crypto'
import { constants, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { globalRoots, projectRoots } from './discovery.ts'
import type { ManagerStateFile, SkillScope, StateProblem, TrashItem } from './types.ts'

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

const emptyState = (): ManagerStateFile => ({ version: 1, disabledSkills: [], disabledSources: [], enabledSources: [], entryLocation: 'both' })

/** Fails on a list of another type instead of leaving it out, which would switch on what the user switched off. */
function parseState(text: string): ManagerStateFile {
  const raw = JSON.parse(text) as Record<string, unknown> | null
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('it holds no settings')
  // An older version may not have written every list.
  const names = (key: string): string[] => {
    const list = raw[key] ?? []
    if (!Array.isArray(list) || !list.every((item): item is string => typeof item === 'string')) throw new Error(`"${key}" is not a list of names`)
    return list
  }
  const place = raw.entryLocation
  return {
    version: 1,
    disabledSkills: names('disabledSkills'),
    disabledSources: names('disabledSources'),
    enabledSources: names('enabledSources'),
    entryLocation: place === 'sidebar' || place === 'settings' ? place : 'both',
  }
}

export class ManagerStore {
  readonly root: string
  readonly trashDir: string
  /** Why the last `read()` did not get its answer from the file. */
  problem: StateProblem | undefined
  private readonly stateFile: string
  private lastGood: ManagerStateFile | undefined
  private cacheStat: { mtimeMs: number; size: number } | undefined

  constructor(dshHome: string) {
    this.root = join(dshHome, 'skills-manager')
    this.trashDir = join(this.root, 'trash')
    this.stateFile = join(this.root, 'state.json')
  }

  /**
   * The state, also when its file cannot be read. Only a missing file means the defaults: anything else could hold
   * sources that the user switched off, so the last good state counts, or every source is off.
   */
  read(): ManagerStateFile {
    this.problem = undefined
    let info
    try {
      info = statSync(this.stateFile)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.lastGood = undefined
        this.cacheStat = undefined
        return emptyState()
      }
      this.problem = { file: this.stateFile, reason: (error as Error).message, lastKnown: this.lastGood !== undefined }
      if (this.lastGood) return structuredClone(this.lastGood)
      return { ...emptyState(), disabledSources: [...globalRoots(), ...projectRoots('/')].map(root => root.key) }
    }
    if (this.lastGood !== undefined && this.cacheStat !== undefined
      && this.cacheStat.mtimeMs === info.mtimeMs && this.cacheStat.size === info.size) {
      return structuredClone(this.lastGood)
    }
    try {
      const text = readFileSync(this.stateFile, 'utf8')
      this.lastGood = parseState(text)
      this.cacheStat = { mtimeMs: info.mtimeMs, size: info.size }
      return structuredClone(this.lastGood)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.lastGood = undefined
        this.cacheStat = undefined
        return emptyState()
      }
      this.cacheStat = undefined
      this.problem = { file: this.stateFile, reason: (error as Error).message, lastKnown: this.lastGood !== undefined }
      if (this.lastGood) return structuredClone(this.lastGood)
      return { ...emptyState(), disabledSources: [...globalRoots(), ...projectRoots('/')].map(root => root.key) }
    }
  }

  async update<T>(change: (state: ManagerStateFile) => T): Promise<T> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    return withFileLock(this.stateFile, async () => {
      const state = this.read()
      const problem = this.problem
      // Writing now would make a guess permanent.
      if (problem && !problem.lastKnown) throw new Error(`Nothing was changed, because ${problem.file} cannot be read: ${problem.reason}. Repair the file, or delete it to start with the defaults.`)
      const result = change(state)
      if (problem) {
        // A copy, not a rename: if the write below fails, a missing file would count as the defaults.
        try {
          copyFileSync(this.stateFile, join(this.root, `state.damaged-${Date.now()}.json`), constants.COPYFILE_EXCL)
        } catch (error) {
          throw new Error(`Nothing was changed, because ${problem.file} cannot be read and could not be copied: ${(error as Error).message}`, { cause: error })
        }
      }
      await writeFileAtomic(this.stateFile, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
      this.lastGood = structuredClone(state)
      try {
        const info = statSync(this.stateFile)
        this.cacheStat = { mtimeMs: info.mtimeMs, size: info.size }
      } catch {
        this.cacheStat = undefined
      }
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
