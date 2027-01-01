/** What the page and the chat read and change. `connection.fetch` lets only the signed-in owner in, so every change here is the user's. */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Learner } from './learn.ts'
import { projectsOf, type Engine } from './project.ts'
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, GLOBAL, NOTES_ROUTE, SESSION_ROUTE, type NoteType, type Overview, type Project, type SessionNotes } from './shared.ts'
import { MemoryError, type Actor, type Draft, type MemoryStore } from './store.ts'

export interface RouteHost {
  fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void }
}

const USER: Actor = { kind: 'user' }
const CODES = { 'not-found': 404, conflict: 409, forbidden: 403, invalid: 400 } as const

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const reply = (status: number, body: unknown): Response => Response.json(body, { status, headers })

function failure(error: unknown): Response {
  if (error instanceof MemoryError) return reply(CODES[error.code], { error: error.message })
  return reply(500, { error: error instanceof Error ? error.message : String(error) })
}

export function registerRoutes(ctx: Context & { connection: RouteHost }, engine: Engine, store: MemoryStore, learner: Learner): void {
  /** Those with notes, and the workspaces that have none yet. */
  const projects = (): Project[] => {
    const saved = store.projects()
    const keys = new Set(saved.map(({ key }) => key))
    return [...saved, ...projectsOf(engine).filter(({ key }) => !keys.has(key)).map(({ key, path }) => ({ key, path, notes: 0, off: store.isOff(key) }))]
      .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  }

  function notes(request: Request): Response {
    const key = new URL(request.url).searchParams.get('key') ?? GLOBAL
    const { notes, broken } = store.list(key)
    const global = key === GLOBAL ? notes.length : store.list(GLOBAL).notes.length
    const settings = store.settings()
    return reply(200, {
      folder: store.root, background: settings.background, projects: projects(), global, notes,
      broken: [...settings.broken ? [{ file: join(store.root, 'settings.json'), problem: 'It cannot be read, so memory is off everywhere until you change a switch on this page.' }] : [], ...broken],
    } satisfies Overview)
  }

  function ofSession(request: Request): Response {
    const session = new URL(request.url).searchParams.get('session')
    if (!session) throw new MemoryError('invalid', 'Expected a session.')
    const due = learner.due(session)
    return reply(200, { notes: store.ofSession(session), ...due !== undefined && { due } } satisfies SessionNotes)
  }

  async function change(request: Request): Promise<Response> {
    if (request.headers.get(CLIENT_MARKER_HEADER) !== '1') return reply(403, { error: 'Missing required client marker header.' })
    const origin = request.headers.get('origin')
    if (origin) {
      const from = URL.canParse(origin) ? new URL(origin) : undefined
      const host = `${from?.protocol}//${request.headers.get('host') ?? new URL(request.url).host}`
      if (!from || !URL.canParse(host) || new URL(host).host !== from.host) return reply(403, { error: 'Cross-origin request rejected.' })
    }
    // Another site can only send this type after a preflight, which the engine does not answer.
    if ((request.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
    const body = (await request.json().catch(() => undefined) ?? {}) as Record<string, unknown>
    const text = (name: string): string => {
      if (typeof body[name] !== 'string') throw new MemoryError('invalid', `Expected ${name} to be text.`)
      return body[name]
    }
    const on = (): boolean => {
      if (typeof body.on !== 'boolean') throw new MemoryError('invalid', 'Expected on to be true or false.')
      return body.on
    }
    // The store checks the type.
    const draft = (): Draft => ({ description: text('description'), type: text('type') as NoteType, text: text('text') })
    /** Only a folder that the engine knows can become a project here, never a path that the request names. */
    const place = (key: string): { path?: string } => {
      const path = key === GLOBAL ? undefined : projectsOf(engine).find(project => project.key === key)?.path
      return path === undefined ? {} : { path }
    }
    switch (body.action) {
      case 'add': return reply(200, await store.save(USER, text('key'), draft(), { version: null, ...place(text('key')) }))
      case 'edit': return reply(200, await store.save(USER, text('key'), { ...draft(), name: text('name') }, { version: text('version') }))
      case 'delete':
        await store.remove(USER, text('key'), text('name'), text('version'))
        return reply(200, {})
      case 'clear':
        await store.clear(text('key'))
        return reply(200, {})
      case 'background':
        await store.setBackground(on())
        return reply(200, {})
      case 'project':
        await store.setProject(text('key'), on(), place(text('key')).path)
        return reply(200, {})
      default: throw new MemoryError('invalid', 'There is no such action.')
    }
  }

  const register = (path: string, method: string, run: (request: Request) => Response | Promise<Response>): void => {
    ctx.effect(() => ctx.connection.fetch.register({
      path, methods: [method], requestBody: 'buffered',
      fetch: async (request) => { try { return await run(request) } catch (error) { return failure(error) } },
    }), `bundsh-memory: ${path}`)
  }
  register(NOTES_ROUTE, 'GET', notes)
  register(SESSION_ROUTE, 'GET', ofSession)
  register(CHANGE_ROUTE, 'POST', change)
}
