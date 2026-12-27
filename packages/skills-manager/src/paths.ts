/** Path checks that the plugin and its runner share. */
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, sep } from 'node:path'

export function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

export function safeRealpath(path: string): string | undefined {
  try { return realpathSync(path) } catch { return undefined }
}

/** Whether `path`, or the nearest parent that exists, really is inside `boundary` once links are followed. */
export function staysInside(boundary: string, path: string): boolean {
  let existing = path
  // lstat, so that a dangling link counts as existing and is refused below.
  while (!lstatSync(existing, { throwIfNoEntry: false }) && existing !== dirname(existing)) existing = dirname(existing)
  const real = safeRealpath(existing)
  const realBoundary = safeRealpath(boundary)
  return real !== undefined && realBoundary !== undefined && isWithin(realBoundary, real)
}
