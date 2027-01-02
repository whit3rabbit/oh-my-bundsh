/**
 * Where the Files tab puts what the user deletes, so that it can come back.
 *
 * In the state directory, never in the repository: there Git would list it and the agent would read it. Each item has a
 * folder of its own, `<time>-<uuid>`, with `meta.json` and the file, folder or link itself as `item`. One without `item`
 * is a copy that was cut off, when the original is still in its place.
 *
 * The page names an item only by its id. Where it goes back to comes from `meta.json`.
 */
import { randomUUID } from 'node:crypto'
import { chmod, cp, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { SidebarError } from '../wire.ts'
import { isWithin, pathTaken, saveTarget } from './fs-operations.ts'
import { invalidateDirectoryCache } from './fs-tree.ts'

const ID = /^(\d{13})-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u
const DAY = 86_400_000
/** The texts of the page name this number too. */
const KEPT_DAYS = 30
/** Only for a copy to another file system, as from a Docker mount. A move there is instant at any size. */
const COPY_MAX_BYTES = 200 * 1024 * 1024
const COPY_MAX_ENTRIES = 20_000

interface TrashMeta {
  /** Where it was, as the tree named it. */
  path: string
  /** The project that it was deleted in. Only its sessions see it. */
  cwd: string
  isDir: boolean
}

export interface TrashItem {
  id: string
  path: string
  isDir: boolean
  deletedAt: number
}

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code
const textOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const unavailable = (why: string, cause?: unknown): SidebarError =>
  new SidebarError('trash-unavailable', `This cannot go to the trash: ${why}`, 409, undefined, cause)

/** Refuse what is too large to copy, and pipes, sockets and devices, which cannot be copied. */
async function checkCopy(source: string): Promise<void> {
  let bytes = 0
  let entries = 0
  const waiting = [source]
  for (let path = waiting.pop(); path !== undefined; path = waiting.pop()) {
    const info = await lstat(path)
    bytes += info.isFile() ? info.size : 0
    if (++entries > COPY_MAX_ENTRIES || bytes > COPY_MAX_BYTES)
      throw unavailable('it is too large to copy to another disk.')
    if (info.isDirectory())
      waiting.push(...(await readdir(path)).map(name => join(path, name)))
    else if (!info.isFile() && !info.isSymbolicLink())
      throw unavailable(`"${path}" is not a file, folder or link.`)
  }
}

/** Links are copied as they are, and never followed. */
const copy = async (from: string, to: string): Promise<void> =>
  cp(from, to, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true, errorOnExist: true, force: false })

/** Also what is in folders without the permission to write, which a move brings along. */
async function removeAll(path: string): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true })
  }
  catch {
    const open = async (folder: string): Promise<void> => {
      await chmod(folder, 0o700)
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (entry.isDirectory())
          await open(join(folder, entry.name))
      }
    }
    await open(path)
    await rm(path, { recursive: true, force: true })
  }
}

export class FileTrash {
  /** `move` is for tests, which cannot bring a second disk. */
  constructor(private readonly root: string, private readonly move: typeof rename = rename) {}

  /**
   * Take one entry out of the project.
   * @param source - absolute path, already checked by the caller.
   * @throws SidebarError `trash-unavailable` when it is still in its place and can only be deleted for good.
   */
  async put(source: string, cwd: string): Promise<string> {
    if (isWithin(this.root, source) || isWithin(source, this.root))
      throw unavailable('it is part of the trash, or holds it.')
    const isDir = (await lstat(source)).isDirectory()
    const id = `${Date.now()}-${randomUUID()}`
    const folder = join(this.root, id)
    const item = join(folder, 'item')
    try {
      await mkdir(folder, { recursive: true, mode: 0o700 })
      await writeFile(join(folder, 'meta.json'), `${JSON.stringify({ path: source, cwd, isDir } satisfies TrashMeta)}\n`, { mode: 0o600 })
    }
    catch (error) {
      await removeAll(folder).catch(() => {})
      throw unavailable(textOf(error), error)
    }
    try {
      await this.move(source, item)
      return id
    }
    catch (error) {
      if (codeOf(error) !== 'EXDEV') {
        await removeAll(folder).catch(() => {})
        throw error
      }
    }
    try {
      await checkCopy(source)
      await copy(source, join(folder, 'copy'))
      await rename(join(folder, 'copy'), item)
    }
    catch (error) {
      await removeAll(folder).catch(() => {})
      throw error instanceof SidebarError ? error : unavailable(textOf(error), error)
    }
    try {
      await rm(source, { recursive: isDir })
    }
    catch (error) {
      // Some of it may be gone already, so the copy is the only complete one.
      throw new Error(`it could not be removed completely. A complete copy is in the trash. ${textOf(error)}`, { cause: error })
    }
    return id
  }

  /** What was deleted in this project, the newest first. */
  async list(cwd: string): Promise<TrashItem[]> {
    await this.expire()
    const items: TrashItem[] = []
    for (const id of await this.ids()) {
      const meta = await this.read(id, cwd).catch(() => undefined)
      if (meta !== undefined)
        items.push({ id, path: meta.path, isDir: meta.isDir, deletedAt: Number(ID.exec(id)![1]) })
    }
    return items.sort((a, b) => b.deletedAt - a.deletedAt)
  }

  /** Put one back where it was. It replaces nothing. */
  async restore(id: string, cwd: string): Promise<{ path: string, isDir: boolean }> {
    const { path, isDir } = await this.read(id, cwd)
    const parent = dirname(path)
    const name = basename(path)
    // The agent may have put a link there since.
    if (!await lstat(await saveTarget(cwd, parent)).then(info => info.isDirectory(), () => false))
      throw new SidebarError('fs-error', `cannot restore "${name}": its folder "${parent}" is gone`, 409)
    if (await pathTaken(path))
      throw new SidebarError('fs-error', `cannot restore "${name}": "${path}" already exists`, 409)
    const item = join(this.root, id, 'item')
    try {
      await this.move(item, path)
    }
    catch (error) {
      if (codeOf(error) !== 'EXDEV')
        throw new SidebarError('fs-error', `cannot restore "${name}": ${textOf(error)}`, 400)
      // Beside it first, so that nothing incomplete ever has its name.
      const draft = join(parent, `.${name}.dsh-restore-${randomUUID()}.tmp`)
      try {
        await copy(item, draft)
        await rename(draft, path)
      }
      catch (copyError) {
        await removeAll(draft).catch(() => {})
        throw new SidebarError('fs-error', `cannot restore "${name}": ${textOf(copyError)}`, 400)
      }
    }
    invalidateDirectoryCache(parent)
    // It is back. What is left here goes with the next clean-up at the latest.
    await removeAll(join(this.root, id)).catch(() => {})
    return { path, isDir }
  }

  /** Delete one for good. */
  async remove(id: string, cwd: string): Promise<void> {
    await this.read(id, cwd)
    try {
      await removeAll(join(this.root, id))
    }
    catch (error) {
      throw new SidebarError('fs-error', `cannot delete it: ${textOf(error)}`, 400)
    }
  }

  /** Delete what is older than 30 days, and copies that were cut off. */
  async expire(now = Date.now()): Promise<void> {
    for (const id of await this.ids()) {
      const age = now - Number(ID.exec(id)![1])
      // Another bundsh may still be copying a new one.
      if (age > KEPT_DAYS * DAY || (age > DAY && !await pathTaken(join(this.root, id, 'item'))))
        await removeAll(join(this.root, id)).catch(() => {})
    }
  }

  private async ids(): Promise<string[]> {
    return (await readdir(this.root).catch(() => [])).filter(name => ID.test(name))
  }

  private async read(id: string, cwd: string): Promise<TrashMeta> {
    const gone = new SidebarError('not-found', 'This is no longer in the trash.', 404)
    if (!ID.test(id))
      throw gone
    const meta = await readFile(join(this.root, id, 'meta.json'), 'utf8').then(text => JSON.parse(text) as Partial<TrashMeta> | null, () => null)
    if (typeof meta?.path !== 'string' || meta.cwd !== cwd || typeof meta.isDir !== 'boolean' || !await pathTaken(join(this.root, id, 'item')))
      throw gone
    return meta as TrashMeta
  }
}
