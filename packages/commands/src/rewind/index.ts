/**
 * `/undo` and `/redo`, and the same below an answer. Only the user can start it: the model gets no tool, and
 * the routes answer only the signed-in owner. It writes files only after they were listed and the user agreed.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandDefinitionId, CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import type {} from '@deepseek-ai/dsh-user-questions'
import { sayFor, type Say } from './language.ts'
import { Rewind, RewindError, type WorkspaceChanges } from './rewind.ts'
import { describe, REWIND_ROUTE, type FilesView } from './shared.ts'

export const rewindServices = ['agents', 'commands', 'fs', 'sessions', 'userQuestions', 'workspaceChanges']

/** Files named in a question. The rest are counted. */
const SHOWN = 20

interface ApiRouteHost {
  fetch: {
    register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void
  }
}

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const ACTIONS = { restore: 'undoRestore', create: 'undoCreate', delete: 'undoDelete', rename: 'undoRename' } as const
const AGAIN = { restore: 'redoRestore', create: 'redoCreate', delete: 'redoDelete', rename: 'redoRename' } as const

export function registerRewind(ctx: Context): void {
  const changes = (ctx as Context & { workspaceChanges: WorkspaceChanges }).workspaceChanges
  // Older engines keep the content but do not give it out.
  if (typeof changes.contents !== 'function') {
    ctx.logger.warn('rewind: this engine cannot give out the content of changed files, so /undo is not available')
    return
  }
  const rewind = new Rewind(ctx, changes)
  const lifetime = new AbortController()
  ctx.effect(() => () => { lifetime.abort() }, 'bundsh-rewind: work in progress')

  const command = (direction: 'undo' | 'redo') => async ({ agent, signal }: CommandInvocation): Promise<CommandResult> => {
    const { session } = agent
    const refused = rewind.refusal(agent, session)
    if (refused !== undefined) return { kind: 'error', text: refused }
    const seq = await rewind.next(session, direction, signal)
    const view = seq === undefined ? undefined : await rewind.view(agent, session, seq, signal, direction)
    if (seq === undefined || view === undefined) {
      return { kind: 'error', text: direction === 'undo' ? 'There is nothing to undo. Changes to files are kept until bundsh stops.' : 'There is nothing to redo.' }
    }
    const ready = view.files.filter(({ blocked }) => blocked === undefined)
    if (ready.length === 0) return { kind: 'error', text: describe(direction, { done: [], failed: failedOf(view), lostExecutable: [] }) }
    const say = sayFor(ctx)
    const yes = say(`${direction}${ready.length === 1 ? 'One' : 'Many'}`, { count: ready.length })
    let answer: string | undefined
    try {
      const { answers } = await ctx.userQuestions.ask({
        agent, signal,
        questions: [{ id: 'rewind', header: say(`${direction}Header`), question: question(view, direction, say), options: [{ label: yes }, { label: say('cancel') }] }],
      })
      answer = answers[0]?.selected[0]
    } catch (error) {
      signal.throwIfAborted()
      ctx.logger.debug(`rewind: not answered: ${String(error)}`)
    }
    if (answer !== yes) return { kind: 'success', text: 'No file was changed.' }
    try {
      const outcome = await rewind.run(agent, session, seq, direction, ready.map(({ index }) => index), signal)
      outcome.failed.push(...failedOf(view))
      return { kind: outcome.done.length > 0 ? 'success' : 'error', text: describe(direction, outcome) }
    } catch (error) {
      if (error instanceof RewindError) return { kind: 'error', text: error.message }
      throw error
    }
  }
  ctx.commands.register({
    definitionId: brandString<CommandDefinitionId>('@bundsh/commands/undo'),
    name: 'undo',
    description: 'Put the files back as they were before the last turn',
    handler: command('undo'),
  })
  ctx.commands.register({
    definitionId: brandString<CommandDefinitionId>('@bundsh/commands/redo'),
    name: 'redo',
    description: 'Bring back the changes to files that /undo took away',
    handler: command('redo'),
  })

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const find = (id: unknown, seq: unknown): { session: Session; seq: number } | Response => {
      const session = typeof id === 'string' ? ctx.sessions.get(id as SessionId) : undefined
      if (session === undefined) return reply(404, { error: 'This session is not open.' })
      if (!Number.isSafeInteger(seq) || (seq as number) < 0) return reply(400, { error: 'seq must be a whole number.' })
      if (!rewind.knows(session, seq as number)) return reply(404, { error: 'The files of this turn are not kept any more.' })
      return { session, seq: seq as number }
    }
    const route = (path: string, method: 'GET' | 'POST', run: (request: Request, signal: AbortSignal) => Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({
        path: `${REWIND_ROUTE}/${path}`, methods: [method], requestBody: 'buffered',
        fetch: async (request) => {
          try {
            return await run(request, lifetime.signal)
          } catch (cause) {
            return reply(cause instanceof RewindError ? 409 : 500, { error: cause instanceof Error ? cause.message : String(cause) })
          }
        },
      }), `bundsh-rewind: ${path} route`)
    }
    const asked = (request: Request): ReturnType<typeof find> => {
      const params = new URL(request.url).searchParams
      const seq = params.get('seq') ?? ''
      return find(params.get('session'), /^\d+$/u.test(seq) ? Number(seq) : undefined)
    }
    route('turn', 'GET', async (request) => {
      const found = asked(request)
      return found instanceof Response ? found : reply(200, { undone: rewind.isUndone(found.session, found.seq) })
    })
    route('files', 'GET', async (request, signal) => {
      const found = asked(request)
      if (found instanceof Response) return found
      return reply(200, await rewind.view(ctx.agents.get(found.session.id), found.session, found.seq, signal) ?? {})
    })
    for (const direction of ['undo', 'redo'] as const) {
      route(direction, 'POST', async (request, signal) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        const body = await request.json().catch(() => undefined) as { session?: unknown; seq?: unknown; files?: unknown } | null | undefined
        const found = find(body?.session, body?.seq)
        if (found instanceof Response) return found
        if (!Array.isArray(body?.files) || !body.files.every(Number.isSafeInteger)) return reply(400, { error: 'files must name the files to change.' })
        return reply(200, await rewind.run(ctx.agents.get(found.session.id), found.session, found.seq, direction, body.files as number[], signal))
      })
    }
  })
}

const failedOf = ({ files: all }: FilesView): { path: string; reason: string }[] =>
  all.flatMap(({ path, blocked }) => blocked === undefined ? [] : [{ path, reason: blocked }])

function question(view: FilesView, direction: 'undo' | 'redo', say: Say): string {
  const words = direction === 'undo' ? ACTIONS : AGAIN
  const ready = view.files.filter(({ blocked }) => blocked === undefined)
  const list = (lines: string[]): string => [...lines.slice(0, SHOWN), ...lines.length > SHOWN ? [`- ${say('more', { count: lines.length - SHOWN })}`] : []].join('\n')
  const parts = [`${say(`${direction}Question`)}\n${list(ready.map(({ path, action }) => `- ${path}: ${say(words[action])}`))}`]
  const left = failedOf(view)
  if (left.length > 0) parts.push(`${say('left')}\n${list(left.map(({ path, reason }) => `- ${path}: ${reason}`))}`)
  if (view.omitted > 0) parts.push(say(view.omitted === 1 ? 'omittedOne' : 'omittedMany', { count: view.omitted }))
  return parts.join('\n\n')
}
