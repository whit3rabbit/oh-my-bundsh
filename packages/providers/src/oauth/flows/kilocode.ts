/**
 * Kilo's subscription sign-in: a device code the user approves in Kilo's own
 * page. One POST creates the code, the user opens the page it names, and one
 * GET per tick reads the code's state until it answers with the token.
 *
 * The port of the reference client's kilocode module, exactly as it speaks the
 * protocol: the same two addresses, the same poll statuses, the same fields.
 * The token is long-lived, Kilo sends no expiry and no refresh token, so the
 * grant carries neither and this flow offers no refresh. Nothing here alters
 * what the user wrote; the only headers are the ones the protocol needs.
 */

import { flowFetch, isTrouble, pollUntil, SignInRefused } from '../flow-kit.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'
import type { FlowDef } from './index.ts'

const API_BASE = 'https://api.kilo.ai'

/** The one POST that creates a device code. */
const INITIATE_URL = `${API_BASE}/api/device-auth/codes`
/** The poll URL is the same address, plus the code. */
const POLL_URL_BASE = `${API_BASE}/api/device-auth/codes`

/** Seconds a device code stays valid when the answer names none. */
const DEFAULT_CODE_LIFETIME_SECONDS = 300
/** Milliseconds between two polls; Kilo's own client asks for three seconds. */
const POLL_INTERVAL_MS = 3_000

/** The body of the initiate POST. */
interface DeviceCodeBody {
  code?: unknown
  verificationUrl?: unknown
  expiresIn?: unknown
}

/** One poll answer, sorted into what the sign-in does about it. */
export type PollAnswer =
  | { readonly state: 'pending' }
  | { readonly state: 'denied' | 'expired' | 'failed'; readonly reason: string }
  | { readonly state: 'approved'; readonly accessToken: string; readonly account?: string }

/**
 * The one POST that creates a device code. Kilo takes an empty JSON body and
 * answers `{ code, verificationUrl, expiresIn }`.
 */
export function buildInitiateRequest(): { url: string; init: RequestInit } {
  return { url: INITIATE_URL, init: { method: 'POST', headers: { 'content-type': 'application/json' } } }
}

/**
 * Sort one poll response, by status first and then by body, the way the
 * reference client does: 202 still waiting, 403 refused by the user, 410 code
 * expired, a server in trouble still waiting, any other bad status a failed attempt, `approved` with a token done,
 * and everything else still waiting.
 */
export function mapPollResponse(status: number, body: Record<string, unknown> | undefined): PollAnswer {
  if (status === 202 || isTrouble(status)) return { state: 'pending' }
  if (status === 403) return { state: 'denied', reason: 'The sign-in was denied in Kilo.' }
  if (status === 410) return { state: 'expired', reason: 'The sign-in code expired. Start again.' }
  if (status < 200 || status >= 300) {
    return { state: 'failed', reason: `Kilo answered ${status} while the sign-in was pending.` }
  }
  const token = body?.token
  if (body?.status === 'approved' && typeof token === 'string' && token.length > 0) {
    const email = body.userEmail
    return {
      state: 'approved',
      accessToken: token,
      ...(typeof email === 'string' && email.length > 0 ? { account: email } : {}),
    }
  }
  return { state: 'pending' }
}

/**
 * The grant fields one approved poll body carries. Kilo sends the token with no
 * `expiresIn` and no refresh token, so the grant is long-lived: no `expiresAt`,
 * and no refresh. An `expiresIn` in the body is ignored, as the reference
 * client does.
 */
export function mapTokenResponse(body: Record<string, unknown>): { accessToken: string; account?: string } {
  const token = body.token
  if (typeof token !== 'string' || token.length === 0) throw new Error('Kilo answered without a token.')
  const email = body.userEmail
  return {
    accessToken: token,
    ...(typeof email === 'string' && email.length > 0 ? { account: email } : {}),
  }
}

const flow: FlowDef = {
  id: 'kilocode',
  displayName: 'Kilo Code',

  async run(context: FlowContext) {
    const { url, init } = buildInitiateRequest()
    const response = await flowFetch(url, { ...init, signal: context.signal })
    // Kilo allows a few pending codes per account; 429 says the user has some already.
    if (response.status === 429) throw new Error('Kilo has too many pending sign-in requests. Try again in a moment.')
    if (!response.ok) throw new Error(`Kilo refused to start the sign-in: ${response.status}.`)
    const text = await response.text()
    let created: DeviceCodeBody
    try {
      created = JSON.parse(text) as DeviceCodeBody
    } catch {
      throw new Error('Kilo answered with something that is not JSON.')
    }
    const code = created.code
    if (typeof code !== 'string' || code.length === 0) throw new Error('Kilo did not return a sign-in code.')
    const verificationUrl = created.verificationUrl
    if (typeof verificationUrl !== 'string' || !verificationUrl.startsWith('https://')) {
      throw new Error('Kilo did not return a sign-in page.')
    }
    const page = new URL(verificationUrl)
    if (page.host !== 'kilo.ai' && !page.host.endsWith('.kilo.ai')) {
      throw new Error('The sign-in page Kilo named is not on kilo.ai.')
    }

    const lifetimeSeconds = typeof created.expiresIn === 'number' && created.expiresIn > 0
      ? created.expiresIn
      : DEFAULT_CODE_LIFETIME_SECONDS
    context.notify(
      'Open Kilo to approve the sign-in for this app.',
      { url: verificationUrl, code },
    )

    const approved = await pollUntil(async (): Promise<Record<string, unknown> | undefined> => {
      const pollResponse = await flowFetch(`${POLL_URL_BASE}/${encodeURIComponent(code)}`, {
        headers: { accept: 'application/json' },
        signal: context.signal,
      })
      const pollText = await pollResponse.text()
      let body: Record<string, unknown> | undefined
      try {
        body = pollText.length > 0 ? JSON.parse(pollText) as Record<string, unknown> : undefined
      } catch {
        body = undefined
      }
      const answer = mapPollResponse(pollResponse.status, body)
      if (answer.state === 'pending') return undefined
      if (answer.state === 'approved') return body
      throw new SignInRefused(answer.reason)
    }, { signal: context.signal, intervalMs: POLL_INTERVAL_MS, timeoutMs: lifetimeSeconds * 1000 + 30_000 })

    // The token lives here and nowhere else: no log, no notice, no page.
    const fields = mapTokenResponse(approved)
    await context.commit({
      accessToken: fields.accessToken,
      ...(fields.account !== undefined ? { account: fields.account } : {}),
    })
  },

  headers(grant: OAuthGrant) {
    return { authorization: `Bearer ${grant.accessToken}` }
  },
}

export default flow
