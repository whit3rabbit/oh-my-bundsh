/** @bundsh/kanban: a board for each workspace. The user starts a card, and it follows the session that works on it. */
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands'
import { cardsOf } from './cards.ts'
import { workspaceOf, type Engine } from './engine.ts'
import { serveMcp, type WebServer } from './mcp.ts'
import { registerRoutes, type RouteHost } from './routes.ts'
import { Runs } from './runs.ts'
import { STATUSES } from './shared.ts'
import { BoardStore } from './store.ts'
import { registerTool } from './tool.ts'

export const name = 'bundsh-kanban'
export const inject = ['agents', 'commands', 'sandboxPolicy', 'sessionController', 'tools', 'workspaceRegistry']

const USAGE = 'Usage: /kanban [on | add <title>]'

export function apply(ctx: Context): void {
  const engine = ctx as unknown as Engine
  const store = new BoardStore(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'kanban'), { pid: process.pid, instance: randomUUID() })
  // Registered first, because the engine undoes these in reverse: the store closes after everything that uses it.
  ctx.effect(() => () => { store.close() }, 'bundsh-kanban: store')
  store.recover()

  const pages = new Set<() => void>()
  const changed = (): void => { for (const send of pages) send() }
  ctx.effect(() => store.onChange(changed), 'bundsh-kanban: changes')
  ctx.on('domain/changed' as never, (change: { domain?: string }) => { if (change?.domain === 'workspace') changed() }, { global: true })
  const runs = new Runs(engine, store, changed)
  runs.follow(ctx)
  const boardsChanged = registerTool(ctx, engine, store)
  ctx.provide('bundshKanbanCards' as never, cardsOf(engine, store) as never)

  ctx.commands.register({
    name: 'kanban',
    description: 'The board of this workspace',
    input: { hint: '[on | add <title>]' },
    async handler({ agent, rawInput }) {
      const input = rawInput.trim()
      const workspace = workspaceOf(engine, agent.session)
      if (!workspace) return { kind: 'error', text: 'This session belongs to no workspace, so it has no board.' }
      try {
        if (input === 'on') {
          store.createBoard(workspace.id)
          boardsChanged()
          return { kind: 'success', text: `${workspace.title} has a board. Open Kanban on the left to see it.` }
        }
        if (!store.hasBoard(workspace.id)) return { kind: 'success', text: `${workspace.title} has no board yet. Create one with /kanban on. Its sessions then get a tool for it.` }
        if (/^add\s/u.test(input)) {
          const card = store.create({ kind: 'user' }, workspace.id, input.slice(4))
          return { kind: 'success', text: `Added card ${card.id}: ${card.title}` }
        }
        if (input) return { kind: 'error', text: USAGE }
        const cards = store.list(workspace.id)
        return { kind: 'success', text: `${workspace.title}: ${STATUSES.map(status => `${cards.filter(card => card.status === status).length} ${status}`).join(', ')}.` }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })

  // A profile without a Web UI has neither.
  ctx.inject(['connection', 'webServer'] as never[], (scope) => {
    const mcp = serveMcp(scope as Context & { webServer: WebServer }, engine, store)
    registerRoutes(scope as Context & { connection: RouteHost }, { engine, store, runs, pages, boardsChanged, mcp })
  })
}
