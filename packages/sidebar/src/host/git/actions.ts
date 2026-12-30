/** The everyday commands beside commit, push and pull: fetch, branches, amend, stashes, and giving up a merge. */
import type { GitHooks, GitStash } from '../../shared/review-types.ts'
import { currentOperation, GitCommandError, repoRoot, runGit, writeRoot } from './git.ts'
import { allowHooks, forgetHooks, repositoryHooks } from './guard.ts'

export const refuse = (message: string, command: string): never => { throw new GitCommandError(message, 'git-error', command) }

/** Update the remote branches. It changes no file and no branch of the user. */
export async function fetchRemote(cwd: string, selected?: string): Promise<void> {
  await runGit(await writeRoot(cwd, selected), ['fetch'])
}

/** `switch -c` would read a name like `-x` as an option, and `@{-1}` stands for another branch. Git checks the rest. */
export function branchName(name: string): string {
  return name === '' || name.startsWith('-') || name.includes('@{')
    ? refuse(`"${name}" cannot be the name of a branch`, 'branch')
    : name
}

/** Create a branch where HEAD is, and switch to it. What is not committed stays as it is. */
export async function createBranch(cwd: string, name: string, selected?: string): Promise<void> {
  await runGit(await writeRoot(cwd, selected), ['switch', '--no-track', '-c', branchName(name)])
}

export async function renameBranch(cwd: string, from: string, to: string, selected?: string): Promise<void> {
  await runGit(await writeRoot(cwd, selected), ['branch', '-m', '--end-of-options', from, branchName(to)])
}

/** Delete a branch. Git refuses if it has commits that neither its upstream nor HEAD has. */
export async function deleteBranch(cwd: string, name: string, selected?: string): Promise<void> {
  await runGit(await writeRoot(cwd, selected), ['branch', '-d', '--end-of-options', name])
}

/** Put the staged changes into the last commit. Without a message it keeps its own. */
export async function amend(cwd: string, message: string | undefined, selected?: string): Promise<void> {
  const root = await writeRoot(cwd, selected)
  // Any remote branch, not only the upstream: a branch may be pushed without one.
  const published = (await runGit(root, ['for-each-ref', '--contains', 'HEAD', '--count=1', '--format=%(refname:short)', 'refs/remotes'])).trim()
  if (published !== '')
    refuse(`The last commit is already on ${published}, so it was not changed. Make a new commit instead.`, 'commit --amend')
  await runGit(root, ['commit', '--amend', ...(message === undefined ? ['--no-edit'] : ['-m', message])])
}

const MAX_STASHES = 100

async function stashesOf(root: string): Promise<GitStash[]> {
  if ((await runGit(root, ['for-each-ref', '--format=%(refname)', 'refs/stash'])).trim() === '')
    return []
  // `git stash list` is this command. `-z`, because a message can hold anything else.
  const fields = (await runGit(root, ['log', '-g', '-z', '-n', String(MAX_STASHES), '--format=%H%x00%ct%x00%gs', 'refs/stash', '--'])).split('\0')
  const found: GitStash[] = []
  for (let index = 0; index + 2 < fields.length; index += 3)
    found.push({ id: fields[index]!.trim(), time: Number(fields[index + 1]) * 1000, message: fields[index + 2]! })
  return found
}

/** The newest stashes of the repository. All its worktrees share them. */
export async function stashes(cwd: string, selected?: string): Promise<GitStash[]> {
  return stashesOf(await repoRoot(cwd, selected))
}

/** Put the uncommitted changes aside. */
export async function stash(cwd: string, message: string | undefined, untracked: boolean, selected?: string): Promise<void> {
  const answer = await runGit(await writeRoot(cwd, selected), [
    'stash',
    'push',
    ...(untracked ? ['--include-untracked'] : []),
    ...(message === undefined ? [] : ['-m', message]),
  ])
  // Git calls this a success.
  if (answer.startsWith('No local changes to save'))
    refuse('There is nothing to stash.', 'stash push')
}

/** Where a stash is in the list now. Its position changes whenever anyone adds or drops one, in any worktree. */
async function positionOf(root: string, id: string): Promise<{ position: number, message: string }> {
  const list = await stashesOf(root)
  const position = list.findIndex(entry => entry.id === id)
  return position < 0
    ? refuse('This stash is gone. Another worktree or a terminal may have used it.', 'stash')
    : { position, message: list[position]!.message }
}

/** Bring the changes of a stash back. The stash stays. */
export async function applyStash(cwd: string, id: string, selected?: string): Promise<void> {
  const root = await writeRoot(cwd, selected)
  await positionOf(root, id)
  const conflicts = async (): Promise<boolean> => (await runGit(root, ['ls-files', '--unmerged', '-z'])) !== ''
  const before = await conflicts()
  try {
    await runGit(root, ['stash', 'apply', id])
  }
  catch (error) {
    // Git writes about conflicts to its output, not as an error.
    if (!before && await conflicts())
      refuse('The changes are back, but some conflict with the files as they are now. Resolve them under "Merge Changes". The stash is still there.', 'stash apply')
    throw error
  }
}

export async function dropStash(cwd: string, id: string, selected?: string): Promise<void> {
  const root = await writeRoot(cwd, selected)
  const { position, message } = await positionOf(root, id)
  // Git drops by position only, so another worktree could move the list just now. Then put the wrong one back.
  const dropped = /\(([0-9a-f]{40,64})\)\s*$/u.exec(await runGit(root, ['stash', 'drop', `stash@{${position}}`]))?.[1]
  if (dropped !== undefined && dropped !== id) {
    await runGit(root, ['stash', 'store', '-m', message, dropped])
    refuse('The list of stashes changed at the same moment, so nothing was deleted. Try again.', 'stash drop')
  }
}

/** Give up an unfinished merge, cherry-pick or revert, and go back to how it was before. */
export async function abort(cwd: string, operation: string, selected?: string): Promise<void> {
  const root = await writeRoot(cwd, selected)
  if ((operation !== 'merge' && operation !== 'cherry-pick' && operation !== 'revert') || await currentOperation(root) !== operation)
    return refuse(`No ${operation} is under way any more.`, 'abort')
  await runGit(root, [operation, '--abort'])
}

const asCommandError = (error: unknown): never => refuse(error instanceof Error ? error.message : String(error), 'hooks')

/** The hooks of the repository that a commit or push here would start. */
export async function hooks(cwd: string, selected?: string): Promise<GitHooks> {
  return repositoryHooks(await writeRoot(cwd, selected)).catch(asCommandError)
}

export async function allow(cwd: string, fingerprint: string, selected?: string): Promise<void> {
  await allowHooks(await writeRoot(cwd, selected), fingerprint).catch(asCommandError)
}

export async function forget(cwd: string, selected?: string): Promise<void> {
  await forgetHooks(await writeRoot(cwd, selected)).catch(asCommandError)
}
