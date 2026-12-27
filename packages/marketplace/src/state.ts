/** What is installed. Kept in <home>/marketplace/state.json, which every running bundsh shares. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { Extras, Source } from './catalog.ts'

export interface MarketplaceRecord { source: Source; commit?: string; updated: string }

export interface PluginRecord {
  commit: string
  /** Of all its files and of what the catalog adds. A plugin with another digest is another program. */
  digest: string
  version?: string
  enabled: boolean
  /** The digest whose MCP servers and hooks the user allowed. */
  approved?: string
  extras: Extras
  installed: string
}

export interface SkillRecord {
  source: Source
  /** The skill's folder in the source. */
  path: string
  commit: string
  /** Of the files as they were installed, to notice the user's own edits. */
  digest: string
}

export interface State {
  version: 1
  marketplaces: Record<string, MarketplaceRecord>
  /** By plugin@marketplace. */
  plugins: Record<string, PluginRecord>
  /** By name, those that /skills add put into <home>/skills. */
  skills: Record<string, SkillRecord>
  /** Names that no agent may see. */
  disabledSkills: string[]
}

const DAY = 24 * 60 * 60 * 1000

export class Store {
  readonly root: string
  readonly skillsFolder: string
  private readonly file: string

  constructor(home: string) {
    this.root = join(home, 'marketplace')
    this.skillsFolder = join(home, 'skills')
    this.file = join(this.root, 'state.json')
  }

  read(): State {
    // Without a prototype, a plugin named "constructor" is not there until it is installed.
    const table = <T>(value?: Record<string, T>): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, value)
    if (!existsSync(this.file)) return { version: 1, marketplaces: table(), plugins: table(), skills: table(), disabledSkills: [] }
    const state = JSON.parse(readFileSync(this.file, 'utf8')) as State
    if (state.version !== 1) throw new Error(`${this.file} is from another version of bundsh.`)
    return { version: 1, marketplaces: table(state.marketplaces), plugins: table(state.plugins), skills: table(state.skills), disabledSkills: [...state.disabledSkills] }
  }

  /** Change the state as it is now on disk. `change` must be quick: it holds the lock that other bundsh processes wait for. */
  async update<T>(change: (state: State) => T): Promise<T> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    return withFileLock(this.file, async () => {
      const state = this.read()
      const result = change(state)
      await writeFileAtomic(this.file, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
      return result
    })
  }

  catalog(marketplace: string): string { return readFileSync(this.catalogFile(marketplace), 'utf8') }
  async saveCatalog(marketplace: string, json: string): Promise<void> {
    await writeFileAtomic(this.catalogFile(marketplace), json, { mode: 0o600, dirMode: 0o700 })
  }

  dropCatalog(marketplace: string): void { rmSync(this.catalogFile(marketplace), { force: true }) }
  private catalogFile(marketplace: string): string { return join(this.root, 'catalogs', `${marketplace}.json`) }

  /** The folder of a plugin, or of one version of it. */
  folder(id: string, digest = ''): string {
    const [plugin = '', marketplace = ''] = id.split('@')
    return join(this.root, 'plugins', marketplace, plugin, digest.slice(0, 16))
  }

  /** Where a plugin may keep files of its own. */
  data(id: string): string {
    const [plugin = '', marketplace = ''] = id.split('@')
    return join(this.root, 'data', marketplace, plugin)
  }

  /** A new empty folder on the same disk as the others, so that a finished install can be moved into place. */
  staging(): string {
    const parent = join(this.root, 'tmp')
    mkdirSync(parent, { recursive: true, mode: 0o700 })
    for (const name of readdirSync(parent)) {
      // Left by a bundsh that was killed.
      if (Date.now() - (statSync(join(parent, name), { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > DAY) rmSync(join(parent, name), { recursive: true, force: true })
    }
    return mkdtempSync(join(parent, 'new-'))
  }
}
