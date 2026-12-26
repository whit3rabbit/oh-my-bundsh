import { homedir } from 'node:os'
import { delimiter, isAbsolute, relative, sep } from 'node:path'

function contains(parent: string, child: string): boolean {
  const between = relative(parent, child)
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/**
 * PATH without the entries a repository can fill: relative ones, those inside the directory bundsh started in or inside
 * `cwd`, and `node_modules/.bin`, which package scripts add. The programs started get the same PATH, as Git starts
 * others from it (ssh, credential helpers).
 */
export function trustedPath(cwd = process.cwd(), path = process.env.PATH ?? '', home = homedir()): string {
  // Started from the home directory or above, everything the user installed would count as inside.
  const repositories = [process.cwd(), cwd].filter(directory => !contains(directory, home))
  return path.split(delimiter).filter(entry => isAbsolute(entry)
    && !repositories.some(repository => contains(repository, entry))
    && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)).join(delimiter)
}

/** The program a trusted PATH entry has, as an absolute path. */
export function trustedProgram(name: string, cwd?: string): string | undefined {
  return Bun.which(name, { PATH: trustedPath(cwd) }) ?? undefined
}
