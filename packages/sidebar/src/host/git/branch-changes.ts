/**
 * What a branch changed: the files as they are now, uncommitted and untracked ones included, against the commit where
 * the branch left another one. The new side is the working tree, so its line numbers are those of the real files.
 */
import type { BranchChanges, BranchFile } from '../../shared/review-types.ts'
import { SidebarError } from '../wire.ts'
import { parseNumstat, repoRoot, runGit } from './git.ts'

const MAX_FILES = 2000
/** A menu with more is of no use. The newest come first. */
const MAX_BASES = 200
const COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u
/** Used where the remote does not say which branch is its default. */
const USUAL = ['refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master']

/** Parse `git for-each-ref` with a name and the branch it stands for, and find the default to compare with. */
export function parseBases(raw: string): { names: string[], standard: string | undefined } {
  const refs = raw.split('\n').filter(line => line !== '').map((line) => {
    const [name = '', target = ''] = line.split('\0')
    return { name, target }
  })
  // `origin/HEAD` is not a branch. It names the default one.
  const names = refs.filter(({ target }) => target === '').map(({ name }) => name)
  const known = new Set(names)
  const heads = refs.filter(({ name, target }) => name.endsWith('/HEAD') && known.has(target))
  const standard = (heads.find(({ name }) => name === 'refs/remotes/origin/HEAD') ?? heads[0])?.target
    ?? USUAL.find(name => known.has(name))
  return { names, standard }
}

/** Parse `git diff --name-status -z`: a letter, then one path, or two for a rename or a copy. */
export function parseNameStatus(raw: string): BranchFile[] {
  const fields = raw.split('\0')
  const files = new Map<string, BranchFile>()
  for (let at = 0; at + 1 < fields.length;) {
    const letter = fields[at]!.slice(0, 1)
    if (letter === 'R' || letter === 'C') {
      if (at + 2 >= fields.length)
        break
      files.set(fields[at + 2]!, { letter, oldPath: fields[at + 1]!, path: fields[at + 2]! })
      at += 3
    }
    else {
      // A file in a merge conflict is listed as unmerged (U) and can be listed again with how it changed.
      const path = fields[at + 1]!
      if (letter !== 'U' || !files.has(path))
        files.set(path, { letter: letter === 'U' ? 'M' : letter, path })
      at += 2
    }
  }
  return [...files.values()]
}

/**
 * List what the branch changed.
 * @param cwd - a folder of the repository.
 * @param wanted - full name of the branch to compare with. One that is gone is replaced by the default.
 * @param selected - the repository, where the folder holds several.
 */
export async function branchChanges(cwd: string, wanted?: string, selected?: string): Promise<BranchChanges> {
  const root = await repoRoot(cwd, selected)
  const { names, standard } = parseBases(await runGit(root, [
    'for-each-ref', '--sort=-committerdate', '--format=%(refname)%00%(symref)', 'refs/heads', 'refs/remotes',
  ]))
  // Only a name from Git's own list reaches the commands below, so it can never be read as an option.
  const base = wanted !== undefined && names.includes(wanted) ? wanted : standard
  const bases = names.slice(0, MAX_BASES)
  for (const name of [standard, base]) {
    if (name !== undefined && !bases.includes(name))
      bases.unshift(name)
  }
  const nothing = { bases, root, files: [], truncated: false }
  if (base === undefined)
    return nothing
  const mergeBase = (await runGit(root, ['merge-base', base, 'HEAD']).catch(() => '')).trim()
  // Histories without a common commit, a shallow clone that cut it off, or no commit yet.
  if (!COMMIT.test(mergeBase))
    return { ...nothing, base }
  const [status, numbers, untracked] = await Promise.all([
    runGit(root, ['diff', '--name-status', '-z', '--find-renames', mergeBase]),
    runGit(root, ['diff', '--numstat', '-z', '--find-renames', mergeBase]),
    runGit(root, ['ls-files', '--others', '--exclude-standard', '-z'], undefined, { maxNulFields: MAX_FILES + 1 }),
  ])
  const counts = parseNumstat(numbers)
  const tracked = parseNameStatus(status).map((file) => {
    const found = counts.get(file.path)
    return found === undefined ? file : { ...file, counts: found }
  })
  // A path with a slash at its end is another repository inside this one. What follows the last NUL can be cut off.
  const added = untracked.split('\0').slice(0, -1).filter(path => !path.endsWith('/')).map(path => ({ path, letter: '?' }))
  // A file that was removed from the index only is in both lists. For Git it is deleted.
  const seen = new Set(tracked.map(({ path }) => path))
  const files = [...tracked, ...added.filter(({ path }) => !seen.has(path))].sort((a, b) => a.path < b.path ? -1 : 1)
  return { bases, base, mergeBase, root, files: files.slice(0, MAX_FILES), truncated: files.length > MAX_FILES }
}

/** The diff of one file against the merge base. `oldPath` lets Git see a rename, which one path alone hides. */
export async function branchDiff(cwd: string, mergeBase: string, path: string, oldPath?: string, selected?: string): Promise<string> {
  if (!COMMIT.test(mergeBase))
    throw new SidebarError('bad-request', '"mergeBase" must be a full commit id')
  return runGit(await repoRoot(cwd, selected), [
    '--literal-pathspecs', 'diff', '--no-ext-diff', '--no-color', '-U3', '--find-renames', mergeBase, '--',
    ...oldPath === undefined ? [path] : [oldPath, path],
  ])
}
