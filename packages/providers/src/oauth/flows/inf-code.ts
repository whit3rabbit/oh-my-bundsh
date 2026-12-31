/**
 * InfCode (Token Infinity): the browser sign-in of Token Infinity's coding
 * platform, as the Tokfinity.infcode editor extension runs it.
 *
 *   1. GET  {base}/infcode/login?loginType=&type=editor&redirect=<callback>&scope=profile&state=<state>&client_id=infcode
 *   2. The redirect lands on http://127.0.0.1:56124/callback?code=…&state=…
 *   3. POST {base}/acode/v1/login_by_authcode   {"code"}   → {access_token, refresh_token}
 *   4. GET  {base}/acode/v1/userinfo            bearer     → {email?, username?, name?, displayName?}
 *   5. POST {base}/acode/v1/refresh_token       {"refresh_token","rotate_refresh":true}
 *
 * Verified contract (OmniRoute's `inf-code` provider, checked live 2026-11-02
 * against the extension v2.8.0 and v2.9.1). Two shapes differ from stock OAuth
 * and both are kept exactly: the exchange and the refresh take a JSON body, not
 * a form, and there is **no PKCE**: the extension builds the login URL without
 * a challenge and redeems the code with a bare `{ code }`, so sending one would
 * assume upstream behavior no reference client uses. The state value is this
 * flow's own CSRF guard, and the callback is checked against it. On refresh the
 * endpoint answers with only `{ access_token, refresh_token }` (verified live
 * 2026-11-05) and rotates the refresh token (`rotate_refresh: true`), so the
 * expiry comes from the access token's own JWT `exp` claim: metadata read over
 * TLS from the provider, never an authorization decision, and no signature is
 * checked.
 *
 * The client id `infcode` is a public OAuth client identity, not a secret
 * (OmniRoute's `publicCreds.ts` key `infcode_id`; their `.env.example` spells
 * it out). The endpoint base is the public SaaS, `https://www.tokensinfinity.com`.
 *
 * The inference endpoint is OpenAI-compatible at `{base}/acode/v1/chat/completions`
 * (OmniRoute's `InfCodeExecutor` runs stock OpenAI request building and only
 * rewrites the response, which duplicates the model's reasoning into a
 * `<thinking>` block inside `content`: a cosmetic quirk this flow leaves alone).
 * One request therefore needs only the bearer token; no identity header is sent.
 *
 * Not ported, on purpose: no import. InfCode hands out no credential a user
 * holds outside its own tools, and neither InfCode's docs nor OmniRoute
 * documents a paste path: a token-shaped string pasted here could not be
 * verified as the user's own.
 */

import { flowFetch, flowJson, jwtExpiresIn, listenOnce, oauthErrorMessage, randomState, UNKNOWN_LIFETIME_SECONDS } from '../flow-kit.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'
import type { FlowDef } from './index.ts'

/** Token Infinity's SaaS host: sign-in, exchange, userinfo, refresh and inference all live below it. */
export const INF_CODE_ORIGIN = 'https://www.tokensinfinity.com'

/** Starts the browser sign-in. */
export const AUTHORIZE_URL = `${INF_CODE_ORIGIN}/infcode/login`

/** Trades the callback's code for tokens. JSON body, not a form. */
export const EXCHANGE_URL = `${INF_CODE_ORIGIN}/acode/v1/login_by_authcode`

/** The account behind a fresh token. */
export const USERINFO_URL = `${INF_CODE_ORIGIN}/acode/v1/userinfo`

/** Renews a grant, and rotates the refresh token. JSON body, not a form. */
export const REFRESH_URL = `${INF_CODE_ORIGIN}/acode/v1/refresh_token`

/** The port InfCode's extension registered its loopback redirect on. */
export const LOOPBACK_PORT = 56_124

/** The one redirect address the authorize page may send the browser to. */
export const CALLBACK_URL = `http://127.0.0.1:${LOOPBACK_PORT}/callback`

/** InfCode's public OAuth client identity: a client id, not a secret. */
export const CLIENT_ID = 'infcode'

/** The scope the extension asks for. */
export const SCOPE = 'profile'

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** The login page's address: the extension's own query, with this attempt's state. */
export function buildAuthorizeUrl(state: string, redirect: string = CALLBACK_URL): string {
  const params = new URLSearchParams({
    loginType: '',
    type: 'editor',
    redirect,
    scope: SCOPE,
    state,
    client_id: CLIENT_ID,
  })
  return `${AUTHORIZE_URL}?${params.toString()}`
}

/** The exchange body: the code and nothing else, as JSON: the endpoint takes no form. */
export function buildExchangeBody(code: string): JsonRecord {
  return { code }
}

/** The refresh body, with the rotation flag the endpoint needs to hand out a fresh refresh token. */
export function buildRefreshBody(refreshToken: string): JsonRecord {
  return { refresh_token: refreshToken, rotate_refresh: true }
}

/** What an exchange or refresh answer holds, after the fields are read. */
export interface TokenAnswer {
  readonly accessToken: string
  readonly refreshToken?: string
  /** Whole seconds the access token still lives, when the answer said so. */
  readonly expiresIn?: number
}

/** Read an exchange or refresh answer. One without an access token is a failure. */
export function mapTokenResponse(body: JsonRecord): TokenAnswer {
  const accessToken = text(body.access_token)
  if (accessToken === '') {
    throw new Error(`InfCode sent no access token: ${oauthErrorMessage(body, 'the answer held none')}`)
  }
  const refreshToken = text(body.refresh_token)
  const expiresIn = Number(body.expires_in)
  return {
    accessToken,
    ...(refreshToken !== '' ? { refreshToken } : {}),
    ...(Number.isFinite(expiresIn) && expiresIn > 0 ? { expiresIn } : {}),
  }
}

/** The grant an answer leaves behind. `previous` carries a refresh's old account and token. */
export function grantFromTokens(tokens: TokenAnswer, account: string | undefined, previous?: OAuthGrant): OAuthGrant {
  const seconds = tokens.expiresIn ?? jwtExpiresIn(tokens.accessToken) ?? (previous === undefined ? undefined : UNKNOWN_LIFETIME_SECONDS)
  const expiresAt = seconds === undefined ? undefined : Date.now() + seconds * 1000
  const named = account !== undefined && account !== '' ? account : previous?.account
  return {
    accessToken: tokens.accessToken,
    ...(tokens.refreshToken !== undefined ? { refreshToken: tokens.refreshToken } : previous?.refreshToken !== undefined ? { refreshToken: previous.refreshToken } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
    ...(named !== undefined && named !== '' ? { account: named } : {}),
    ...(previous?.plan !== undefined ? { plan: previous.plan } : {}),
  }
}

/**
 * The account the userinfo endpoint reports, for the page's status line: the
 * profile name, or the email (which falls back to the username) when no name
 * came. An answer that names nothing stays nameless: nothing is invented.
 */
export function accountOf(body: JsonRecord): string | undefined {
  const email = text(body.email) || text(body.username)
  const name = text(body.name) || text(body.displayName)
  return name || email || undefined
}

/** One userinfo call. A host that does not answer never fails a finished sign-in. */
async function fetchAccount(accessToken: string, signal: AbortSignal): Promise<string | undefined> {
  const response = await flowFetch(USERINFO_URL, {
    method: 'GET',
    redirect: 'error',
    signal,
    headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) return undefined
  const parsed: unknown = await response.json().catch(() => ({}))
  return accountOf(asRecord(parsed))
}

/** Exchange the callback's code. JSON in, JSON out. */
async function exchangeCode(code: string, signal: AbortSignal): Promise<TokenAnswer> {
  const body = await flowJson<unknown>(EXCHANGE_URL, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(buildExchangeBody(code)),
  })
  return mapTokenResponse(asRecord(body))
}

/** The sign-in itself. Returns only once the grant is committed. */
async function run(context: FlowContext): Promise<void> {
  const state = randomState()
  // The listener starts before the browser does, so a fast redirect cannot miss it.
  const landing = listenOnce(LOOPBACK_PORT, state, context.signal)
  context.notify(
    'Token Infinity opens its sign-in page in your browser. Sign in there, and InfCode sends'
      + ' you back to bundsh when it is done.',
    { url: buildAuthorizeUrl(state) },
  )
  const code = (await landing).get('code') ?? ''
  if (code === '') {
    throw new Error('InfCode came back without an authorization code. Start again.')
  }

  const tokens = await exchangeCode(code, context.signal)
  const account = await fetchAccount(tokens.accessToken, context.signal).catch(() => undefined)
  await context.commit(grantFromTokens(tokens, account))
}

async function refresh(grant: OAuthGrant): Promise<OAuthGrant> {
  if (grant.refreshToken === undefined) {
    throw new Error('The stored InfCode sign-in has no refresh token. Sign in again.')
  }
  const response = await flowFetch(REFRESH_URL, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(buildRefreshBody(grant.refreshToken)),
  })
  if (!response.ok) {
    // 401 and 403 mean the rotated refresh token is dead: no retry helps, and a
    // 5xx may have consumed it too: the endpoint rotates on success, so only a
    // fresh sign-in rebuilds a trustworthy pair. Bodies are not quoted here:
    // they may echo credential material, and the answer never carries a reason
    // the page needs.
    throw new Error(response.status === 401 || response.status === 403
      ? 'InfCode refused the renewal. Sign in again to continue.'
      : `InfCode could not renew the token (${response.status}). Try again, or sign in again.`)
  }
  const parsed: unknown = await response.json().catch(() => ({}))
  // The answer normally holds only the two tokens; the expiry then comes from
  // the access token's own exp claim.
  return grantFromTokens(mapTokenResponse(asRecord(parsed)), grant.account, grant)
}

function headers(grant: OAuthGrant): Record<string, string> {
  // The gateway is OpenAI-compatible: the bearer token is all one request needs.
  return { authorization: `Bearer ${grant.accessToken}` }
}

/** The flow as `flows/index.ts` lists it. */
const infCodeFlow: FlowDef = {
  id: 'inf-code',
  displayName: 'InfCode',
  run,
  refresh,
  headers,
}

export { infCodeFlow }
export default infCodeFlow
