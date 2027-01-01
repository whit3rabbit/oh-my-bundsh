/**
 * The provider that routes belong to. It answers no request itself: it chooses one of the route's models and passes the
 * request on through the engine, so keys, retries and wire formats stay with the real provider.
 */
import type { Context } from '@deepseek-ai/cordis'
import {
  LlmAdapter, LlmError,
  type GenerateOptions, type LlmFailure, type LlmModelInfo, type LlmProviderInfo, type LlmResolvedModelInfo,
  type RequestMessage, type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { classify } from './classify.ts'
import { nextLevel, order, targetsFor } from './choose.ts'
import { canFallBack, Health, reasonOf } from './health.ts'
import { LEVELS, ROUTER_PROVIDER, keyOf, type Level, type Route, type RouteStatus, type Target } from './shared.ts'

/** Sessions to remember. One that was forgotten finds its model again in its own history. */
const SESSIONS = 500

/** What the router adds to an answer in the session's history, around what the real provider stored there. */
interface Envelope {
  readonly kind: typeof ROUTER_PROVIDER
  readonly version: 1
  readonly provider: string
  readonly model: string
  readonly level: Level
  readonly turn: string
  readonly inner?: unknown
}

interface Held {
  readonly route: string
  /** The user message that is being worked on. */
  readonly turn: string
  readonly level: Level
  readonly easier: number
  readonly reasons: readonly string[]
  /** The model that answers this message, once one did. */
  readonly target?: string
}

interface Session {
  held?: Held
  status?: RouteStatus
  /** The model that answered last, and the tokens it said it had cached. */
  last?: { readonly key: string; readonly name: string; readonly cached: number }
  switches: number
}

function envelopeOf(message: RequestMessage): { envelope: Envelope; blocks?: readonly unknown[] } | undefined {
  if (message.role !== 'assistant' || message.source.provider !== ROUTER_PROVIDER) return undefined
  const state = message.source.replayState as { response?: Partial<Envelope> | null; blocks?: readonly unknown[] } | undefined
  const response = state?.response
  if (response?.kind !== ROUTER_PROVIDER || response.version !== 1) return undefined
  if (typeof response.provider !== 'string' || typeof response.model !== 'string' || typeof response.turn !== 'string') return undefined
  if (!LEVELS.includes(response.level as Level)) return undefined
  return { envelope: response as Envelope, ...(state?.blocks === undefined ? {} : { blocks: state.blocks }) }
}

/**
 * Give each past answer its real author again. The engine removes a provider's private data, such as the signatures of
 * thinking, from messages of any other provider, and in the history all of these belong to the route.
 */
export function restoreAuthors(messages: readonly RequestMessage[]): RequestMessage[] {
  return messages.map((message) => {
    const found = envelopeOf(message)
    if (found === undefined || message.role !== 'assistant') return message
    const { provider, model, inner } = found.envelope
    return {
      ...message,
      source: {
        kind: 'model', provider, model,
        ...(inner === undefined ? {} : { replayState: { response: inner, ...(found.blocks === undefined ? {} : { blocks: found.blocks }) } }),
      },
    } as RequestMessage
  })
}

/**
 * The message that the agent works on: the last one the user wrote. The engine adds messages of its own to a turn. A
 * child agent has no user, and works on what its parent wrote.
 */
export function currentTurn(messages: readonly RequestMessage[]): { id: string; text: string } | undefined {
  const from = (kind: string): RequestMessage | undefined => messages.findLast(message => message.role === 'user' && message.source?.kind === kind)
  const message = from('user') ?? from('agent-message')
  if (message?.id === undefined) return undefined
  const text = message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
  return { id: message.id, text }
}

const toolsLengthCache = new WeakMap<readonly object[], number>()
function toolsLength(tools: readonly object[] | undefined): number {
  if (tools === undefined) return 0
  let length = toolsLengthCache.get(tools)
  if (length === undefined) {
    length = JSON.stringify(tools).length
    toolsLengthCache.set(tools, length)
  }
  return length
}

/** About four characters for each token, as the engine estimates it. An image counts as 1,500. */
function estimateTokens({ system, messages, tools }: GenerateOptions): number {
  let characters = (system?.length ?? 0) + toolsLength(tools)
  for (const { content } of messages) {
    for (const block of content) {
      if (block.type === 'text' || block.type === 'reasoning') characters += block.text.length
      else if (block.type === 'tool-call') characters += block.arguments.length + block.name.length
      else if (block.type === 'image') characters += 6_000
    }
  }
  return Math.ceil(characters / 4)
}

export class RouterAdapter extends LlmAdapter {
  private readonly sessions = new Map<string, Session>()
  private readonly ctx: Context
  private readonly routes: () => readonly Route[]
  private readonly health: Health

  constructor(ctx: Context, routes: () => readonly Route[], health = new Health()) {
    super()
    this.ctx = ctx
    this.routes = routes
    this.health = health
  }

  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: 'Smart routes' }
  }

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.routes().map(({ id, name }) => ({ provider, id, name, description: 'Chooses a model for each message' })))
  }

  override async resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    const route = this.route(model)
    const infos = [...(await this.infosOf(targetsFor(route, 'simple'), signal)).values()].filter(info => info !== undefined)
    // The engine compacts by this window. A model that is too small by then is passed over, so the largest one counts.
    const largest = infos.reduce<LlmResolvedModelInfo | undefined>((best, info) =>
      (info.context?.contextWindow ?? 0) > (best?.context?.contextWindow ?? 0) ? info : best, undefined)
    const known = infos.every(info => info.inputModalities !== undefined)
    return {
      provider, id: model, name: route.name,
      ...(largest?.context === undefined ? {} : { context: largest.context }),
      ...(largest?.defaultMaxTokens === undefined ? {} : { defaultMaxTokens: largest.defaultMaxTokens }),
      ...(infos.length > 0 && known ? { inputModalities: [...new Set(infos.flatMap(info => info.inputModalities ?? []))] } : {}),
    }
  }

  statusOf(session: string): RouteStatus | undefined {
    return this.sessions.get(session)?.status
  }

  /** How many tokens each model of the routes can hold, by `keyOf()`. The model menu's catalog does not say. */
  async windows(): Promise<Record<string, number>> {
    const infos = await this.infosOf(this.routes().flatMap(route => targetsFor(route, 'simple')))
    return Object.fromEntries([...infos].flatMap(([key, info]) => info?.context?.contextWindow === undefined ? [] : [[key, info.context.contextWindow]]))
  }

  forget(session: string): void {
    this.sessions.delete(session)
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const route = this.route(options.model)
    const session = this.sessionOf(options)
    const held = this.hold(route, session, options)
    const targets = targetsFor(route, held.level)
    const infos = await this.infosOf(targets, options.signal)
    const windowOf = (target: Target): number | undefined => infos.get(keyOf(target))?.context?.contextWindow
    const nameOf = (target: Target): string => infos.get(keyOf(target))?.name ?? target.model
    const waiting = order(targets, {
      held: held.target,
      tokens: estimateTokens(options),
      images: options.messages.some(message => message.content.some(block => block.type === 'image')),
      window: windowOf,
      seesImages: target => infos.get(keyOf(target))?.inputModalities?.includes('image'),
      cooling: target => this.health.cooling(target),
    })
    const messages = restoreAuthors(options.messages)
    const failed: { name: string; why: string }[] = []
    let first: LlmFailure | undefined

    for (let target = waiting.shift(); target !== undefined; target = waiting.shift()) {
      const chosen = target
      // Nothing reaches the engine before the model really answers. Until then another model can take over unnoticed.
      let early: StreamChunk[] | undefined = []
      let failure: LlmFailure | undefined
      let cached = 0
      // Only a success of a call that began after the failure says that the model works again. Titles run at the same time.
      const resting = this.health.cooling(chosen)
      const answers = (): void => { this.answered(session, held, chosen, nameOf(chosen), failed, options.purpose !== undefined) }
      for await (const chunk of this.ctx.llm.stream(this.requestFor(chosen, infos.get(keyOf(chosen)), options, messages))) {
        if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
          failure = chunk.reason.failure
          this.health.failed(chosen, failure)
          if (early !== undefined) break
          // The user has seen part of the answer. The engine repeats the whole step, which then finds this model cooling down.
          yield chunk
          return
        }
        if (chunk.type === 'usage') cached = (chunk.usage.cacheReadTokens ?? 0) + (chunk.usage.cacheWriteTokens ?? 0)
        const last = chunk.type === 'finish'
        if (early !== undefined && !last && (chunk.type === 'usage' || chunk.type === 'block-start')) {
          early.push(chunk)
          continue
        }
        if (early !== undefined) {
          if (!last || chunk.reason.kind !== 'aborted') answers()
          yield* early
          early = undefined
        }
        if (!last) {
          yield chunk
          continue
        }
        if (chunk.reason.kind !== 'aborted') {
          if (resting) this.health.worked(chosen)
          if (session !== undefined && options.purpose === undefined) session.last = { key: keyOf(chosen), name: nameOf(chosen), cached }
        }
        yield this.signed(chunk, chosen, held)
        return
      }
      // The engine ends every stream with a finish chunk. One without it is a lost connection.
      failure ??= { code: 'STREAM_CLOSED', message: `${nameOf(chosen)} ended without an answer` }
      failed.push({ name: nameOf(chosen), why: reasonOf(failure) })
      if (failure.code === 'CONTEXT_WINDOW_EXCEEDED') {
        const limit = windowOf(chosen) ?? 0
        const larger = waiting.filter(other => (windowOf(other) ?? 0) > limit)
        // Without a larger one the engine has to hear of it, because then it compacts the conversation.
        if (larger.length === 0) return yield { type: 'finish', reason: { kind: 'error', failure } }
        waiting.splice(0, waiting.length, ...larger)
      } else if (!canFallBack(failure)) {
        return yield { type: 'finish', reason: { kind: 'error', failure } }
      }
      first ??= failure
    }
    // The first model is the one the user wanted, so its error decides whether the engine tries again.
    const others = failed.slice(1).map(({ name, why }) => `${name}: ${why}`)
    const failure = first ?? { code: 'NO_ADAPTER', message: `The route "${route.name}" has no models` }
    yield { type: 'finish', reason: { kind: 'error', failure: others.length === 0 ? failure : { ...failure, message: `${failure.message} (the other models of this route failed too: ${others.join('; ')})` } } }
  }

  private route(id: string): Route {
    const route = this.routes().find(candidate => candidate.id === id)
    if (route === undefined) throw new LlmError(`The route "${id}" no longer exists. Choose another model, or add it again under Settings > Smart routes.`, 'UNKNOWN_MODEL')
    return route
  }

  /** What the engine knows about each model. One that is gone has no entry, and is tried last or fails with its reason. */
  private async infosOf(targets: readonly Target[], signal?: AbortSignal): Promise<Map<string, LlmResolvedModelInfo | undefined>> {
    return new Map(await Promise.all(targets.map(async target =>
      [keyOf(target), await this.ctx.llm.resolveModelInfo(target.provider, target.model, signal).catch(() => undefined)] as const)))
  }

  private sessionOf({ sessionId }: GenerateOptions): Session | undefined {
    if (sessionId === undefined) return undefined
    const session = this.sessions.get(sessionId) ?? { switches: 0 }
    // Moved to the end, so that the first one is the one unused for longest.
    this.sessions.delete(sessionId)
    this.sessions.set(sessionId, session)
    if (this.sessions.size > SESSIONS) this.sessions.delete(this.sessions.keys().next().value as string)
    return session
  }

  /** The level for this request, and the model if one already works on the same message. */
  private hold(route: Route, session: Session | undefined, options: GenerateOptions): Held {
    const before = (session?.held?.route === route.id ? session.held : undefined) ?? this.recall(route, options.messages)
    // A title or a summary is not the user's work. It uses what is there and changes nothing.
    if (options.purpose !== undefined) return before ?? { route: route.id, turn: '', level: 'normal', easier: 0, reasons: [] }
    const turn = currentTurn(options.messages)
    if (before !== undefined && (turn === undefined || turn.id === before.turn)) {
      if (session !== undefined) session.held = before
      return before
    }
    const verdict = classify(turn?.text ?? '')
    const next = nextLevel(before, verdict.level)
    const reasons = verdict.level === next.level ? verdict.reasons : before === undefined ? [] : ['same level as before']
    const held: Held = { route: route.id, turn: turn?.id ?? '', ...next, reasons }
    if (session !== undefined) session.held = held
    return held
  }

  /** After a restart, the last answer in the history says which model worked on what. */
  private recall(route: Route, messages: readonly RequestMessage[]): Held | undefined {
    const message = messages.findLast(candidate => envelopeOf(candidate) !== undefined)
    if (message?.role !== 'assistant' || message.source.model !== route.id) return undefined
    const { level, turn, provider, model } = (envelopeOf(message) as { envelope: Envelope }).envelope
    return { route: route.id, turn, level, easier: 0, reasons: [], target: keyOf({ provider, model }) }
  }

  private requestFor(target: Target, info: LlmResolvedModelInfo | undefined, options: GenerateOptions, messages: RequestMessage[]): GenerateOptions {
    const { reasoningEffort: _effort, maxTokens, ...rest } = options
    // An effort the model no longer offers would make the engine refuse the request.
    const effort = info?.reasoning?.efforts.find(({ id }) => id === target.reasoningEffort)?.id
    const cap = maxTokens === undefined ? undefined : Math.min(maxTokens, info?.defaultMaxTokens ?? maxTokens)
    return {
      ...rest, messages, provider: target.provider, model: target.model,
      ...(effort === undefined ? {} : { reasoningEffort: effort }),
      ...(cap === undefined ? {} : { maxTokens: cap }),
    }
  }

  private answered(session: Session | undefined, held: Held, target: Target, name: string, failed: readonly { name: string; why: string }[], aside: boolean): void {
    if (session === undefined || aside) return
    const key = keyOf(target)
    session.held = { ...held, target: key }
    const { last } = session
    const lost = last !== undefined && last.key !== key && last.cached > 0
    if (lost) session.switches += 1
    const earlier = session.status?.route === held.route ? session.status : undefined
    session.status = {
      route: held.route, provider: target.provider, model: target.model, name, level: held.level, reasons: held.reasons,
      // Later steps of the turn go straight to the model that took over, and the label should still say why.
      failed: failed.length > 0 ? [...failed] : held.target === key ? earlier?.failed ?? [] : [],
      ...(lost ? { cacheLost: { id: session.switches, from: last.name, tokens: last.cached } } : earlier?.cacheLost === undefined ? {} : { cacheLost: earlier.cacheLost }),
    }
  }

  private signed(chunk: Extract<StreamChunk, { type: 'finish' }>, target: Target, held: Held): StreamChunk {
    if (chunk.reason.kind === 'aborted') return chunk
    const { replayState } = chunk
    const response: Envelope = {
      kind: ROUTER_PROVIDER, version: 1, provider: target.provider, model: target.model, level: held.level, turn: held.turn,
      ...(replayState === undefined ? {} : { inner: replayState.response }),
    }
    return { ...chunk, replayState: { response, ...(replayState?.blocks === undefined ? {} : { blocks: replayState.blocks }) } }
  }
}
