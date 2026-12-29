/** Files that only the user may read, in folders that are ours. */
import { randomBytes } from 'node:crypto'
import { chmodSync, linkSync, lstatSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'

const windows = process.platform === 'win32'

/** Makes the folder, or takes back what others may do in one that is there. A link could lead anywhere, so it is refused. */
export function privateFolder(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const info = lstatSync(path)
  if (!info.isDirectory()) throw new Error(`${path} is a link or a file. Remove it first.`)
  if (windows) return
  if (info.uid !== process.getuid!()) throw new Error(`${path} belongs to another user.`)
  if ((info.mode & 0o077) !== 0) chmodSync(path, 0o700)
}

/**
 * Writes a new file and puts it in the place of the old one, so that an old file's permissions do not stay and a link is
 * replaced, not followed. With `keep`, one that is already there stays, and the answer is false.
 */
export function writePrivate(path: string, text: string, keep = false): boolean {
  const draft = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  try {
    writeFileSync(draft, text, { mode: 0o600, flag: 'wx' })
    if (!keep) renameSync(draft, path)
    else try { linkSync(draft, path) } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      // Some file systems have no links of this kind.
      try { writeFileSync(path, text, { mode: 0o600, flag: 'wx' }) } catch (second) {
        if ((second as NodeJS.ErrnoException).code === 'EEXIST') return false
        throw second
      }
    }
    return true
  } finally {
    rmSync(draft, { force: true })
  }
}

/** Whether only the user could have read or changed this file so far. */
export function isPrivate(path: string): boolean {
  const info = lstatSync(path)
  return info.isFile() && (windows || (info.uid === process.getuid!() && (info.mode & 0o077) === 0))
}
