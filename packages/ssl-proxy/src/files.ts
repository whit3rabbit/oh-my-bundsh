/** Writes the files of this plugin, which hold a key and a password. */
import { randomBytes } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Make sure that this is a folder, not a link to one, and that only the user can open it. */
export function ownFolder(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const found = lstatSync(path)
  if (!found.isDirectory()) throw new Error(`${path} is a link or a file. Move it away first.`)
  // Windows gives a file the rights of its folder, which is in the user's own.
  if (process.platform === 'win32') return
  if (found.uid !== process.getuid?.()) throw new Error(`${path} belongs to another user.`)
  if ((found.mode & 0o777) !== 0o700) chmodSync(path, 0o700)
}

/** A new file takes the place of the old one, so neither a link nor the old file's rights matter. */
export function replaceFile(path: string, text: string): void {
  ownFolder(dirname(path))
  const next = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  try {
    writeFileSync(next, text, { mode: 0o600, flag: 'wx' })
    renameSync(next, path)
  } finally {
    rmSync(next, { force: true })
  }
}

/** Write it unless there is one, and say whether that worked. */
export function createFile(path: string, text: string): boolean {
  ownFolder(dirname(path))
  try {
    writeFileSync(path, text, { mode: 0o600, flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}

/** Undefined when there is none, or when it is a link. Others lose the right to read it. */
export function readOwnFile(path: string): string | undefined {
  try {
    const found = lstatSync(path)
    if (!found.isFile()) return undefined
    if (process.platform !== 'win32' && (found.mode & 0o077) !== 0) chmodSync(path, 0o600)
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}
