import type { Context } from '@deepseek-ai/cordis'
import * as tools from '@deepseek-ai/dsh-experimental-tool-worktree'
import Worktrees from '@deepseek-ai/dsh-experimental-worktree'

export const name = 'bundsh-worktree'

export async function apply(ctx: Context): Promise<void> {
  // `use()` was called `plugin()` before engine 0.4.1. The old name still works, but is deprecated.
  // The engine would remove a clean worktree when its session is archived. It runs that Git outside the sandbox, with
  // filters from the repository's configuration, which code inside the sandbox can write.
  await ctx.use(Worktrees, { retainOnArchive: true })
  await ctx.use(tools)
}
