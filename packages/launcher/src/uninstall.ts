/** Removes what bundsh wrote to this computer. npm runs nothing when it removes a package, so the user has to ask. */
import { existsSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, isAbsolute } from 'node:path'
import { removeIcon } from './desktop.ts'
import { engineDir } from './engine.ts'
import { profileDir, unlinkPackages } from './profile.ts'

/** Delete what bundsh can make again: downloaded engines, the links to its plugins, and the icon of its window. */
export function removeInstallation(home: string): void {
  removeIcon(home)
  unlinkPackages(home)
  rmSync(dirname(engineDir(home)), { recursive: true, force: true })
}

/** What `purge` would delete. Throws unless the directory is clearly only for bundsh: BUNDSH_HOME can name any. */
export function purgeable(home: string): string[] {
  if (!existsSync(home)) return []
  const real = realpathSync(home)
  const toUser = relative(real, realpathSync(homedir()))
  // Without `..`, the user's own directory is this one or inside it. That covers the root of a disk too.
  if (!toUser.startsWith('..') && !isAbsolute(toUser)) throw new Error(`${home} contains your home directory. Nothing was deleted`)
  if (!existsSync(join(profileDir(home), 'package.json'))) throw new Error(`${home} does not look like a bundsh directory. Nothing was deleted`)
  const entries = readdirSync(home).sort()
  if (entries.includes('.git')) throw new Error(`${home} is a Git repository. Nothing was deleted. Delete it yourself if you want to`)
  return entries
}

/** Delete everything, with sessions, settings and keys. */
export function purge(home: string): void {
  if (purgeable(home).length === 0) return
  // First the links, so that nothing deletes the plugins that they point to.
  unlinkPackages(home)
  // The directory itself may be a link that the user made.
  rmSync(realpathSync(home), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  rmSync(home, { force: true })
}
