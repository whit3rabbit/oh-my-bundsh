import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, relative, sep } from 'node:path'

const CANONICAL_TTL_MS = 5_000
const CANONICAL_MAX = 256
const TRUSTED_PATH_MAX = 64

const canonicalCache = new Map<string, { value: string, expires: number }>()
const trustedPathCache = new Map<string, { value: string, expires: number }>()
const trustedProgramCache = new Map<string, { value: string | undefined, expires: number }>()

function setBounded<T>(cache: Map<string, T>, key: string, value: T, max: number): void {
  cache.delete(key)
  cache.set(key, value)
  while (cache.size > max) {
    const oldest = cache.keys().next().value
    if (oldest === undefined)
      break
    cache.delete(oldest)
  }
}

function canonical(path: string, now = Date.now()): string {
  const hit = canonicalCache.get(path)
  if (hit !== undefined && hit.expires > now)
    return hit.value
  let value: string
  try {
    value = realpathSync.native(path)
  }
  catch {
    value = path
  }
  setBounded(canonicalCache, path, { value, expires: now + CANONICAL_TTL_MS }, CANONICAL_MAX)
  return value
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
  const now = Date.now()
  const processCwd = process.cwd()
  const key = `${cwd}\0${processCwd}\0${path}\0${home}`
  const hit = trustedPathCache.get(key)
  if (hit !== undefined && hit.expires > now)
    return hit.value
  const realHome = canonical(home, now)
  // Started from the home directory or above, everything the user installed would count as inside.
  const repositories = [...new Set([processCwd, canonical(processCwd, now), cwd, canonical(cwd, now)])]
    .filter(directory => !contains(directory, home) && !contains(directory, realHome))
  const value = path.split(delimiter).filter((entry) => {
    if (!isAbsolute(entry))
      return false
    const realEntry = canonical(entry, now)
    return !repositories.some(repository => contains(repository, entry) || contains(repository, realEntry))
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(realEntry)
  }).join(delimiter)
  setBounded(trustedPathCache, key, { value, expires: now + CANONICAL_TTL_MS }, TRUSTED_PATH_MAX)
  return value
}

/** The program a trusted PATH entry has, as an absolute path. */
export function trustedProgram(name: string, cwd?: string, safePath?: string): string | undefined {
  const resolvedPath = safePath ?? trustedPath(cwd)
  const now = Date.now()
  const key = `${name}\0${resolvedPath}`
  const hit = trustedProgramCache.get(key)
  if (hit !== undefined && hit.expires > now)
    return hit.value
  const value = Bun.which(name, { PATH: resolvedPath }) ?? undefined
  setBounded(trustedProgramCache, key, { value, expires: now + CANONICAL_TTL_MS }, CANONICAL_MAX)
  return value
}
