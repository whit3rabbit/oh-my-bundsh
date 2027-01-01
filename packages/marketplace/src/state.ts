/** What is installed. Kept in <home>/marketplace/state.json, which every running bundsh shares. */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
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
  /** The digest whose MCP servers the user allowed only in the Linux VM. Apart from `approved`, which an older bundsh would take as leave to run them here. */
  approvedVm?: string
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

/** Where the programs of a plugin with this digest may run, if at all. */
export const allowedIn = (record: Pick<PluginRecord, 'approved' | 'approvedVm'> | undefined, digest: string): 'here' | 'vm' | undefined =>
  record?.approved === digest ? 'here' : record?.approvedVm === digest ? 'vm' : undefined

/** What of a project's own MCP servers and hooks may run. `vm`: the servers, and only in the Linux VM. */
export type ProjectChoice = 'all' | 'servers' | 'hooks' | 'vm' | 'none'

export interface State {
  version: 1
  marketplaces: Record<string, MarketplaceRecord>
  /** By plugin@marketplace. */
  plugins: Record<string, PluginRecord>
  /** By name, those that /skills add put into <home>/skills. */
  skills: Record<string, SkillRecord>
  /** By folder. Counts only for the servers and hooks with this digest. */
  projects: Record<string, { digest: string; choice: ProjectChoice }>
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
    if (!existsSync(this.file)) return { version: 1, marketplaces: table(), plugins: table(), skills: table(), projects: table(), disabledSkills: [] }
    const state = JSON.parse(readFileSync(this.file, 'utf8')) as State
    if (state.version !== 1) throw new Error(`${this.file} is from another version of bundsh.`)
    return { version: 1, marketplaces: table(state.marketplaces), plugins: table(state.plugins), skills: table(state.skills), projects: table(state.projects), disabledSkills: [...state.disabledSkills] }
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
    return join(this.root, 'plugin-data', marketplace, plugin)
  }

  /** Up to 0.0.2, where a-b@c and a@b-c had the same one. Not in `plugin-data`, because `a-b` can also be a marketplace. */
  private oldData(id: string): string { return join(this.root, 'data', id.replace('@', '-')) }

  /**
   * Move what installed plugins kept in the old folders. Installing makes the new folder, so a plugin that has none is
   * from before the change, and one that was installed later never gets the files of another.
   */
  async moveOldData(warn: (message: string) => void): Promise<void> {
    const waiting = (): string[] => Object.keys(this.read().plugins).filter(id => !existsSync(this.data(id)) && existsSync(this.oldData(id)))
    if (waiting().length === 0) return
    await withFileLock(this.file, async () => {
      const ids = Object.keys(this.read().plugins)
      for (const id of waiting()) {
        const [from, to] = [this.oldData(id), this.data(id)]
        try {
          // Some disks do not tell upper case from lower case.
          const shared = ids.filter(other => this.oldData(other).toLowerCase() === from.toLowerCase())
          mkdirSync(dirname(to), { recursive: true, mode: 0o700 })
          if (shared.length === 1 && lstatSync(from).isDirectory()) {
            renameSync(from, to)
          } else {
            // Nobody can tell whose files they are, and one plugin must not read those of another.
            mkdirSync(to, { mode: 0o700 })
            warn(`${id} starts without its old files, which stay in ${from}${shared.length > 1 ? `, because ${shared.join(' and ')} shared them` : ''}.`)
          }
        } catch (error) { warn(`could not move the files of ${id} from ${from}: ${String(error)}`) }
      }
      try { rmdirSync(join(this.root, 'data')) } catch { /* Not empty: uninstalled plugins left files there. */ }
    })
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
