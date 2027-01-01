/** What the page reads and changes. `connection.fetch` lets only the signed-in owner in, so every change here is the user's. */
import type { Context } from '@deepseek-ai/cordis'
import type { Engine } from './engine.ts'
import type { Runs } from './runs.ts'
import { CARD_ROUTE, CHANGE_ROUTE, CLIENT_MARKER_HEADER, STATUSES, STREAM_ROUTE, type Actor, type CardDetail, type Snapshot, type Status } from './shared.ts'
import { BoardError, type BoardStore } from './store.ts'

export interface RouteHost {
  fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void }
}
interface Parts { engine: Engine; store: BoardStore; runs: Runs; pages: Set<() => void>; boardsChanged: () => void; mcp: () => string | undefined }

const SEND_MS = 100
const PING_MS = 20_000
/** How often an open page looks for changes of another bundsh process. */
const LOOK_MS = 2_000
const USER: Actor = { kind: 'user' }
const CODES = { 'not-found': 404, conflict: 409, forbidden: 403, invalid: 400 } as const

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const reply = (status: number, body: unknown): Response => Response.json(body, { status, headers })

function failure(error: unknown): Response {
  if (error instanceof BoardError) return reply(CODES[error.code], { error: error.message })
  return reply(500, { error: error instanceof Error ? error.message : String(error) })
}

const withAddress = (mcp: string | undefined): { mcp?: string } => mcp === undefined ? {} : { mcp }

export function registerRoutes(ctx: Context & { connection: RouteHost }, { engine, store, runs, pages, boardsChanged, mcp }: Parts): void {
  const { workspaceRegistry: workspaces } = engine
  const closers = new Set<() => void>()
  let sharedLook: ReturnType<typeof setInterval> | undefined
  let sharedVersion = store.version()
  const wsKey = (): string => workspaces.list().map(w => `${w.id}:${w.title}`).join('\n')
  let sharedWs = wsKey()
  const ensureSharedLook = (): void => {
    if (sharedLook !== undefined) return
    sharedVersion = store.version()
    sharedWs = wsKey()
    sharedLook = setInterval(() => {
      try {
        const now = store.version()
        const nextWs = wsKey()
        if (now !== sharedVersion || nextWs !== sharedWs) {
          sharedVersion = now
          sharedWs = nextWs
          for (const notify of pages) notify()
        }
      } catch {
        // Leave streams to retry on next tick.
      }
    }, LOOK_MS)
  }
  const stopSharedLookIfIdle = (): void => {
    if (pages.size > 0 || sharedLook === undefined) return
    clearInterval(sharedLook)
    sharedLook = undefined
  }
  ctx.effect(() => () => {
    if (sharedLook !== undefined) {
      clearInterval(sharedLook)
      sharedLook = undefined
    }
    for (const close of [...closers]) close()
  }, 'bundsh-kanban: pages')

  const snapshot = (workspace: string | null): Snapshot => {
    const cards = workspace && workspaces.get(workspace) ? store.list(workspace, { archived: true }) : []
    const sessions = new Set(cards.flatMap(card => card.session ? [card.session] : []))
    const boards = store.boardWorkspaceIds()
    const tokens = store.tokenWorkspaceIds()
    return {
      ...withAddress(mcp()),
      workspaces: workspaces.list().map(({ id, title }) => ({ id, title, board: boards.has(id), mcp: tokens.has(id) })),
      cards,
      waiting: runs.waiting(sessions),
    }
  }

  function stream(request: Request): Response {
    const workspace = new URL(request.url).searchParams.get('workspace')
    const text = new TextEncoder()
    let close = (): void => {}
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        let timer: ReturnType<typeof setTimeout> | undefined
        const write = (chunk: string): void => {
          try {
            controller.enqueue(text.encode(chunk))
          } catch {
            close()
          }
        }
        const send = (): void => { write(`data: ${JSON.stringify(snapshot(workspace))}\n\n`) }
        const soon = (): void => {
          timer ??= setTimeout(() => {
            timer = undefined
            send()
          }, SEND_MS)
        }
        send()
        pages.add(soon)
        ensureSharedLook()
        const ping = setInterval(() => { write(':\n\n') }, PING_MS)
        closers.add(close = () => {
          if (!closers.delete(close)) return
          pages.delete(soon)
          stopSharedLookIfIdle()
          clearTimeout(timer)
          clearInterval(ping)
          try { controller.close() } catch { /* The page closed it. */ }
        })
        request.signal.addEventListener('abort', close, { once: true })
        if (request.signal.aborted) close()
      },
      cancel() { close() },
    }), { headers: { ...headers, 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' } })
  }

  function detail(request: Request): Response {
    const raw = new URL(request.url).searchParams.get('id')
    const id = raw && raw.trim() ? Number(raw) : NaN
    if (!Number.isSafeInteger(id) || id <= 0) throw new BoardError('invalid', 'Expected id to be a positive whole number.')
    const card = store.get(id)
    return reply(200, { card, comments: store.comments(id), runs: store.runs(id), history: store.history(id), mode: engine.sandboxPolicy.defaultMode } satisfies CardDetail)
  }

  async function change(request: Request): Promise<Response> {
    if (request.headers.get(CLIENT_MARKER_HEADER) !== '1') return reply(403, { error: 'Missing required client marker header.' })
    const origin = request.headers.get('origin')
    if (origin) {
      if (!URL.canParse(origin)) return reply(403, { error: 'Cross-origin request rejected.' })
      const originUrl = new URL(origin)
      const rawHost = request.headers.get('host') ?? new URL(request.url).host
      const hostUrl = URL.canParse(`${originUrl.protocol}//${rawHost}`) ? new URL(`${originUrl.protocol}//${rawHost}`) : undefined
      if (!hostUrl || originUrl.host !== hostUrl.host) return reply(403, { error: 'Cross-origin request rejected.' })
    }
    // Another site can only send this type after a preflight, which the engine does not answer.
    if ((request.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
    const body = (await request.json().catch(() => undefined) ?? {}) as Record<string, unknown>
    const text = (name: string): string => {
      if (typeof body[name] !== 'string') throw new BoardError('invalid', `Expected ${name} to be text.`)
      return body[name]
    }
    const number = (name: string): number => {
      if (!Number.isSafeInteger(body[name])) throw new BoardError('invalid', `Expected ${name} to be a whole number.`)
      return body[name] as number
    }
    const bool = (name: string): boolean => {
      if (typeof body[name] !== 'boolean') throw new BoardError('invalid', `Expected ${name} to be true or false.`)
      return body[name]
    }
    const optional = <T>(name: string, read: (name: string) => T): T | undefined => body[name] === undefined ? undefined : read(name)
    const workspace = (): string => {
      const id = text('workspace')
      if (!workspaces.get(id)) throw new BoardError('not-found', 'There is no such workspace.')
      return id
    }
    switch (body.action) {
      case 'create-board':
        store.createBoard(workspace())
        boardsChanged()
        return reply(200, {})
      case 'delete-board':
        store.deleteBoard(text('workspace'))
        boardsChanged()
        return reply(200, {})
      case 'mcp-on': {
        const id = workspace()
        if (mcp() === undefined) throw new BoardError('forbidden', 'Agents outside bundsh can reach a board only if bundsh listens on this computer alone.')
        return reply(200, { token: store.createToken(id) })
      }
      case 'mcp-off':
        store.revokeToken(text('workspace'))
        return reply(200, {})
      case 'create': return reply(200, store.create(USER, workspace(), text('title'), optional('body', text)))
      case 'edit': {
        const [title, words] = [optional('title', text), optional('body', text)]
        return reply(200, store.edit(USER, number('id'), number('revision'), { ...title !== undefined && { title }, ...words !== undefined && { body: words } }))
      }
      case 'move': {
        const status = text('status') as Status
        if (!STATUSES.includes(status)) throw new BoardError('invalid', 'There is no such column.')
        return reply(200, store.move(number('id'), number('revision'), status, optional('before', number)))
      }
      case 'archive': return reply(200, store.archive(number('id'), number('revision'), bool('archived')))
      case 'delete':
        store.delete(number('id'), number('revision'))
        return reply(200, {})
      case 'comment': return reply(200, store.comment(USER, number('id'), text('text')))
      // Not tied to the request: a page that is closed right after the click must not stop the start half way.
      case 'start': return reply(200, await runs.start(number('id'), number('revision'), AbortSignal.timeout(60_000), optional('mode', text)))
      default: throw new BoardError('invalid', 'There is no such action.')
    }
  }

  const register = (path: string, method: string, run: (request: Request) => Response | Promise<Response>): void => {
    ctx.effect(() => ctx.connection.fetch.register({
      path, methods: [method], requestBody: 'buffered',
      fetch: async (request) => { try { return await run(request) } catch (error) { return failure(error) } },
    }), `bundsh-kanban: ${path}`)
  }
  register(STREAM_ROUTE, 'GET', stream)
  register(CARD_ROUTE, 'GET', detail)
  register(CHANGE_ROUTE, 'POST', change)
}
