/**
 * Mistral Vibe's own browser sign-in, as Mistral's console runs it for its Vibe
 * CLI. It is not an OAuth authorization-code flow: there is no redirect and no
 * client_id. The console starts a server-side sign-in process, the user confirms
 * on a console.mistral.ai page in their own browser, and the process is traded
 * for a Vibe key once it reports `completed`, gated by a PKCE verifier the flow
 * kept from the start.
 *
 *   1. POST {console}/api/vibe/sign-in   {code_challenge, code_challenge_method:"S256"}
 *        → {process_id, sign_in_url, poll_url, expires_at}
 *   2. GET  {poll_url}                   → {status:"pending"}
 *        … until {status:"completed", exchange_token}
 *        ("expired" / "denied" / "error" end it, as a 410 does)
 *   3. POST {console}/api/vibe/sign-in/{process_id}/exchange
 *        {exchange_token, code_verifier} → {api_key}
 *        (403 with error_code 9004: this workspace cannot mint a Vibe key)
 *
 * The result is a long-lived plain API key: Mistral hands out no refresh token
 * for it, so this flow defines no refresh and stores no expiry. Mistral answers
 * `whoami` with the plan behind the key, which the page shows beside the sign-in.
 *
 * Ported from the OmniRoute checkout's mistral-vibe provider, which itself reads
 * mistralai/mistral-vibe and yetone/magpie instead of captured traffic. Not
 * ported, on purpose: OmniRoute's `User-Agent: Mistral-Vibe/…` header and the
 * `metadata.call_source = "vibe_code"` billing tag. Both name Mistral's own
 * harness; bundsh is not that program, and telling Mistral's billing otherwise
 * is not ours to fake.
 */

import { flowFetch, isTrouble, pkcePair, pollUntil, SignInRefused } from '../flow-kit.ts'
import type { FlowDef } from './index.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'

/** The console host: sign-in, poll, exchange and whoami all live below it. */
export const CONSOLE_ORIGIN = 'https://console.mistral.ai'

/** Starts the browser PKCE hand-off. */
export const SIGN_IN_URL = `${CONSOLE_ORIGIN}/api/vibe/sign-in`

/** Plan and workspace report for a Vibe key. */
export const WHOAMI_URL = `${CONSOLE_ORIGIN}/api/vibe/whoami`

/** The console page the user signs in on; the only page a sign-in link may point at. */
export const SIGN_IN_PAGE_PATH = '/codestral/cli/authenticate'

/** Vibe sends 64 random bytes as the verifier, per its own client. */
export const PKCE_VERIFIER_BYTES = 64

/** Vibe's own client polls every 3 seconds. */
const POLL_INTERVAL_MS = 3_000

/** The longest wait accepted; the console's own expiry wins when it is shorter. */
const MAX_ATTEMPT_MS = 15 * 60_000

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * True when `candidate` is an https URL on the console, under `pathPrefix`, and
 * carries no userinfo. Every URL the console hands back passes through here, so
 * a hostile answer can never steer the browser or the poll to another host.
 */
export function isUrlUnder(candidate: unknown, pathPrefix: string): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0) return false
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return false
  }
  if (parsed.username !== '' || parsed.password !== '') return false
  if (parsed.protocol !== 'https:' || parsed.origin !== CONSOLE_ORIGIN) return false
  const prefix = pathPrefix.endsWith('/') ? pathPrefix : `${pathPrefix}/`
  return parsed.pathname === pathPrefix || parsed.pathname.startsWith(prefix)
}

/** The page the browser opens may only be the console's own sign-in page. */
export function isTrustedSignInPage(candidate: unknown): boolean {
  return isUrlUnder(candidate, SIGN_IN_PAGE_PATH)
}

/** The URL the flow polls may only be a console API path. */
export function isTrustedPollUrl(candidate: unknown): boolean {
  return isUrlUnder(candidate, '/api')
}

/** The request that starts a sign-in: the console takes the S256 challenge and nothing else. */
export interface SignInRequest {
  readonly url: string
  readonly method: 'POST'
  readonly body: { code_challenge: string; code_challenge_method: 'S256' }
}

export function buildSignInRequest(challenge: string): SignInRequest {
  return { url: SIGN_IN_URL, method: 'POST', body: { code_challenge: challenge, code_challenge_method: 'S256' } }
}

/** What the console returns for a started sign-in. Empty strings mean absent fields. */
export interface SignInProcess {
  readonly processId: string
  readonly signInUrl: string
  readonly pollUrl: string
  /** RFC 3339, or empty when the console said nothing. */
  readonly expiresAt: string
}

export function mapSignInResponse(body: JsonRecord): SignInProcess {
  return {
    processId: text(body.process_id),
    signInUrl: text(body.sign_in_url),
    pollUrl: text(body.poll_url),
    expiresAt: text(body.expires_at),
  }
}

/** How long the poll may run: the console's own expiry, capped, or the cap itself when it said nothing. */
export function attemptBudgetMs(expiresAt: string, now = Date.now()): number {
  const at = Date.parse(expiresAt)
  if (!Number.isFinite(at)) return MAX_ATTEMPT_MS
  const left = at - now
  if (left <= 0) return POLL_INTERVAL_MS
  return Math.min(left, MAX_ATTEMPT_MS)
}

/** One answer of the poll endpoint, sorted by what the flow does with it. */
export type PollStep =
  | { state: 'pending' }
  | { state: 'expired' }
  | { state: 'denied' }
  | { state: 'error'; message: string }
  | { state: 'unknown'; status: number }
  | { state: 'completed'; exchangeToken: string }

export function interpretPoll(status: number, body: JsonRecord): PollStep {
  const state = text(body.status)
  if (isTrouble(status)) return { state: 'pending' }
  if (status === 410 || state === 'expired') return { state: 'expired' }
  if (state === 'denied') return { state: 'denied' }
  if (state === 'error') return { state: 'error', message: text(body.message) }
  if (state === 'pending' || (state === '' && status < 300)) return { state: 'pending' }
  if (state !== 'completed') return { state: 'unknown', status }
  const exchangeToken = text(body.exchange_token)
  if (exchangeToken === '') return { state: 'error', message: 'The sign-in completed without an exchange token. Start again.' }
  return { state: 'completed', exchangeToken }
}

/** The request that trades the process in, gated by the verifier from step one. */
export interface ExchangeRequest {
  readonly url: string
  readonly body: { exchange_token: string; code_verifier: string }
}

export function buildExchangeRequest(processId: string, exchangeToken: string, verifier: string): ExchangeRequest {
  return {
    url: `${SIGN_IN_URL}/${encodeURIComponent(processId)}/exchange`,
    body: { exchange_token: exchangeToken, code_verifier: verifier },
  }
}

/** What the exchange answered. A refusal carries the console's own words. */
export type TokenAnswer = { ok: true; apiKey: string } | { ok: false; message: string }

export function mapTokenResponse(status: number, body: JsonRecord): TokenAnswer {
  if (status === 403 && Number(body.error_code) === 9004) {
    return { ok: false, message: 'This Mistral workspace cannot issue a Vibe key. Sign in again and pick a Vibe plan workspace.' }
  }
  const apiKey = text(body.api_key)
  if (status >= 300 || apiKey === '') {
    return { ok: false, message: text(body.message) || text(body.detail) || `Mistral did not finish the sign-in (${status}).` }
  }
  return { ok: true, apiKey }
}

/** The `plan_type` values whoami reports; anything else is unknown. */
export type VibePlanType = 'chat' | 'api' | 'unknown'

export function planTypeOf(value: unknown): VibePlanType {
  const plan = text(value).toLowerCase()
  if (plan === 'chat') return 'chat'
  if (plan === 'api') return 'api'
  return 'unknown'
}

export interface Whoami {
  readonly planType: VibePlanType
  readonly planName: string | undefined
  readonly workspaceName: string | undefined
}

export function mapWhoami(body: JsonRecord): Whoami {
  return {
    planType: planTypeOf(body.plan_type),
    planName: text(body.plan_name) || undefined,
    workspaceName: text(body.workspace_name) || undefined,
  }
}

/** One call to the console. It never follows a redirect: a sign-in answer must not lead elsewhere. */
async function askConsole(url: string, init: { method: 'GET' | 'POST'; body?: JsonRecord; signal: AbortSignal }): Promise<{ status: number; data: JsonRecord }> {
  const response = await flowFetch(url, {
    method: init.method,
    redirect: 'error',
    signal: init.signal,
    headers: {
      accept: 'application/json',
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  })
  const parsed: unknown = await response.json().catch(() => ({}))
  return { status: response.status, data: asRecord(parsed) }
}

/** The plan behind a fresh key, for the page's status line only. A silent console never fails the sign-in. */
async function fetchWhoami(apiKey: string, signal: AbortSignal): Promise<Whoami | undefined> {
  const response = await flowFetch(WHOAMI_URL, {
    method: 'GET',
    redirect: 'error',
    signal,
    headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
  })
  if (!response.ok) return undefined
  const parsed: unknown = await response.json().catch(() => ({}))
  return mapWhoami(asRecord(parsed))
}

/** The sign-in itself. Returns only once the grant is committed. */
async function run(context: FlowContext): Promise<void> {
  const { verifier, challenge } = pkcePair(PKCE_VERIFIER_BYTES)

  const start = buildSignInRequest(challenge)
  const started = await askConsole(start.url, { method: start.method, body: start.body, signal: context.signal })
  const attempt = mapSignInResponse(started.data)
  if (attempt.processId === '' || attempt.signInUrl === '' || attempt.pollUrl === '') {
    const reason = text(started.data.message) || text(started.data.detail) || 'No sign-in process came back.'
    throw new Error(`Mistral could not start a Vibe sign-in (${started.status}). ${reason}`)
  }
  if (!isTrustedSignInPage(attempt.signInUrl) || !isTrustedPollUrl(attempt.pollUrl)) {
    throw new Error('Mistral returned a sign-in page outside console.mistral.ai. Nothing was signed in.')
  }

  context.notify(
    'Mistral started a Vibe sign-in. Open the console page, sign in, and confirm the request there.'
      + ' bundsh exchanges it for a Vibe key when Mistral reports the sign-in complete.',
    { url: attempt.signInUrl },
  )

  const exchangeToken = await pollUntil(async () => {
    const poll = await askConsole(attempt.pollUrl, { method: 'GET', signal: context.signal })
    const step = interpretPoll(poll.status, poll.data)
    if (step.state === 'pending') return undefined
    if (step.state === 'completed') return step.exchangeToken
    if (step.state === 'expired') throw new SignInRefused('The Mistral sign-in page expired. Start again.')
    if (step.state === 'denied') throw new SignInRefused('The sign-in was refused on the Mistral console page.')
    if (step.state === 'error') throw new SignInRefused(step.message || 'Mistral ended the sign-in with an error.')
    throw new SignInRefused(`Mistral answered the sign-in with an unknown status (${step.status}).`)
  }, { signal: context.signal, intervalMs: POLL_INTERVAL_MS, timeoutMs: attemptBudgetMs(attempt.expiresAt) })

  const exchange = buildExchangeRequest(attempt.processId, exchangeToken, verifier)
  const exchanged = await askConsole(exchange.url, { method: 'POST', body: exchange.body, signal: context.signal })
  const token = mapTokenResponse(exchanged.status, exchanged.data)
  if (!token.ok) throw new Error(token.message)

  const whoami = await fetchWhoami(token.apiKey, context.signal).catch(() => undefined)
  const plan = whoami === undefined ? undefined : whoami.planName ?? whoami.planType
  await context.commit({
    accessToken: token.apiKey,
    ...(whoami?.workspaceName !== undefined ? { account: whoami.workspaceName } : {}),
    ...(plan !== undefined ? { plan } : {}),
  })
}

/** The flow as `flows/index.ts` lists it. */
const mistralVibeFlow: FlowDef = {
  id: 'mistral-vibe',
  displayName: 'Mistral Vibe',
  run,
  // A Vibe key the user already holds, from an earlier sign-in, or copied out
  // of their own records, is stored after Mistral answers it once. A value no
  // key accepts is never stored.
  async import(value: string): Promise<OAuthGrant> {
    const apiKey = value.trim()
    if (!/^[A-Za-z0-9._~+/=-]{20,512}$/u.test(apiKey)) {
      throw new Error('That does not look like a Mistral key. Paste the key itself.')
    }
    const whoami = await fetchWhoami(apiKey, AbortSignal.timeout(15_000))
    if (whoami === undefined) {
      throw new Error('Mistral did not accept that key, or the console did not answer. Nothing was stored.')
    }
    const plan = whoami.planName ?? whoami.planType
    return {
      accessToken: apiKey,
      ...(whoami.workspaceName !== undefined ? { account: whoami.workspaceName } : {}),
      ...(plan !== undefined ? { plan } : {}),
    }
  },
  headers(grant: OAuthGrant): Record<string, string> {
    // A Vibe key is a plain Mistral key on the wire: bearer at api.mistral.ai.
    return { authorization: `Bearer ${grant.accessToken}` }
  },
}

export default mistralVibeFlow
export { mistralVibeFlow }
