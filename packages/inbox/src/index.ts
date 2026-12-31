/** @bundsh/inbox: what people ask of an account, from repositories that the user chose. It reads and writes through @bundsh/forge. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Bot, Cards, Engine, EventReader, Worktrees } from './engine.ts'
import { Inbox } from './inbox.ts'
import { RunLog } from './log.ts'
import { Outbox } from './outbox.ts'
import { Runs } from './runs.ts'
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, LIST_ROUTE, RUNS_ROUTE, SEND_ROUTE, type Change, type RunChange, type SendChange } from './shared.ts'
import { InboxError, Store } from './store.ts'

interface RouteHost {
  fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void }
}

export const name = 'bundsh-inbox'

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const reply = (status: number, body: unknown): Response => Response.json(body, { status, headers })

/** @returns undefined for anything that is not one of the changes. */
function changeOf(value: unknown): Change | undefined {
  const { action, address, account, key, id, done, board } = Object(value) as Record<string, unknown>
  if (action === 'add' && typeof address === 'string' && typeof account === 'string') return { action, address, account }
  if (action === 'remove' && typeof key === 'string') return { action, key }
  if (typeof key !== 'string' || typeof id !== 'string' || !/^[a-z]+:\d{1,20}$/u.test(id)) return undefined
  if (action === 'done' && typeof done === 'boolean') return { action, key, id, done }
  if (action === 'card' && typeof board === 'string') return { action, key, id, board }
  return undefined
}

function runChangeOf(value: unknown): RunChange | undefined {
  const { action, key, id, prepared, workspace, run, limits } = Object(value) as Record<string, unknown>
  if (action === 'view') return { action }
  if (action === 'prepare' && typeof key === 'string' && typeof id === 'string') return { action, key, id }
  if (action === 'start' && typeof prepared === 'string' && typeof workspace === 'string') return { action, prepared, workspace }
  if (action === 'stop' && typeof run === 'number' && Number.isSafeInteger(run)) return { action, run }
  const { runs, minutes, tokens } = Object(limits) as Record<string, unknown>
  if (action === 'limits' && typeof runs === 'number' && typeof minutes === 'number' && typeof tokens === 'number') return { action, limits: { runs, minutes, tokens } }
  return undefined
}

function sendChangeOf(value: unknown): SendChange | undefined {
  const { action, key, token, run, prepared, title, text } = Object(value) as Record<string, unknown>
  if (action === 'token' && typeof key === 'string' && typeof token === 'string') return { action, key, token }
  if (action === 'forget' && typeof key === 'string') return { action, key }
  if ((action === 'reply' || action === 'draft') && typeof run === 'number' && Number.isSafeInteger(run)) return { action, run }
  if (action === 'send' && typeof prepared === 'string' && typeof title === 'string' && typeof text === 'string') return { action, prepared, title, text }
  return undefined
}

/** Another site can send neither the header nor this type without a preflight, which the engine does not answer. */
const fromPage = (request: Request): boolean => request.headers.get(CLIENT_MARKER_HEADER) === '1'
  && (request.headers.get('content-type') ?? '').split(';', 1)[0]!.trim().toLowerCase() === 'application/json'

export function apply(ctx: Context): void {
  const stop = new AbortController()
  ctx.effect(() => () => { stop.abort() }, 'bundsh-inbox: checks')
  const directory = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'inbox')
  const store = new Store(directory)
  const service = <T>(key: string) => (): T | undefined => (ctx.get as (key: string) => unknown)(key) as T | undefined
  const inbox = new Inbox(store, service<EventReader>('bundshForgeEvents'), service<Cards>('bundshKanbanCards'), stop.signal, Date.now, service<Bot>('bundshForgeBot'))

  let runs: Runs | undefined
  let outbox: Outbox | undefined
  ctx.inject(['agents', 'sandboxPolicy', 'sessionController', 'tools', 'workspaceRegistry'] as never[], (scope) => {
    const log = new RunLog(directory)
    runs = new Runs(scope as unknown as Engine, inbox, store, log, service<Worktrees>('worktrees'))
    outbox = new Outbox(store, log, service<Bot>('bundshForgeBot'), runs.answers, stop.signal)
    runs.follow(scope)
    scope.effect(() => () => { runs = outbox = undefined }, 'bundsh-inbox: runs service')
  })

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection'] as never[], (scope) => {
    const { connection } = scope as Context & { connection: RouteHost }
    const register = (path: string, run: (request: Request) => Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({
        path, methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => {
          if (!fromPage(request)) return reply(403, { error: 'Only the page may ask for this.' })
          try {
            return await run(request)
          } catch (error) {
            return reply(error instanceof InboxError ? 400 : 500, {
              error: error instanceof Error ? error.message : String(error),
              ...error instanceof InboxError && error.retryable === false && { retryable: false },
            })
          }
        },
      }), `bundsh-inbox: ${path}`)
    }
    // Not a GET: it makes the hosts answer, which a link on another site must not do.
    register(LIST_ROUTE, async request => reply(200, await inbox.read((Object(await request.json().catch(() => undefined)) as { again?: unknown }).again === true)))
    register(CHANGE_ROUTE, async (request) => {
      const change = changeOf(await request.json().catch(() => undefined))
      if (change === undefined) return reply(400, { error: 'There is no such change.' })
      const card = inbox.change(change)
      return reply(200, card === undefined ? {} : { card })
    })
    register(RUNS_ROUTE, async (request) => {
      const change = runChangeOf(await request.json().catch(() => undefined))
      if (change === undefined) return reply(400, { error: 'There is no such change.' })
      if (runs === undefined) return reply(503, { error: 'The engine is still starting.' })
      return reply(200, runs.change(change))
    })
    register(SEND_ROUTE, async (request) => {
      const change = sendChangeOf(await request.json().catch(() => undefined))
      if (change === undefined) return reply(400, { error: 'There is no such change.' })
      if (outbox === undefined) return reply(503, { error: 'The engine is still starting.' })
      return reply(200, await outbox.change(change))
    })
  })
}
