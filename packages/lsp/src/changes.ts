import type { Dirent } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { LspFileChange } from './engine/lsp/index.ts'

/** Files that are not code but decide how code is read, such as tsconfig.json, go.mod and compile_flags.txt. */
const SETTINGS = ['.json', '.toml', '.mod', '.sum', '.work', '.cfg', '.ini', '.txt']

/** More than this is not one project, but for example a home directory. A look would take seconds. */
const MAX_ENTRIES = 200_000

/** A file's identity and state. The change time also moves when a tool copies the old modification time along. */
type Files = Map<string, string>

async function entries(directory: string): Promise<Dirent[]> {
  // It may be gone, or closed to us. Then the server cannot read it either.
  return await readdir(directory, { withFileTypes: true }).catch(() => [])
}

/** Installed packages are only told apart by the file each must have. Their files do not change one by one. */
async function packages(
  directory: string,
  file: string,
  add: (path: string) => Promise<void>,
  count: (n: number) => boolean,
  scoped = true,
): Promise<void> {
  const found = await entries(directory)
  if (!count(found.length)) return
  await Promise.all(found.map(async (entry) => {
    if (scoped && entry.isDirectory() && entry.name.startsWith('@')) {
      await packages(join(directory, entry.name), file, add, count, false)
    } else if (!entry.name.startsWith('@')) {
      await add(entry.name.endsWith('.py') ? join(directory, entry.name) : join(directory, entry.name, file))
    }
  }))
}

async function scan(root: string, wanted: ReadonlySet<string>, limit: number): Promise<Files | undefined> {
  const files: Files = new Map()
  let seen = 0
  const count = (n: number): boolean => {
    seen += n
    return seen <= limit
  }
  const add = async (path: string): Promise<void> => {
    const info = await stat(path).catch(() => undefined)
    if (info?.isFile()) files.set(path, `${info.ino} ${info.size} ${info.ctimeMs}`)
  }
  const walk = async (directory: string): Promise<void> => {
    const found = seen > limit ? [] : await entries(directory)
    seen += found.length
    if (seen > limit) return
    await Promise.all(found.map(async (entry) => {
      const path = join(directory, entry.name)
      if (entry.isFile()) {
        if (wanted.has(/\.[^.]*$/u.exec(entry.name)?.[0].toLowerCase() ?? '')) await add(path)
      } else if (!entry.isDirectory()) {
        // Links are not followed. They can lead out of the project or in circles.
      } else if (entry.name === 'node_modules') await packages(path, 'package.json', add, count)
      else if (entry.name === '.venv' || entry.name === 'venv') {
        const lib = process.platform === 'win32' ? [join(path, 'Lib')] : (await entries(join(path, 'lib'))).map(({ name }) => join(path, 'lib', name))
        await Promise.all(lib.map(directory => packages(join(directory, 'site-packages'), '__init__.py', add, count)))
      } else if (!entry.name.startsWith('.')) await walk(path)
    }))
  }
  await walk(root)
  return seen > limit ? undefined : files
}

/**
 * Finds the files that changed since the last look. Language servers keep what they have read, and most expect the
 * editor to say what changed. Without that they answer from old code, after the agent's own edits too.
 * A look is a full scan (50 ms for 15,000 files). A file watcher would be cheaper, but reports late: the agent edits a
 * file and asks about it at once.
 */
export class Changes {
  private readonly wanted: ReadonlySet<string>
  private readonly known = new Map<string, Promise<Files | undefined>>()

  constructor(extensions: Iterable<string>, private readonly limit = MAX_ENTRIES) {
    this.wanted = new Set([...extensions, ...SETTINGS])
  }

  /** Two-phase scan: `commit()` advances the baseline only after notifications are delivered cleanly. */
  async prepare(workspaceRoot: string): Promise<{ changes: LspFileChange[] | undefined; commit(): void }> {
    const root = await realpath(workspaceRoot)
    const before = this.known.get(root)
    // Wait for any earlier committed baseline to settle before scanning.
    const old = before === undefined ? undefined : await before.catch(() => undefined)
    const current = await scan(root, this.wanted, this.limit)
    const commit = (): void => {
      if (current !== undefined && this.known.get(root) === before) {
        this.known.set(root, Promise.resolve(current))
      }
    }
    if (current === undefined) return { changes: undefined, commit }
    if (old === undefined) return { changes: [], commit }
    const change = (path: string, type: LspFileChange['type']): LspFileChange => ({ uri: pathToFileURL(path).href, type })
    return {
      changes: [
        ...[...current].flatMap(([path, state]) => old.get(path) === state ? [] : [change(path, old.has(path) ? 'changed' : 'created')]),
        ...[...old.keys()].flatMap(path => current.has(path) ? [] : [change(path, 'deleted')]),
      ],
      commit,
    }
  }

  /** The first look at a project finds nothing, as no server has read it yet. A project too large to scan gives undefined. */
  async since(workspaceRoot: string): Promise<LspFileChange[] | undefined> {
    const root = await realpath(workspaceRoot)
    const before = this.known.get(root)
    // Two calls at once must not both compare with the same earlier look.
    const now = before === undefined ? scan(root, this.wanted, this.limit)
      : before.then(() => scan(root, this.wanted, this.limit), () => scan(root, this.wanted, this.limit))
    this.known.set(root, now)
    const [old, current] = await Promise.all([before, now])
    if (current === undefined) return undefined
    if (old === undefined) return []
    const change = (path: string, type: LspFileChange['type']): LspFileChange => ({ uri: pathToFileURL(path).href, type })
    return [
      ...[...current].flatMap(([path, state]) => old.get(path) === state ? [] : [change(path, old.has(path) ? 'changed' : 'created')]),
      ...[...old.keys()].flatMap(path => current.has(path) ? [] : [change(path, 'deleted')]),
    ]
  }
}
