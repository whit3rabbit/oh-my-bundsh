import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session-search'
import * as tools from '@deepseek-ai/dsh-tool-session-query'
import { patientSearch } from './search.ts'

export const name = 'bundsh-session-search'
export const inject = ['sessionSearch']

export async function apply(ctx: Context): Promise<void> {
  // Only for these tools. The sidebar's search shows results as they come in, so it needs no waiting.
  const own = ctx.isolate('sessionSearch')
  own.provide('sessionSearch', patientSearch(ctx.sessionSearch, 60_000))
  // Longer than the wait, or the tool would fail instead of answering with what was found.
  await own.plugin(tools, { searchTimeoutMs: 120_000 })
}
