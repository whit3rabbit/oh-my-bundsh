/**
 * Stage, unstage or discard one hunk of a file.
 *
 * The browser never sends a patch, only which hunk of which diff it means. The diff is read again here, and a hunk of
 * another diff than the one that the user saw is refused. So a page cannot make Git write text of its own.
 */
import { createHash } from 'node:crypto'
import { GitCommandError, literalPathspec, repoRoot, runGit, writeRoot } from './git.ts'

export type HunkAction = 'stage' | 'unstage' | 'discard'

/** The diff of a file, one character per byte: a patch must keep the bytes of a file that is not UTF-8. */
async function read(root: string, path: string, staged: boolean): Promise<string> {
  return runGit(root, [
    ...literalPathspec(path),
    'diff',
    '--no-ext-diff',
    '--no-color',
    '-U3',
    // The user's settings can leave these out or change them, and `git apply` needs them.
    '--src-prefix=a/',
    '--dst-prefix=b/',
    ...(staged ? ['--cached'] : []),
    '--',
    path,
  ], undefined, { encoding: 'latin1' })
}

/** Split a diff into what `git apply` needs. Undefined where a single hunk has no meaning of its own. */
function split(diff: string): { header: string, hunks: string[] } | undefined {
  // `@@` at the start of a line is always a hunk header: lines of the file follow a space, a plus or a minus.
  const [head = '', ...hunks] = diff.split(/^(?=@@ )/mu)
  const lines = head.split('\n')
  const names = lines.filter(line => /^(?:diff --git |--- |\+\+\+ )/u.test(line))
  // One file, no rename, not in a conflict (`diff --cc`), and with text on both sides.
  if (hunks.length === 0 || names.length !== 3 || !lines[0]!.startsWith('diff --git ') || hunks.some(hunk => /^diff /mu.test(hunk)))
    return undefined
  // Not for new or deleted files, links and submodules. A change of the mode is not part of a hunk, so it stays out.
  if (lines.some(line => /^(?:new file|deleted file|rename|copy|similarity) /u.test(line)) || lines.some(line => /^(?:old mode|new mode|index \S+) (?!100)\d+$/u.test(line)))
    return undefined
  return { header: `${names.join('\n')}\n`, hunks }
}

const versionOf = (diff: string): string => createHash('sha256').update(diff, 'latin1').digest('hex')

/** The diff of one file. `version` is there only if its hunks can be staged one by one, and names this exact diff. */
export async function fileDiff(cwd: string, path: string, staged: boolean, selected?: string): Promise<{ diff: string, version?: string }> {
  const raw = await read(await repoRoot(cwd, selected), path, staged)
  const diff = Buffer.from(raw, 'latin1').toString('utf8')
  return split(raw) === undefined ? { diff } : { diff, version: versionOf(raw) }
}

/**
 * Give both sides of a hunk the start line of the side that must match: the old one, or the new one in reverse.
 *
 * `git apply` looks first at the start line of the result, which counts the hunks above as applied too. They are not,
 * so that line is off by what they add or remove, and if the same lines are also there, Git changes those and reports
 * success. The counts stay as they are. A start of 0, for an empty side, is right for both: the file is empty there.
 */
function alone(hunk: string, reverse: boolean): string {
  return hunk.replace(/^@@ -(\d+)((?:,\d+)?) \+(\d+)((?:,\d+)?)/u, (_, old: string, oldCount: string, now: string, newCount: string) => {
    const start = reverse ? now : old
    return `@@ -${start}${oldCount} +${start}${newCount}`
  })
}

/** Apply hunk `index` of the diff `version`. */
export async function applyHunk(cwd: string, path: string, action: HunkAction, index: number, version: string, selected?: string): Promise<void> {
  const root = await writeRoot(cwd, selected)
  const raw = await read(root, path, action === 'unstage')
  const parts = split(raw)
  const hunk = parts?.hunks[index]
  if (parts === undefined || hunk === undefined || versionOf(raw) !== version)
    throw new GitCommandError('The file changed after this diff was shown, so nothing was done. Look at the new diff and try again.', 'git-error', 'apply')
  await runGit(root, [
    'apply',
    // The user's settings could correct white space or accept other lines than these.
    '--whitespace=nowarn',
    '--no-ignore-whitespace',
    ...(action === 'discard' ? [] : ['--cached']),
    ...(action === 'stage' ? [] : ['--reverse']),
    '-',
  ], undefined, { input: Buffer.from(parts.header + alone(hunk, action !== 'stage'), 'latin1') })
}
