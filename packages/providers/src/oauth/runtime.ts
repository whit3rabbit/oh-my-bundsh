/**
 * Puts the stored grant of a subscription on each request, and renews it when it is about to expire.
 *
 * The engine asks for headers synchronously, so nothing can be read or renewed at that moment. `prepare()` therefore
 * runs before the call, and `applyTo()` puts what it found on the request. There is no timer: a renewal only happens
 * because the user sent something.
 */

import type { Context } from '@deepseek-ai/cordis'
import { catalog } from '../catalog.ts'
import { grantKey, grantOf, readGrant, storeOf } from './grants.ts'
import type { BoundFlow, OAuthGrant } from './types.ts'

/** After a failed renewal, a token that still works is used this long before the next try. */
const RETRY_AFTER_MS = 60_000

/** Headers that can hold a credential. The engine's own never go beside a grant. */
const CREDENTIAL_HEADERS = ['authorization', 'x-api-key', 'x-goog-api-key'] as const

type Prepared = { readonly grant: OAuthGrant } | { readonly problem: string }

/** The only server that may see the grant of each subscription. The Base URL in the settings can be any other. */
const homes: ReadonlyMap<string, string> = new Map(catalog.flatMap(entry =>
  entry.oauth?.kind === 'plugin' && entry.baseURL !== undefined ? [[entry.provider, new URL(entry.baseURL).origin]] : []))

const originOf = (url: string | undefined): string | undefined =>
  url !== undefined && URL.canParse(url) ? new URL(url).origin : undefined

const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

export class OAuthRuntime {
  private readonly prepared = new Map<string, Prepared>()
  private readonly running = new Map<string, Promise<void>>()
  private readonly retryAt = new Map<string, number>()

  private readonly generations = new Map<string, number>()

  constructor(
    private readonly ctx: Context,
    private readonly flows: ReadonlyMap<string, BoundFlow>,
    private readonly homeOf: (providerId: string) => string | undefined = id => homes.get(id),
  ) {}

  /** Reads the grant, and renews it if needed. Never rejects: a problem is reported by `applyTo()`. */
  async prepare(providerId: string): Promise<void> {
    const flow = this.flows.get(providerId)
    if (flow === undefined) return
    // Several sessions can send at once. They share one renewal.
    let run = this.running.get(providerId)
    if (run === undefined) {
      const gen = this.generations.get(providerId) ?? 0
      run = this.look(flow, gen)
        .catch((error: unknown): Prepared => ({ problem: `The stored sign-in for ${flow.label} could not be read: ${messageOf(error)}` }))
        .then((found) => {
          if ((this.generations.get(providerId) ?? 0) === gen) this.prepared.set(providerId, found)
        })
        .finally(() => {
          if (this.running.get(providerId) === run) this.running.delete(providerId)
        })
      this.running.set(providerId, run)
    }
    await run
  }

  /** Replaces the credential of one request by the grant. Throws what the user should read when there is none to send. */
  applyTo(providerId: string, baseURL: string | undefined, headers: Headers): void {
    const flow = this.flows.get(providerId)
    if (flow === undefined) return
    const home = this.homeOf(providerId)
    if (home === undefined || originOf(baseURL) !== home) {
      throw new Error(`The sign-in for ${flow.label} is only sent to ${home ?? 'its own server'}. Reset the Base URL in Settings > Providers.`)
    }
    const found = this.prepared.get(providerId)
    if (found === undefined) throw new Error(notSignedIn(flow))
    if ('problem' in found) throw new Error(found.problem)
    for (const name of CREDENTIAL_HEADERS) headers.delete(name)
    for (const [name, value] of Object.entries(flow.headers(found.grant))) headers.set(name, value)
  }

  /** After a sign-in or a sign-out, nothing of the earlier grant may be used. */
  forget(providerId: string): void {
    this.generations.set(providerId, (this.generations.get(providerId) ?? 0) + 1)
    this.running.delete(providerId)
    this.prepared.delete(providerId)
    this.retryAt.delete(providerId)
  }

  private async look(flow: BoundFlow, gen: number): Promise<Prepared> {
    const grant = await readGrant(this.ctx, flow.id)
    if (grant === undefined) return { problem: notSignedIn(flow) }
    const works = grant.expiresAt === undefined || grant.expiresAt > Date.now()
    if (!this.due(flow, grant) || (works && Date.now() < (this.retryAt.get(flow.id) ?? 0))) return { grant }
    try {
      const renewed = await this.renew(flow)
      if ((this.generations.get(flow.id) ?? 0) === gen) this.retryAt.delete(flow.id)
      return renewed === undefined ? { problem: notSignedIn(flow) } : { grant: renewed }
    } catch (error) {
      if (!works) {
        return { problem: `The sign-in for ${flow.label} has expired and could not be renewed: ${messageOf(error)}` }
      }
      if ((this.generations.get(flow.id) ?? 0) === gen) this.retryAt.set(flow.id, Date.now() + RETRY_AFTER_MS)
      return { grant }
    }
  }

  private due(flow: BoundFlow, grant: OAuthGrant): boolean {
    return flow.refresh !== undefined && grant.refreshToken !== undefined && grant.expiresAt !== undefined
      && grant.expiresAt - Date.now() < flow.refreshMarginSeconds * 1000
  }

  /**
   * Many providers accept a refresh token only once, so a second bundsh must not renew at the same time. The store's
   * lock covers the whole exchange, and what is stored is read again inside it. A sign-out meanwhile wins.
   */
  private async renew(flow: BoundFlow): Promise<OAuthGrant | undefined> {
    const record = await storeOf(this.ctx)?.modifyRecord(grantKey(flow.id), async (current) => {
      const grant = grantOf(current)
      if (grant === undefined || !this.due(flow, grant)) return undefined
      return { kind: 'grant', payload: await flow.refresh!(grant) }
    })
    return grantOf(record)
  }
}

const notSignedIn = (flow: BoundFlow): string => `You are not signed in to ${flow.label}. Sign in under Settings > Providers.`
