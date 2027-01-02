import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, relative, sep } from 'node:path'

function canonical(path: string): string {
  try {
    return realpathSync.native(path)
  }
  catch {
    return path
  }
}

function fold(path: string): string {
  return process.platform === 'darwin' || process.platform === 'win32' ? path.toLowerCase() : path
}

function contains(parent: string, child: string): boolean {
  const between = relative(fold(parent), fold(child))
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/**
 * PATH without the entries a repository can fill: relative ones, those inside the directory bundsh started in or inside
 * `cwd`, and `node_modules/.bin`, which package scripts add. The programs started get the same PATH, as Git starts
 * others from it (ssh, credential helpers).
 */
export function trustedPath(cwd = process.cwd(), path = process.env.PATH ?? '', home = homedir()): string {
  const realHome = canonical(home)
  // Started from the home directory or above, everything the user installed would count as inside.
  const repositories = [...new Set([process.cwd(), canonical(process.cwd()), cwd, canonical(cwd)])]
    .filter(directory => !contains(directory, home) && !contains(directory, realHome))
  return path.split(delimiter).filter((entry) => {
    if (!isAbsolute(entry))
      return false
    const realEntry = canonical(entry)
    return !repositories.some(repository => contains(repository, entry) || contains(repository, realEntry))
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(realEntry)
  }).join(delimiter)
}

/** The program a trusted PATH entry has, as an absolute path. `safePath` is the answer of `trustedPath(cwd)`, if the caller has it. */
export function trustedProgram(name: string, cwd?: string, safePath = trustedPath(cwd)): string | undefined {
  return Bun.which(name, { PATH: safePath }) ?? undefined
}
