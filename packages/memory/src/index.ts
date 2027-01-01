/** @bundsh/memory: notes that the agent keeps between sessions, for one project or for all of them. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import { registerCommands } from './commands.ts'
import { NoteList } from './context.ts'
import { Learner, type Times } from './learn.ts'
import type { Engine } from './project.ts'
import { registerRoutes, type RouteHost } from './routes.ts'
import { MemoryStore } from './store.ts'
import { registerTool } from './tool.ts'

export const name = 'bundsh-memory'
export const inject = ['agents', 'commands', 'tools', 'userQuestions', 'workingDirectory', 'workspaceRegistry']

/** The times are for tests, which cannot wait for minutes. */
export function apply(ctx: Context, times: Times = {}): void {
  const engine = ctx as unknown as Engine
  const store = new MemoryStore(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'memory'))
  const list = new NoteList(engine, store)
  const turns = new WeakMap<Session, number>()
  ctx.on('session/event', (session, event) => { if (event.type === 'turn/start') turns.set(session, event.data.turn) }, { global: true })
  const offers = registerTool(ctx, engine, store, list, session => turns.get(session) ?? 0)
  list.register(ctx, offers)
  registerCommands(ctx, engine, store)
  const learner = new Learner(ctx, engine, store, list, offers, times)
  ctx.inject(['connection'] as never[], (scope) => { registerRoutes(scope as unknown as Context & { connection: RouteHost }, engine, store, learner) })
}
