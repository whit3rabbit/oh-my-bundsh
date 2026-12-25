import type { Context } from '@deepseek-ai/cordis'
import * as policy from '@deepseek-ai/dsh-fs-observation-policy'

export const name = 'bundsh-read-guard'

export async function apply(ctx: Context): Promise<void> {
  await ctx.plugin(policy)
}
