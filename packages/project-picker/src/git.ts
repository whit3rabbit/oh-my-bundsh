/**
 * Whether there is a Git to start. The engine reads the branch as soon as a new session is on the screen, and on a Mac
 * without Apple's developer tools `/usr/bin/git` exists all the same: starting it opens a dialog that offers to install
 * them. So this looks first, and starts no Git.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const developerTools = async (): Promise<unknown> => promisify(execFile)('/usr/bin/xcode-select', ['-p'], { timeout: 5_000 })

export async function findGit(PATH: string, platform = process.platform, tools = developerTools): Promise<string | undefined> {
  const git = Bun.which('git', { PATH }) ?? undefined
  if (platform !== 'darwin' || git !== '/usr/bin/git') return git
  return await tools().then(() => git, () => undefined)
}
