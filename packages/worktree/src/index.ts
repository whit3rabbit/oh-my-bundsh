import type { Context } from '@deepseek-ai/cordis'
import * as tools from '@deepseek-ai/dsh-experimental-tool-worktree'
import Worktrees from '@deepseek-ai/dsh-experimental-worktree'

export const name = 'bundsh-worktree'

export async function apply(ctx: Context): Promise<void> {
  if ((ctx.get as (key: string) => unknown)('worktrees') !== undefined) {
    ctx.logger.warn("bundsh-worktree: another worktrees service (such as the engine's built-in Git worktrees plugin) is already active; disable it so archive cleanup stays off.")
  }
  // The engine would remove a clean worktree when its session is archived. It runs that Git outside the sandbox, with
  // filters from the repository's configuration, which code inside the sandbox can write.
  await ctx.plugin(Worktrees, { retainOnArchive: true })
  await ctx.plugin(tools)
}
