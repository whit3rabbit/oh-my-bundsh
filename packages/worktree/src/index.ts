import type { Context } from '@deepseek-ai/cordis'
import * as tools from '@deepseek-ai/dsh-experimental-tool-worktree'
import Worktrees from '@deepseek-ai/dsh-experimental-worktree'

export const name = 'bundsh-worktree'

export async function apply(ctx: Context): Promise<void> {
  // The engine would remove a clean worktree when its session is archived, with files that Git ignores, such as .env.
  // That Git also runs filters from the repository's configuration, though in a sandbox.
  await ctx.plugin(Worktrees, { retainOnArchive: true })
  await ctx.plugin(tools)
}
