/**
 * Glob-style exclude patterns for the explorer tree and name search — the
 * VS Code `files.exclude` lineage. One compiled matcher serves BOTH host
 * consumption points (the `fs.tree` level listing and the `fs.search` walk)
 * so a pattern can never disagree between the two surfaces.
 *
 * Pattern grammar (a deliberate subset of VS Code's globs):
 *  - `name`            matches that base NAME at any depth (`Thumbs.db`);
 *  - `dir/name`        path-anchored at the session cwd (`build/out`);
 *  - doublestar-slash head (`**` + `/name`) matches at any depth (the head strips away);
 *  - `*` / `?`         wildcards within one segment; `**` spans segments.
 * Matching is case-sensitive on POSIX and case-insensitive on Windows (the
 * filesystem's own notion). Invalid shapes (empty, overlong, over the count
 * cap) are dropped silently — a malformed pattern must never break the tree.
 */
import { isAbsolute, relative, sep } from 'node:path'

/** Hard cap on how many patterns one request may carry (extras dropped). */
export const EXCLUDE_PATTERN_LIMIT = 64
/** Hard cap on one pattern's length (longer ones dropped). */
export const EXCLUDE_PATTERN_MAX_LENGTH = 256

/** One entry probe: the entry's absolute path and its base name. */
export type ExcludeTest = (entryPath: string, name: string) => boolean

/**
 * A compiled probe plus the canonical identity of the pattern set it was
 * built from. The identity exists so a caller can key a cache on the
 * FILTERING, not just on the directory: the host's level cache stores rows
 * already filtered, so serving a listing compiled from one pattern list to a
 * request carrying another would keep showing rows the user just excluded
 * (and hide rows just un-excluded) for the rest of the TTL. Two calls that
 * normalized to the same patterns share a key, so the cache still absorbs
 * repeat listings of an unchanged list.
 */
export interface ExcludeMatcher extends ExcludeTest {
  /** Canonical identity of the compiled pattern set ('' when nothing valid). */
  readonly key: string
}

/** One compiled pattern and the surface it claims. */
interface CompiledPattern {
  /**
   * 'name' tests the base name anywhere; 'path' tests the cwd-relative
   *  path anchored at the root; 'suffix' (a doublestar-slash head shape) tests
   *  the name
   *  OR any trailing segment run of the relative path.
   */
  kind: 'name' | 'path' | 'suffix'
  match: (value: string) => boolean
  signature: string
}

/**
 * Normalize one raw pattern (accepts unknown wire values): trim, unify
 * separators, drop the doublestar-slash head (remembered as a suffix kind) and the
 * `./` and trailing-/ decorations. Returns undefined for empty/invalid input.
 */
function normalizePattern(raw: unknown): { kind: CompiledPattern['kind'], body: string } | undefined {
  if (typeof raw !== 'string')
    return undefined
  let pattern = raw.trim().replace(/\\/g, '/')
  if (pattern.length > EXCLUDE_PATTERN_MAX_LENGTH)
    return undefined
  while (pattern.startsWith('./')) pattern = pattern.slice(2)
  while (pattern.startsWith('/')) pattern = pattern.slice(1)
  while (pattern.endsWith('/')) pattern = pattern.slice(0, -1)
  let kind: CompiledPattern['kind'] = 'name'
  if (pattern.startsWith('**/')) {
    kind = 'suffix'
    pattern = pattern.slice(3)
  }
  if (pattern === '' || pattern === '**') {
    // A bare `**` (or one that stripped to nothing) would swallow the whole
    // tree — refuse it instead of hiding everything.
    return undefined
  }
  if (kind === 'name' && pattern.includes('/'))
    kind = 'path'
  return { kind, body: pattern }
}

/**
 * Iterative linear-time glob matcher supporting `**` (spans `/`), `*` (within
 * one segment), and `?` (one non-`/` char) without RegExp backtracking.
 */
function compileGlob(body: string, insensitive: boolean): (value: string) => boolean {
  const pattern = insensitive ? body.toLowerCase() : body
  interface Token { kind: 'literal' | 'any' | 'star' | 'globstar', char: string }
  const tokens: Token[] = []
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i]!
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        while (pattern[i + 1] === '*') i += 1
        if (tokens.at(-1)?.kind !== 'globstar')
          tokens.push({ kind: 'globstar', char: '' })
      }
      else if (tokens.at(-1)?.kind !== 'star' && tokens.at(-1)?.kind !== 'globstar') {
        tokens.push({ kind: 'star', char: '' })
      }
    }
    else if (char === '?') {
      tokens.push({ kind: 'any', char: '' })
    }
    else {
      tokens.push({ kind: 'literal', char })
    }
  }
  return (rawValue: string): boolean => {
    const text = insensitive ? rawValue.toLowerCase() : rawValue
    const tLen = tokens.length
    const sLen = text.length
    let prev = new Uint8Array(sLen + 1)
    let curr = new Uint8Array(sLen + 1)
    prev[0] = 1
    for (let ti = 0; ti < tLen; ti += 1) {
      const token = tokens[ti]!
      curr.fill(0)
      if (token.kind === 'globstar') {
        let matched = false
        for (let si = 0; si <= sLen; si += 1) {
          if (prev[si] === 1) matched = true
          if (matched) curr[si] = 1
        }
      }
      else if (token.kind === 'star') {
        for (let si = 0; si <= sLen; si += 1) {
          if (prev[si] === 1) {
            curr[si] = 1
            for (let k = si; k < sLen && text[k] !== '/'; k += 1) {
              if (curr[k + 1] === 1) break
              curr[k + 1] = 1
            }
          }
        }
      }
      else if (token.kind === 'any') {
        for (let si = 0; si < sLen; si += 1) {
          if (prev[si] === 1 && text[si] !== '/')
            curr[si + 1] = 1
        }
      }
      else {
        const ch = token.char
        for (let si = 0; si < sLen; si += 1) {
          if (prev[si] === 1 && text[si] === ch)
            curr[si + 1] = 1
        }
      }
      const swap = prev
      prev = curr
      curr = swap
    }
    return prev[sLen] === 1
  }
}

/** The cwd-relative '/' path of `entryPath` (undefined when outside `root`). */
function relativeToRoot(root: string, entryPath: string): string | undefined {
  const rel = relative(root, entryPath).split(sep).join('/')
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel)
    ? undefined
    : rel
}

/**
 * Compile the wire patterns into one entry probe.
 * @param raw - the request payload's `exclude` field (anything; validated).
 * @param root - the session cwd the path-anchored patterns resolve against.
 * @param platform - case-folding semantics (`'win32'` matches insensitively).
 * @returns the probe (with its {@link ExcludeMatcher.key}), or undefined when
 * nothing valid was declared (callers skip filtering entirely then — the
 * no-pattern fast path).
 */
export function compileExcludePatterns(
  raw: unknown,
  root: string,
  platform: NodeJS.Platform | 'posix' = process.platform,
): ExcludeMatcher | undefined {
  if (!Array.isArray(raw))
    return undefined
  const compiled: CompiledPattern[] = []
  for (const item of raw) {
    if (compiled.length >= EXCLUDE_PATTERN_LIMIT)
      break
    const normalized = normalizePattern(item)
    if (normalized === undefined)
      continue
    const insensitive = platform === 'win32'
    compiled.push({
      kind: normalized.kind,
      match: compileGlob(normalized.body, insensitive),
      signature: `${normalized.kind}:${normalized.body}:${insensitive ? 'i' : ''}`,
    })
  }
  if (compiled.length === 0)
    return undefined
  const needsRel = compiled.some(pattern => pattern.kind !== 'name')
  const probe = (entryPath: string, name: string): boolean => {
    let rel: string | undefined
    for (const pattern of compiled) {
      if (pattern.kind === 'name') {
        if (pattern.match(name))
          return true
        continue
      }
      if (rel === undefined) {
        if (!needsRel)
          continue
        rel = relativeToRoot(root, entryPath) ?? ''
      }
      if (pattern.kind === 'path') {
        if (rel !== '' && pattern.match(rel))
          return true
        continue
      }
      // Suffix kind: the name itself or any trailing segment run of rel.
      if (pattern.match(name))
        return true
      if (rel !== '') {
        const segments = rel.split('/')
        for (let start = 0; start < segments.length - 1; start += 1) {
          if (pattern.match(segments.slice(start).join('/')))
            return true
        }
      }
    }
    return false
  }
  // The identity covers everything the probe reads: the compiled kinds and
  // their patterns (case-folding included) plus the root the path-anchored
  // kinds resolve against — two sessions with the same patterns but different
  // cwds match a given directory differently, so they must not share a cache
  // entry. NUL joins because no pattern body can contain one.
  const key = `${root}\0${compiled.map(pattern => pattern.signature).join('\0')}`
  return Object.assign(probe, { key })
}
