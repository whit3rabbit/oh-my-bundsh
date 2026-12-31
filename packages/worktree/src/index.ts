import type { Context } from '@deepseek-ai/cordis'
import * as tools from '@deepseek-ai/dsh-experimental-tool-worktree'

export const name = 'bundsh-worktree'

export function apply(ctx: Context): void {
  // @bundsh/project-picker starts the service. Only one plugin may, and that one is on by default, so without it these
  // tools wait instead of starting a second one that would be in its way once it is turned on again.
  ctx.inject(['worktrees'], async (scope) => { await scope.use(tools) })
}
