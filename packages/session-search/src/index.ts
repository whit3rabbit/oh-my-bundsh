import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session-persistence'
import * as tools from '@deepseek-ai/dsh-tool-session-query'
import { limitedSearch } from './search.ts'

export const name = 'bundsh-session-search'
export const inject = ['sessionPersistence']

export async function apply(ctx: Context): Promise<void> {
  // The engine shows no plugin's log messages in the terminal, and a result that lacks a session looks complete.
  const warn = (message: string): void => { process.stderr.write(`${name}: ${message}\n`) }
  const { view, Search } = limitedSearch(ctx.sessionPersistence, warn)
  // Only for these tools. The engine's own query service, which other parts of it use, keeps searching turned off.
  const own = ctx.isolate('sessionPersistence').isolate('sessionQuery')
  own.provide('sessionPersistence', view)
  // In memory, so that no second copy of the user's sessions is written to disk.
  await own.plugin(Search, { path: ':memory:', openAt: 'first-search' })
  // The first search of a directory reads all of its sessions, at about 50 ms per megabyte.
  await own.plugin(tools, { searchTimeoutMs: 120_000 })
}
