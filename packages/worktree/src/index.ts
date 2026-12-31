import type { Context } from '@deepseek-ai/cordis'
import * as tools from '@deepseek-ai/dsh-experimental-tool-worktree'
import Worktrees from '@deepseek-ai/dsh-experimental-worktree'

export const name = 'bundsh-worktree'

export async function apply(ctx: Context): Promise<void> {
  if ((ctx.get as (key: string) => unknown)('worktrees') !== undefined) {
    ctx.logger.warn("bundsh-worktree: another worktrees service (such as the engine's built-in Git worktrees plugin) is already active; disable it so archive cleanup stays off.")
  }
  // `use()` was called `plugin()` before engine 0.4.1. The old name still works, but is deprecated.
  // The engine would remove a clean worktree when its session is archived, with files that Git ignores, such as .env.
  // That Git also runs filters from the repository's configuration, though in a sandbox.
  await ctx.use(Worktrees, { retainOnArchive: true })
  await ctx.use(tools)
}
