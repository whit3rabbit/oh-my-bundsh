/**
 * @bundsh/context: what fills the context, in a popup beside the model picker. This half counts; `src/client` shows it.
 * It sends counts and names, and never the text of a message.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-llm'
import { deriveEventMessage, type SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-store'
import type {} from '@deepseek-ai/dsh-token-meter'
import { breakDown, type SourcedMessage, type Tool } from './breakdown.ts'
import { AUTO_COMPACT_ROUTE, USAGE_ROUTE, type CompactService, type Usage } from './shared.ts'

export { breakDown, formatPercent, formatTokens, ROWS, scaleRows } from './breakdown.ts'

export const name = 'bundsh-context'
export const inject = ['llm', 'sessions', 'tokenMeter']

interface ApiRouteHost {
  fetch: {
    register(route: {
      path: string
      methods: readonly string[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }): () => void
  }
}

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

async function usageOf(ctx: Context, compact: CompactService | undefined, sessionId: string): Promise<Usage | undefined> {
  const session = ctx.sessions.get(sessionId as SessionId)
  if (session === undefined) return undefined
  const header = session.requestHeader()
  const messages = ctx.tokenMeter.measure(session).nodes.map(({ seq, tokens }) => {
    // oxlint-disable-next-line typescript/no-deprecated -- The engine's meter reads its nodes the same way.
    const event = session.eventAt(seq)
    return { tokens, message: event === undefined ? null : deriveEventMessage(event) as SourcedMessage | null }
  })
  // A model that is gone from the catalog cannot say whether it defers tools. Then all of them count.
  const model = header === undefined ? undefined : await ctx.llm.resolveModelInfo(header.config.provider, header.config.model).catch(() => undefined)
  const autoCompact = await compact?.status(sessionId).catch(() => undefined)
  return {
    ...breakDown(messages, (header?.tools ?? []) as readonly Tool[], model?.toolUpdate !== undefined),
    ...(autoCompact === undefined ? {} : { autoCompact }),
  }
}

export function apply(ctx: Context): void {
  let compact: CompactService | undefined
  ctx.inject(['bundshCompact' as never], (inner) => {
    compact = inner.get('bundshCompact' as never) as CompactService | undefined
    inner.effect(() => () => { compact = undefined }, 'bundsh-context: compact service')
  })

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    scope.effect(() => connection.fetch.register({
      path: USAGE_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const usage = await usageOf(ctx, compact, new URL(request.url).searchParams.get('session') ?? '')
        return usage === undefined ? reply(404, { error: 'This session is not open.' }) : reply(200, usage)
      },
    }), 'bundsh-context: usage route')
    scope.effect(() => connection.fetch.register({
      path: AUTO_COMPACT_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        try {
          const { session, window } = await request.json() as { session?: unknown; window?: unknown }
          if (typeof session !== 'string' || (window !== null && typeof window !== 'number')) return reply(400, { error: 'No session or window given.' })
          if (compact === undefined) return reply(404, { error: 'The compact plugin is off.' })
          // It refuses a window that it did not offer.
          await compact.setWindow(session, window)
          return reply(200, {})
        } catch (cause) {
          return reply(400, { error: cause instanceof Error ? cause.message : String(cause) })
        }
      },
    }), 'bundsh-context: auto-compact route')
  })
}
