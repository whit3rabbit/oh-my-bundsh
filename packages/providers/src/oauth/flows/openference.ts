/**
 * Openference's browser sign-in: a stock OAuth 2.0 authorization-code flow with
 * PKCE (RFC 7636, S256) and a fixed loopback redirect on port 56123, as the
 * OmniRoute checkout runs it for openference.com.
 *
 *   1. buildAuthUrl → the user opens openference.com/app/oauth/authorize and
 *      approves there; Openference redirects to http://127.0.0.1:56123/callback
 *      with `code` and `state`.
 *   2. POST openference.com/oauth/token  grant_type=authorization_code,
 *      client_id, code, redirect_uri, code_verifier
 *        → { access_token, refresh_token, id_token, expires_in, … }
 *   3. GET openference.com/oauth/userinfo (bearer) → the account, when the
 *      id_token itself named none.
 *
 * Renewal is the same token endpoint with grant_type=refresh_token. Openference
 * rotates its `oar_*` refresh tokens, each one works once, so a renewal that
 * comes back without a new refresh token keeps the one it had. A renewal the
 * endpoint calls `invalid_grant`, `token_expired`, `invalid_token` or answers
 * 401 is dead: only signing in again helps, so the error says so instead of
 * retrying. Error texts carry the endpoint's OAuth error code only, never raw
 * body text: a token endpoint can echo credentials back in an error.
 *
 * Ported from the OmniRoute checkout's openference OAuth module
 * (src/lib/oauth/providers/openference.ts, constants, and the specialized
 * refresh in open-sse/services/tokenRefresh/providers/openference.ts). The
 * client id is a public PKCE client embedded there under the name
 * `openference_id`; its plaintext is `omniroute`. Not ported, on purpose: an
 * `import` of a pasted credential. The gateway's API keys (`sk-…`) are real
 * user-held credentials on the same endpoint, but the one endpoint that could
 * confirm a key without spending the account's money, `GET /v1/models`,
 * answers 200 without any credential (checked live 2026-12-30), so nothing
 * verifies a pasted key honestly. A shape that cannot be checked is not
 * accepted at all.
 */

import { flowFetch, listenOnce, oauthErrorMessage, pkcePair, randomState } from '../flow-kit.ts'
import type { FlowDef } from './index.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'

/** The host every step of the sign-in lives below. */
export const AUTH_ORIGIN = 'https://openference.com'

/** The authorize page the browser opens. */
export const AUTHORIZE_URL = `${AUTH_ORIGIN}/app/oauth/authorize`

/** Both OAuth grants: the code exchange and every renewal. */
export const TOKEN_URL = `${AUTH_ORIGIN}/oauth/token`

/** The account report the access token may read. */
export const USERINFO_URL = `${AUTH_ORIGIN}/oauth/userinfo`

/** The public PKCE client OmniRoute registered with Openference. */
export const CLIENT_ID = 'omniroute'

/** The scopes the reference client asks for; `offline_access` is what makes renewal possible. */
export const SCOPE = 'openid profile email model:invoke offline_access'

/** The port Openference registered the redirect under; the loopback listener pins it. */
export const LOOPBACK_PORT = 56123

/** The redirect URI, exactly as the exchange must repeat it. */
export const REDIRECT_URI = `http://127.0.0.1:${LOOPBACK_PORT}/callback`

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The authorize URL, with the parameters in the order the reference client
 * sends them. `challenge` is the S256 PKCE challenge, `state` the one-attempt
 * nonce the callback must repeat verbatim.
 */
export function buildAuthUrl(challenge: string, state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })
  return `${AUTHORIZE_URL}?${params.toString()}`
}

/** What the callback must hand over: an authorization code tied to `expectedState`. */
export type CallbackCode = { readonly code: string }

/**
 * Read the loopback callback's query. The `state` must equal the one this
 * attempt sent: a callback naming another state, an error, or no code at all
 * ends the attempt instead of trading an unknown code in.
 */
export function readCallback(query: URLSearchParams, expectedState: string): CallbackCode {
  const error = query.get('error')
  if (error !== null) {
    throw new Error(`Openference refused the sign-in: ${query.get('error_description') ?? error}`)
  }
  const state = query.get('state')
  if (state !== expectedState) {
    throw new Error('The sign-in came back to the wrong attempt. Start again.')
  }
  const code = (query.get('code') ?? '').trim()
  if (code === '') throw new Error('Openference came back without a sign-in code. Start again.')
  return { code }
}

/** The body of the code exchange: every field the endpoint demands, nothing else. */
export function buildExchangeRequest(code: string, verifier: string): { url: string; body: Record<string, string> } {
  return {
    url: TOKEN_URL,
    body: {
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    },
  }
}

/** The body of a renewal. Openference's refresh tokens are one-time-use. */
export function buildRefreshRequest(refreshToken: string): { url: string; body: Record<string, string> } {
  return {
    url: TOKEN_URL,
    body: {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
    },
  }
}

/** The grant fields one token answer carries. `expires_in` becomes an absolute epoch. */
export function mapTokenResponse(body: JsonRecord, now = Date.now()): OAuthGrant {
  const accessToken = text(body.access_token)
  if (accessToken === '') throw new Error('Openference answered the token request without an access token.')
  const refreshToken = text(body.refresh_token)
  const expiresIn = typeof body.expires_in === 'number' && Number.isFinite(body.expires_in) && body.expires_in > 0
    ? body.expires_in
    : undefined
  return {
    accessToken,
    ...(refreshToken !== '' ? { refreshToken } : {}),
    ...(expiresIn !== undefined ? { expiresAt: now + expiresIn * 1000 } : {}),
  }
}

/** The display identity inside an Openference id_token (OIDC), or nothing when it carries none. */
export function idTokenIdentity(idToken: unknown): { email?: string; name?: string } {
  if (typeof idToken !== 'string') return {}
  const parts = idToken.split('.')
  if (parts.length !== 3) return {}
  try {
    const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as JsonRecord
    const email = text(payload.email) || text(payload.preferred_username)
    const name = text(payload.name)
    return {
      ...(email !== '' ? { email } : {}),
      ...(name !== '' ? { name } : {}),
    }
  } catch {
    return {}
  }
}

/** The account the page's status line shows: the id_token first, the userinfo endpoint second. */
export function accountFor(identity: { email?: string; name?: string }, userinfo: JsonRecord | undefined): string | undefined {
  const fromUserinfo = userinfo === undefined
    ? ''
    : text(userinfo.email) || text(userinfo.preferred_username)
  const account = identity.email || fromUserinfo
  return account !== '' ? account : undefined
}

/**
 * One call to the token endpoint, answered as `{ status, body }`. Nothing of
 * the raw body ever reaches an error message: a token endpoint's error text
 * can echo credentials back, so only its OAuth error names are reported.
 */
async function askToken(url: string, body: Record<string, string>, signal: AbortSignal): Promise<{ status: number; data: JsonRecord }> {
  const response = await flowFetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(body).toString(),
  })
  const parsed: unknown = await response.json().catch(() => ({}))
  return { status: response.status, data: asRecord(parsed) }
}

/** The error for a failed token call: the endpoint's OAuth error code, or just the status. */
function tokenError(status: number, body: JsonRecord, fallback: string): Error {
  const message = oauthErrorMessage(body, '')
  return new Error(`Openference did not hand out a token (${status}).${message !== '' ? ` ${message}` : ` ${fallback}`}`)
}

/** The sign-in itself. Returns only once the grant is committed. */
async function run(context: FlowContext): Promise<void> {
  const { verifier, challenge } = pkcePair()
  const state = randomState()

  const waiting = listenOnce(LOOPBACK_PORT, state, context.signal)
  context.notify(
    'Open Openference\'s sign-in page, sign in, and approve the request there.'
      + ' Openference redirects back to this machine on port 56123, and bundsh exchanges the code for tokens when it lands.',
    { url: buildAuthUrl(challenge, state) },
  )
  const callback = readCallback(await waiting, state)

  const exchange = buildExchangeRequest(callback.code, verifier)
  const answered = await askToken(exchange.url, exchange.body, context.signal)
  if (answered.status !== 200) throw tokenError(answered.status, answered.data, 'Start again.')
  const tokens = answered.data
  const grant = mapTokenResponse(tokens)
  const identity = idTokenIdentity(tokens.id_token)
  const userinfo = await flowUserinfo(grant.accessToken, context.signal).catch(() => undefined)
  const account = accountFor(identity, userinfo)
  await context.commit({
    ...grant,
    ...(account !== undefined ? { account } : {}),
  })
}

/** The account behind a fresh access token, for the page's status line only. A silent endpoint never fails the sign-in. */
async function flowUserinfo(accessToken: string, signal: AbortSignal): Promise<JsonRecord | undefined> {
  const response = await fetch(USERINFO_URL, {
    headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  if (!response.ok) return undefined
  const parsed: unknown = await response.json().catch(() => undefined)
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as JsonRecord : undefined
}

/** The refresh codes that mean the grant is dead: only signing in again helps. */
const DEAD_GRANT_CODES = new Set(['invalid_grant', 'token_expired', 'invalid_token'])

/**
 * The renewal. Openference rotates refresh tokens, so the answer's refresh
 * token replaces the stored one and an answer without one keeps the old. A
 * dead-grant code or a 401 ends in an error that says only signing in again
 * helps; anything else reports the status and the stored grant stays as it is.
 */
async function refresh(grant: OAuthGrant): Promise<OAuthGrant> {
  if (grant.refreshToken === undefined || grant.refreshToken === '') {
    throw new Error('This grant carries no refresh token. Sign in with Openference again.')
  }
  const request = buildRefreshRequest(grant.refreshToken)
  let answered: { status: number; data: JsonRecord }
  try {
    answered = await askToken(request.url, request.body, AbortSignal.timeout(15_000))
  } catch {
    // A network failure or a timeout says nothing about the stored grant.
    throw new Error('Openference did not answer the renewal. The stored grant stays until one succeeds.')
  }
  const code = typeof answered.data.error === 'string' ? answered.data.error : ''
  if (answered.status === 401 || DEAD_GRANT_CODES.has(code)) {
    throw new Error(`Openference retired this grant (${code !== '' ? code : 'unauthorized'}). Sign in with Openference again.`)
  }
  if (answered.status !== 200) throw tokenError(answered.status, answered.data, 'The stored grant stays until a renewal succeeds.')
  const renewed = mapTokenResponse(answered.data, Date.now())
  return {
    ...renewed,
    // Rotating refresh tokens: an answer without a new one keeps the old.
    refreshToken: renewed.refreshToken ?? grant.refreshToken,
    // The renewal says nothing about the account; it does not change either.
    ...(grant.account !== undefined ? { account: grant.account } : {}),
    ...(grant.plan !== undefined ? { plan: grant.plan } : {}),
  }
}

/** The flow as `flows/index.ts` lists it. */
const openferenceFlow: FlowDef = {
  id: 'openference',
  displayName: 'Openference',
  run,
  refresh,
  headers(grant: OAuthGrant): Record<string, string> {
    // The gateway takes the access token, an ES256 JWT, as a plain bearer
    // credential on api.openference.com/v1/*, exactly as its API keys are sent.
    return { authorization: `Bearer ${grant.accessToken}` }
  },
}

export default openferenceFlow
export { openferenceFlow }
