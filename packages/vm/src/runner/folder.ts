/**
 * A folder of this computer, as the VM gets it. The SDK opens a file by its whole path, and only its last part may not be
 * a link. Its own lock against a folder that becomes a link meanwhile covers one process, but two servers of a plugin are
 * two processes with the same data folder: one could swap a folder for a link while the other reads in it, and so reach
 * any file of the user. So no path goes through a link, and the VM can neither make nor move one.
 */
import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { nodeFs } from 'unkernel/node'

type HostFolder = ReturnType<typeof nodeFs>

const refused = (code: string, why: string): Error => Object.assign(new Error(why), { code })

export function folderFs(folder: string): HostFolder {
  const fs = nodeFs(folder)
  const root = resolve(folder)
  const isLink = async (path: string): Promise<boolean> => (await lstat(root + path)).isSymbolicLink()
  /** Each folder on the way to `path`, and with `whole` also what is there. */
  const direct = async (path: string, whole = false): Promise<void> => {
    const parts = path.split('/').filter(part => part !== '')
    // The SDK refuses these too, but only after we looked.
    if (!path.startsWith('/') || parts.some(part => part === '.' || part === '..')) throw refused('EINVAL', 'a bad path')
    for (let count = 1; count < parts.length + (whole ? 1 : 0); count++) {
      if (!(await lstat(`${root}/${parts.slice(0, count).join('/')}`)).isDirectory()) throw refused('ENOTDIR', 'a path through something that is no folder')
    }
  }
  return {
    ...fs,
    getattr: async (path) => { await direct(path); return fs.getattr(path) },
    readdir: async (path) => { await direct(path, true); return fs.readdir(path) },
    readlink: async (path) => { await direct(path); return fs.readlink!(path) },
    open: async (path, flags) => { await direct(path); return fs.open(path, flags) },
    create: async (path, mode) => { await direct(path); return fs.create!(path, mode) },
    mkdir: async (path, mode) => { await direct(path); return fs.mkdir!(path, mode) },
    remove: async (path, isFolder) => { await direct(path); return fs.remove!(path, isFolder) },
    setattr: async (path, attr) => { await direct(path); return fs.setattr!(path, attr) },
    link: async (target, path) => { await direct(target); await direct(path); return fs.link!(target, path) },
    rename: async (from, to) => {
      await direct(from)
      await direct(to)
      if (await isLink(from)) throw refused('EPERM', 'a link stays where it is')
      return fs.rename!(from, to)
    },
    symlink: () => Promise.reject(refused('EPERM', 'the VM makes no links in a folder of this computer')),
  }
}
