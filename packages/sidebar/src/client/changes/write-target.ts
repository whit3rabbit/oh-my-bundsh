import type { SessionScope } from '../shell/api.ts'

/** The checkout that a Git change is for. */
export interface WriteTarget { scope: SessionScope, worktree: string | undefined }

/**
 * One checkout root in the form comparisons use: `git rev-parse` reports
 *  forward slashes, React state may carry the shell's backslashes, Windows
 *  folds case, and a trailing separator means the same directory.
 *
 *  Case folds only for Windows spellings. POSIX keeps case: a container
 *  workspace can legally hold `Foo` and `foo` as two different checkouts, and
 *  folding would light up both chips.
 */
export function rootKey(value: string | undefined): string {
  const key = (value ?? '').replaceAll('\\', '/').replace(/\/+$/, '')
  return /^[a-z]:\//i.test(key)
    ? key.toLowerCase()
    : key
}

/** Whether two spellings name the SAME checkout root. */
export function sameRepoRoot(left: string | undefined, right: string | undefined): boolean {
  return rootKey(left) === rootKey(right)
}

/**
 * Name the checkout that is on screen, so that the host never chooses one: it follows the agent, and even a file that
 * the agent reads in another worktree moves it there.
 *
 * A worktree that was selected is named as such, and is changed wherever the session is. Otherwise the panel follows the
 * session, and the root goes along as the repository: the host refuses when the session has moved on.
 * @param scope - the session, with the repository that the user picked, if any.
 * @param root - what the status on screen is about.
 * @param statusWorktree - the worktree that this status was asked for, if it does not just follow the session.
 * @param selectedWorktree - the selected one. The first listing selects the session's own, so it can be out of date.
 */
export function writeTarget(scope: SessionScope, root: string | undefined, statusWorktree: string | undefined, selectedWorktree: string | undefined): WriteTarget {
  if (statusWorktree !== undefined)
    return { scope, worktree: statusWorktree }
  if (root === undefined)
    return { scope, worktree: undefined }
  return sameRepoRoot(selectedWorktree, root)
    ? { scope, worktree: selectedWorktree }
    : { scope: { ...scope, repoRoot: root }, worktree: undefined }
}
