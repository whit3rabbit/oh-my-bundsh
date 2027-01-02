/** The user's themes and their choice, in <dshHome>/themes/: one file for each theme, and state.json. Also the background they chose, in background.json, with its pictures. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, type Stats } from 'node:fs'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { DEFAULT, readChoice, type Choice } from './background.ts'
import { exportTheme, MAX_IMPORT_BYTES, MAX_PICTURE_TEXT } from './import.ts'
import { FORMAT, isObject, readTheme, type Theme } from './format.ts'
import { checkPicture, Pictures } from './pictures.ts'

const ID = /^[a-z\d][a-z\d-]{0,47}$/u
const SUFFIX = '.theme.json'
export const MAX_THEMES = 200

interface StatEntry<T> {
  mtimeMs: number
  ctimeMs: number
  size: number
  ino: number
  value: T
}

function sameStat(a: StatEntry<unknown> | undefined, st: Stats): boolean {
  return a !== undefined && a.mtimeMs === st.mtimeMs && a.ctimeMs === st.ctimeMs && a.size === st.size && a.ino === st.ino
}

function entryOf<T>(st: Stats, value: T): StatEntry<T> {
  return { mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, ino: st.ino, value }
}

export class ThemeStore {
  readonly root: string
  readonly pictures: Pictures
  private readonly stateFile: string
  private readonly backgroundFile: string
  private selectedCache: StatEntry<string | undefined> | undefined
  private backgroundCache: StatEntry<Choice> | undefined
  private readonly themeCache = new Map<string, StatEntry<Theme | undefined>>()

  constructor(dshHome: string) {
    this.root = join(dshHome, 'themes')
    this.stateFile = join(this.root, 'state.json')
    this.backgroundFile = join(this.root, 'background.json')
    this.pictures = new Pictures(join(this.root, 'backgrounds'), run => this.locked(run))
  }

  /** The id of the chosen theme, or nothing for the engine's own look. */
  selected(): string | undefined {
    const st = statSync(this.stateFile, { throwIfNoEntry: false })
    if (!st || !st.isFile()) {
      this.selectedCache = undefined
      return undefined
    }
    if (sameStat(this.selectedCache, st)) return this.selectedCache!.value
    let value: string | undefined
    try {
      const state: unknown = JSON.parse(readFileSync(this.stateFile, 'utf8'))
      value = isObject(state) && typeof state.selected === 'string' && ID.test(state.selected) ? state.selected : undefined
    } catch {
      value = undefined
    }
    this.selectedCache = entryOf(st, value)
    return value
  }

  async select(id: string | undefined): Promise<void> {
    await this.locked(async () => {
      await writeFileAtomic(this.stateFile, `${JSON.stringify({ version: 1, ...id && { selected: id } }, null, 2)}\n`, { mode: 0o600 })
      const st = statSync(this.stateFile, { throwIfNoEntry: false })
      this.selectedCache = st && st.isFile() ? entryOf(st, id) : undefined
    })
  }

  /** In a file of its own, so that it stays when the theme changes. */
  background(): Choice {
    const st = statSync(this.backgroundFile, { throwIfNoEntry: false })
    if (!st || !st.isFile()) {
      this.backgroundCache = undefined
      return DEFAULT
    }
    if (sameStat(this.backgroundCache, st)) return this.backgroundCache!.value
    let value: Choice = DEFAULT
    try { value = readChoice(JSON.parse(readFileSync(this.backgroundFile, 'utf8'))) } catch { value = DEFAULT }
    this.backgroundCache = entryOf(st, value)
    return value
  }

  /** Keeps the pictures that the choice names, also those of an option that is not in use, and deletes the others. */
  async setBackground(choice: Choice): Promise<void> {
    await this.locked(async () => {
      const ids = [choice.picture?.id, choice.sidebarPicture?.id]
      for (const [id, atlas] of [[ids[0], choice.picture?.atlas], [ids[1], undefined]] as const) {
        if (!id) continue
        const bytes = this.pictures.read(id)
        if (!bytes) throw new Error('The picture is gone. Choose it again.')
        checkPicture(bytes, atlas)
      }
      await writeFileAtomic(this.backgroundFile, `${JSON.stringify({ version: 1, ...choice }, null, 2)}\n`, { mode: 0o600 })
      const st = statSync(this.backgroundFile, { throwIfNoEntry: false })
      this.backgroundCache = st && st.isFile() ? entryOf(st, choice) : undefined
      this.pictures.keep(ids)
    })
  }

  /** The themes that can be read. The files may be edited by hand, so each one goes through the reader again. */
  list(): Theme[] {
    if (!existsSync(this.root)) return []
    return readdirSync(this.root).filter(name => name.endsWith(SUFFIX)).sort().slice(0, MAX_THEMES).flatMap(name => this.read(name.slice(0, -SUFFIX.length)) ?? [])
  }

  read(id: string): Theme | undefined {
    if (!ID.test(id)) return undefined
    const file = this.file(id)
    try {
      const st = statSync(file, { throwIfNoEntry: false })
      if (!st || !st.isFile() || st.size > MAX_IMPORT_BYTES + MAX_PICTURE_TEXT) {
        this.themeCache.delete(id)
        return undefined
      }
      const cached = this.themeCache.get(id)
      if (sameStat(cached, st)) return cached!.value
      // The name of the file is the id, also after someone copied it.
      const value = { ...readTheme(JSON.parse(readFileSync(file, 'utf8'))), id }
      this.themeCache.set(id, entryOf(st, value))
      return value
    } catch {
      this.themeCache.delete(id)
      return undefined
    }
  }

  async save(theme: Theme): Promise<void> {
    if (!ID.test(theme.id)) throw new Error('The theme has no usable id.')
    await this.locked(async () => {
      const file = this.file(theme.id)
      if (!existsSync(file) && readdirSync(this.root).filter(name => name.endsWith(SUFFIX)).length >= MAX_THEMES) throw new Error(`There are ${MAX_THEMES} themes already. Delete one first.`)
      await writeFileAtomic(file, exportTheme(theme, FORMAT), { mode: 0o600 })
      const st = statSync(file, { throwIfNoEntry: false })
      if (st && st.isFile()) this.themeCache.set(theme.id, entryOf(st, theme))
      else this.themeCache.delete(theme.id)
    })
  }

  async remove(id: string): Promise<void> {
    if (!ID.test(id) || !existsSync(this.file(id))) throw new Error('There is no such theme of yours.')
    await this.locked(async () => {
      const file = this.file(id)
      if (!existsSync(file)) throw new Error('There is no such theme of yours.')
      rmSync(file, { force: true })
      this.themeCache.delete(id)
      if (this.selected() === id) {
        await writeFileAtomic(this.stateFile, `${JSON.stringify({ version: 1 }, null, 2)}\n`, { mode: 0o600 })
        const st = statSync(this.stateFile, { throwIfNoEntry: false })
        this.selectedCache = st && st.isFile() ? entryOf(st, undefined) : undefined
      }
    })
  }

  private file(id: string): string {
    return join(this.root, `${id}${SUFFIX}`)
  }

  private async locked(change: () => Promise<void> | void): Promise<void> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    await withFileLock(this.stateFile, async () => { await change() })
  }
}
