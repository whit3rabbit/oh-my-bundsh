/**
 * Which hooks of a repository the user allowed. A hook is a program that anyone who may write to the repository can
 * change, an agent included. So an approval counts for one checkout, one folder and the exact files in it. What those
 * files start in turn, such as a program in `node_modules`, can change without a new question. The dialog says so.
 */
import type { GitHookFile } from '../../shared/review-types.ts'
import { Buffer } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { lstat, readdir, readFile, readlink, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** `core.hooksPath` can name any folder, also the home directory. Nobody reads more than this before allowing it. */
const MAX_FILES = 200
const MAX_BYTES = 512 * 1024

export interface Hooks {
  /** The checkout. */
  repository: string
  /** Where Git finds the hooks. */
  folder: string
  files: GitHookFile[]
  fingerprint: string
}

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT'

/**
 * Read all files in the folder of the hooks, whether Git would start them or not, because a hook can use the others.
 * @throws when something in it cannot be shown to the user in full.
 */
export async function readHooks(checkout: string, reported: string): Promise<Hooks> {
  const repository = await realpath(checkout)
  const folder = await realpath(reported).catch((error: unknown) => {
    if (missing(error))
      return reported
    throw error
  })
  // Husky points Git at `.husky/_`, whose files start those of the same name in `.husky`.
  const husky = basename(folder) === '_'
  const top = husky ? dirname(folder) : folder
  const files: GitHookFile[] = []
  let bytes = 0
  const unusable = (what: string): never => { throw new Error(`The hooks in "${top}" cannot be allowed here: ${what}`) }
  const visit = async (directory: string, prefix: string): Promise<void> => {
    const names = await readdir(directory).catch((error: unknown) => {
      if (missing(error))
        return []
      throw error
    })
    for (const name of names.sort()) {
      const file = join(directory, name)
      const path = `${prefix}${name}`
      const link = (await lstat(file)).isSymbolicLink() ? await readlink(file) : undefined
      const found = await stat(file).catch((error: unknown) => {
        if (missing(error))
          return undefined
        throw error
      })
      if (found?.isDirectory() && link === undefined) {
        await visit(file, `${path}/`)
        continue
      }
      // Not only a link to a folder: reading a pipe would wait forever.
      if (found !== undefined && !found.isFile())
        unusable(`"${path}" is not a file.`)
      bytes += found?.size ?? 0
      if (files.length >= MAX_FILES || bytes > MAX_BYTES)
        unusable(`there is too much in that folder to look through (more than ${MAX_FILES} files or ${MAX_BYTES / 1024} KB).`)
      const content = found === undefined ? Buffer.alloc(0) : await readFile(file)
      let text = ''
      try {
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(content)
      }
      catch { unusable(`"${path}" is not text.`) }
      if (text.includes('\0'))
        unusable(`"${path}" is not text.`)
      const executable = process.platform === 'win32' || ((found?.mode ?? 0) & 0o111) !== 0
      files.push({ path, text, executable, runs: ((directory === folder && executable) || (husky && directory === top)) && !name.includes('.'), ...(link === undefined ? {} : { link }) })
    }
  }
  await visit(top, '')
  return { repository, folder, files, fingerprint: createHash('sha256').update(JSON.stringify([repository, folder, files])).digest('hex') }
}

/** The approvals, in a file of the profile, where a sandboxed agent cannot write. One for each checkout. */
export class HookApprovals {
  constructor(private readonly file: string) {}

  private cache: { mtimeMs: number, size: number, value: Map<string, string> } | undefined

  private read(): Map<string, string> {
    try {
      const info = statSync(this.file)
      if (this.cache !== undefined && this.cache.mtimeMs === info.mtimeMs && this.cache.size === info.size)
        return new Map(this.cache.value)
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (saved !== null && typeof saved === 'object') {
        const value = new Map(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
        this.cache = { mtimeMs: info.mtimeMs, size: info.size, value }
        return new Map(value)
      }
    }
    catch {
      this.cache = undefined
      /* No file yet, or a damaged one. Either way nothing is allowed. */
    }
    return new Map()
  }

  private write(approvals: Map<string, string>): void {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const draft = `${this.file}.${randomUUID()}`
    try {
      writeFileSync(draft, `${JSON.stringify(Object.fromEntries(approvals), null, 2)}\n`, { mode: 0o600 })
      for (let attempt = 1; ; attempt++) {
        try {
          renameSync(draft, this.file)
          break
        }
        catch (error) {
          const code = (error as NodeJS.ErrnoException).code
          if (attempt >= 10 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY'))
            throw error
        }
      }
      try {
        const info = statSync(this.file)
        this.cache = { mtimeMs: info.mtimeMs, size: info.size, value: new Map(approvals) }
      }
      catch {
        this.cache = undefined
      }
    }
    catch (error) {
      rmSync(draft, { force: true })
      throw error
    }
  }

  has({ repository, fingerprint }: Hooks): boolean {
    return this.read().get(repository) === fingerprint
  }

  allow({ repository, fingerprint }: Hooks): void {
    this.write(this.read().set(repository, fingerprint))
  }

  forget(repository: string): void {
    const approvals = this.read()
    if (approvals.delete(repository))
      this.write(approvals)
  }
}
