/**
 * Whether there is a Git to start. On a Mac without Apple's developer tools `/usr/bin/git` exists all the same, and
 * starting it opens a dialog that offers to install them. The sidebar asks for the status by itself, so it must look first.
 */
import type { GitProblem } from '../../shared/review-types.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { trustedProgram } from '../trusted-path.ts'

const run = promisify(execFile)
/** The first with `git config --show-scope`, which the guard needs to tell the user's settings from a repository's. */
const OLDEST = [2, 26] as const
/** Only what works is remembered, so that Git is found once it is installed. */
const working = new Set<string>()
const probing = new Map<string, Promise<{ git: string } | { problem: GitProblem }>>()

export function tooOld(version: string): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number)
  return major < OLDEST[0] || (major === OLDEST[0] && minor < OLDEST[1])
}

/** The Git to start, or why there is none. */
export async function findGit(
  cwd: string,
  developerTools: () => Promise<unknown> = async () => run('/usr/bin/xcode-select', ['-p']),
  safePath?: string,
): Promise<{ git: string } | { problem: GitProblem }> {
  const git = trustedProgram('git', cwd, safePath)
  const platform = process.platform
  if (git === undefined)
    return { problem: { platform } }
  if (working.has(git))
    return { git }
  const existing = probing.get(git)
  if (existing !== undefined)
    return existing
  const promise = (async (): Promise<{ git: string } | { problem: GitProblem }> => {
    if (platform === 'darwin' && git === '/usr/bin/git' && !await developerTools().then(() => true, () => false))
      return { problem: { platform } }
    // In a folder that no repository can fill. An answer that cannot be read is no reason to refuse.
    const version = await run(git, ['--version'], { cwd: '/', timeout: 10_000, windowsHide: true }).then(({ stdout }) => /\d+\.\d+(?:\.\d+)?/u.exec(stdout)?.[0], () => undefined)
    if (version !== undefined && tooOld(version))
      return { problem: { platform, version } }
    working.add(git)
    return { git }
  })().finally(() => {
    if (probing.get(git) === promise)
      probing.delete(git)
  })
  probing.set(git, promise)
  return promise
}
