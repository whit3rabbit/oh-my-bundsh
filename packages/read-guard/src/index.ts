import type { Context } from '@deepseek-ai/cordis'
import * as policy from '@deepseek-ai/dsh-fs-observation-policy'

export const name = 'bundsh-read-guard'

export async function apply(ctx: Context): Promise<void> {
  // `use()` was called `plugin()` before engine 0.4.1. The old name still works, but is deprecated.
  await ctx.use(policy)
}
