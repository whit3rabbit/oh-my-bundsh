/**
 * Puts the plugin's own subscription flows on the harness authorization seam and
 * hands the routes a way to begin a sign-in. The engine's own provider sign-ins
 * are not touched: the page starts them through the same seam, under their
 * `llm-pi-ai` record addresses.
 *
 * Registration is local. A flow's network work waits for an attempt the page starts.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { AuthorizationFlow, AuthorizationInteraction, AuthorizationOutcome } from '@deepseek-ai/dsh-authorization'
import { parseCredentialKey, type CredentialKey } from '@deepseek-ai/dsh-credentials'
import { catalog } from '../catalog.ts'
import { AttemptBook, type AttemptRecord } from './attempt.ts'
import { boundFlows } from './flows/index.ts'
import { OAuthRuntime } from './runtime.ts'
import type { BoundFlow, FlowMethod } from './types.ts'

/** The part of the authorization seam used here. A profile without it still boots, and the page then says so. */
export interface AuthorizationSeam {
  registerFlow(flow: AuthorizationFlow): () => void
  begin(request: {
    key: CredentialKey
    method?: string
    interaction: AuthorizationInteraction
    signal?: AbortSignal
  }): Promise<AuthorizationOutcome>
}

type Begun = { attemptId: string } | { error: string }

export interface OAuthWiring {
  readonly book: AttemptBook
  readonly runtime: OAuthRuntime
  readonly flows: ReadonlyMap<string, BoundFlow>
  /** Where each sign-in is stored, by provider: ours and the engine's. */
  readonly keys: ReadonlyMap<string, CredentialKey>
  /** Begin the sign-in of a provider, with our own flow or the engine's. */
  begin(providerId: string, method?: string): Begun
}

const NO_SEAM = { error: 'This profile has no sign-in service.' } as const

/** The engine's sign-ins that a catalog row offers with a terms note, by provider. The page may touch no other. */
const engineKeys: ReadonlyMap<string, CredentialKey> = new Map(catalog.flatMap(entry =>
  entry.oauth?.engineKey === undefined ? [] : [[entry.provider, parseCredentialKey(entry.oauth.engineKey)]]))

/**
 * Wire the plugin to the seam. `flows` defaults to the real flow files; the
 * tests hand in their own, so no test ever talks to a provider.
 */
export function wireOauth(ctx: Context, flows: ReadonlyMap<string, BoundFlow> = boundFlows()): OAuthWiring {
  const book = new AttemptBook()
  const runtime = new OAuthRuntime(ctx, flows)
  /** The attempt of each record address, and when it is really over. */
  const running = new Map<string, { record: AttemptRecord; over: Promise<void> }>()
  let seam: AuthorizationSeam | undefined

  // The service can mount after this plugin, so it is not read only once.
  ctx.inject(['authorization', 'credentials'] as never, (inner) => {
    const service = (inner as unknown as { authorization: AuthorizationSeam }).authorization
    for (const flow of flows.values()) service.registerFlow(seamFlow(flow))
    inner.effect(() => {
      seam = service
      return () => {
        seam = undefined
        for (const entry of running.values()) entry.record.cancel()
        running.clear()
      }
    }, 'bundsh-providers: authorization seam')
  })

  const start = (key: CredentialKey, label: string, methods: readonly FlowMethod[], method: string): Begun => {
    const service = seam
    if (service === undefined) return NO_SEAM
    const address = key.toString()
    const record = book.begin({ key: address, label, methods })
    // A page that was reloaded leaves its attempt behind, and the seam runs only one for each address.
    const earlier = running.get(address)
    earlier?.record.cancel()
    const over = (async () => {
      await earlier?.over
      if (record.signal.aborted) {
        record.finish('cancelled')
        if (running.get(address)?.record === record) running.delete(address)
        return
      }
      try {
        const { status } = await service.begin({ key, method, interaction: book.interaction(record.id), signal: record.signal })
        const own = [...flows.values()].find(flow => flow.key.toString() === address)
        if (own !== undefined) runtime.forget(own.id)
        record.finish(status)
      } catch (error) {
        record.finish('failed', error instanceof Error ? error.message : String(error))
      }
      if (running.get(address)?.record === record) running.delete(address)
    })()
    running.set(address, { record, over })
    return { attemptId: record.id }
  }

  return {
    book,
    runtime,
    flows,
    keys: new Map([...engineKeys, ...[...flows.values()].map(flow => [flow.id, flow.key] as const)]),
    begin(providerId, method) {
      const flow = flows.get(providerId)
      if (flow !== undefined) return start(flow.key, flow.label, flow.methods, method ?? flow.methods[0].id)
      const key = engineKeys.get(providerId)
      if (key === undefined) return { error: `There is no subscription sign-in for "${providerId}".` }
      return start(key, providerId, [{ id: 'oauth', label: 'Sign in' }], method ?? 'oauth')
    },
  }
}

/** One of our flows as the seam runs it. */
function seamFlow(flow: BoundFlow): AuthorizationFlow {
  return {
    key: flow.key,
    label: flow.label,
    methods: flow.methods,
    async run(session) {
      await flow.run(
        {
          notify: (message, link) => session.notify({
            message,
            ...(link === undefined ? {} : { url: link.url, ...(link.code === undefined ? {} : { code: link.code }) }),
          }),
          prompt: (message, kind, placeholder) => session.prompt({
            kind,
            message,
            ...(placeholder === undefined ? {} : { placeholder }),
          }),
          commit: grant => session.commit({ kind: 'grant', payload: grant }),
          signal: session.signal,
        },
        session.method,
      )
    },
  }
}
