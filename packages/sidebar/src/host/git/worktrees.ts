/**
 * Creating and removing worktrees. They go where the engine's own worktree tools keep them, so that an agent finds them.
 * That folder is inside the repository, so Git needs no write access beyond what every other command here has.
 */
import { lstat, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { branchName, refuse } from './actions.ts'
import { currentOperation, listedWorktrees, repoRoot, resolveWorktree, runGit, writeRoot } from './git.ts'
import { inside } from './guard.ts'

const POOL = '.agents/worktrees'

/** The main checkout, or `root` where there is none, as with a bare repository. */
async function mainCheckout(root: string): Promise<string> {
  const first = (await listedWorktrees(root))[0]
  return realpath(first === undefined ? root : await resolveWorktree(root, first.path).catch(() => root))
}

/** A link on the way could lead out of the repository. */
async function refuseLinks(base: string, path: string): Promise<void> {
  let at = base
  for (const part of path.split('/')) {
    at = join(at, part)
    const found = await lstat(at).catch(() => undefined)
    if (found === undefined)
      return
    if (!found.isDirectory())
      refuse(`"${at}" is not a folder, so no worktree can be made there.`, 'worktree add')
  }
}

/** What the new worktree starts from: the local branch of that name, the one of a remote, or a new one at HEAD. */
async function startOf(root: string, name: string): Promise<string[]> {
  const refs = async (pattern: string): Promise<string[]> =>
    (await runGit(root, ['for-each-ref', '--format=%(refname)', pattern])).split('\n').filter(ref => ref !== '')
  if ((await refs(`refs/heads/${name}`)).includes(`refs/heads/${name}`))
    return [name]
  const remote = (await refs(`refs/remotes/*/${name}`)).filter(ref => ref.endsWith(`/${name}`))
  if (remote.length > 1)
    refuse(`Several remotes have a branch "${name}". Create the branch from one of them first.`, 'worktree add')
  return remote.length === 1 ? [remote[0]!] : [(await runGit(root, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim()]
}

/** Check out a branch, new or not, in a folder of its own. The checkout in `cwd` stays as it is. */
export async function addWorktree(cwd: string, name: string, selected?: string): Promise<{ path: string }> {
  // The sandbox on Windows cannot open the repository's Git directory to a command that runs in a worktree.
  if (process.platform === 'win32')
    refuse('On Windows, create the worktree with git worktree add in a terminal.', 'worktree add')
  const root = await writeRoot(cwd, selected)
  // Git checks the rest of the name, but only after it became part of a path.
  if (branchName(name).split('/').some(part => part === '' || part.startsWith('.')) || /[\\:*?[\]\s]/u.test(name))
    refuse(`"${name}" cannot be the name of a branch`, 'worktree add')
  const base = await mainCheckout(root)
  const path = join(base, POOL, name)
  await refuseLinks(base, `${POOL}/${name}`)
  if ((await listedWorktrees(root)).some(entry => entry.path !== base && inside(entry.path, path)))
    refuse(`Another worktree is already in the folder "${path}".`, 'worktree add')
  const start = await startOf(root, name)
  const branch = start[0] === name ? [] : [start[0]!.startsWith('refs/remotes/') ? '--track' : '--no-track', '-b', name]
  // Without the files at first: settings can apply to the new worktree alone, so they are checked once it exists.
  await runGit(base, ['worktree', 'add', '--no-checkout', ...branch, '--', path, ...start])
  if (await realpath(join(base, POOL)) === join(base, POOL))
    await writeFile(join(base, POOL, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error })
  try {
    await runGit(path, ['checkout', '--force'])
  }
  catch (error) {
    refuse(`The worktree "${path}" was made, but its files could not be checked out. ${error instanceof Error ? error.message : String(error)}`, 'checkout')
  }
  return { path }
}

/**
 * Delete the folder of a worktree. Its branch stays. Stops where that could lose work, because nothing brings it back.
 * @param busy - folders that agents are working in now.
 */
export async function removeWorktree(cwd: string, requested: string, busy: readonly string[], selected?: string): Promise<void> {
  const root = await repoRoot(cwd, selected)
  const base = await mainCheckout(root)
  const target = await realpath(await resolveWorktree(base, requested))
  const stop = (why: string): never => refuse(`This worktree was not removed: ${why}`, 'worktree remove')
  if (target === base)
    stop('it is the main checkout.')
  if (!inside(base, target))
    stop('it is outside the folder of the repository, where the sidebar may not delete. Use git worktree remove in a terminal.')
  if (inside(target, await realpath(cwd)))
    stop('this session is in it.')
  const working = await Promise.all(busy.map(folder => realpath(folder).catch(() => folder)))
  if (working.some(folder => inside(target, folder)))
    stop('a session is working in it. Stop it, or wait until it is done.')
  const listed = await listedWorktrees(base)
  // Git ignores that folder, so it would delete the other worktree with everything in it.
  if (listed.some(entry => entry.path !== target && inside(target, entry.path)))
    stop('another worktree is in its folder.')
  if (await runGit(target, ['status', '--porcelain', '--untracked-files=all']) !== '')
    stop('it has changes that are not committed.')
  if (await currentOperation(target) !== undefined)
    stop('a merge, rebase, cherry-pick or revert is not finished in it.')
  const [head, own] = await Promise.all([
    runGit(target, ['rev-parse', '--verify', 'HEAD^{commit}']),
    runGit(target, ['rev-parse', '--symbolic-full-name', 'HEAD']),
  ])
  const holders = (await runGit(target, ['for-each-ref', '--count=2', '--format=%(refname)', `--contains=${head.trim()}`, 'refs/heads', 'refs/remotes'])).split('\n')
  if (!holders.some(ref => ref !== '' && ref !== own.trim()))
    stop('it has commits that no other branch has. Merge or push them first.')
  await runGit(base, ['worktree', 'remove', '--', target])
}
