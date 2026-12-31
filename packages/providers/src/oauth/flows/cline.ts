/**
 * Cline signs in through api.cline.bot, with WorkOS behind it. Its authorize URL
 * carries only `client_type`, `callback_url` and `redirect_uri`, no `state`,
 * so a redirect cannot be tied to this attempt, and Cline sometimes ends on its
 * own page showing the code instead of redirecting at all. The user therefore
 * pastes the callback URL, or the shown code, by hand. Nothing listens on the
 * callback address.
 *
 * The client-identification headers Cline's app sends (client type, platform,
 * versions, its title and referer) are left out: sending them would describe this app as Cline's own.
 */

import { flowJson, jwtExpiresIn, UNKNOWN_LIFETIME_SECONDS } from '../flow-kit.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'
import type { FlowDef } from './index.ts'

/** Cline's own hosts, the ones its extension signs in against. */
const AUTHORIZE_URL = 'https://api.cline.bot/api/v1/auth/authorize'
const TOKEN_URL = 'https://api.cline.bot/api/v1/auth/token'
const REFRESH_URL = 'https://api.cline.bot/api/v1/auth/refresh'

/** Where the browser lands after the sign-in. Nothing listens there; the user copies the address bar. */
const CALLBACK_URL = 'http://127.0.0.1:31345/callback'

/** The client type the authorize URL declares, and the exchange and refresh name back. */
const CLIENT_TYPE = 'extension'

/** The normalized answer of an exchange: the fields of Cline's embedded code, or of its endpoint's reply. */
export interface ClineTokenResponse {
  accessToken?: string
  refreshToken?: string
  email?: string
  firstName?: string
  lastName?: string
  /** ISO date or epoch milliseconds. */
  expiresAt?: string | number
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.length > 0 ? value : undefined)

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined

/** Cline dates come as ISO text or epoch milliseconds. */
function epochMs(value: unknown): number | undefined {
  const time = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isFinite(time) && time > 0 ? time : undefined
}

/** The authorize URL. No `state` goes with it: Cline's redirect echoes only `code`. */
export function buildAuthorizeUrl(callbackUrl: string = CALLBACK_URL): string {
  const params = new URLSearchParams({ client_type: CLIENT_TYPE, callback_url: callbackUrl, redirect_uri: callbackUrl })
  return `${AUTHORIZE_URL}?${params.toString()}`
}

/** The code in a pasted callback URL, or a bare code pasted from a page that shows one. */
export function extractCodeFromCallback(pasted: string): string | undefined {
  const past = pasted.trim()
  if (past.length === 0) return undefined
  try {
    const url = new URL(past)
    // A `+` in a query decodes to a space, and base64 has none, so a mangled plus goes back.
    const code = url.searchParams.get('code')?.replaceAll(' ', '+')
    return text(code)
  } catch {
    return past
  }
}

/** Most Cline codes are base64 JSON that already holds the tokens. Returns undefined when this one is not. */
export function decodeEmbeddedCode(code: string): Record<string, unknown> | undefined {
  let base64 = code
  try {
    base64 = decodeURIComponent(base64)
  } catch {
    // Already decoded.
  }
  const padding = 4 - (base64.length % 4)
  if (padding !== 4) base64 += '='.repeat(padding)
  try {
    const decoded = Buffer.from(base64, 'base64').toString('utf-8')
    const lastBrace = decoded.lastIndexOf('}')
    if (lastBrace === -1) return undefined
    return record(JSON.parse(decoded.substring(0, lastBrace + 1)))
  } catch {
    return undefined
  }
}

/** Fold an exchange answer into a grant. The account line is the name, or the email when no name came. */
export function mapTokenResponse(body: ClineTokenResponse): OAuthGrant {
  const accessToken = text(body.accessToken)
  if (accessToken === undefined) throw new Error('The Cline sign-in answered without an access token.')
  const name = [body.firstName, body.lastName].filter(Boolean).join(' ').trim()
  const account = text(name) ?? text(body.email)
  const expiresAt = epochMs(body.expiresAt)
  const refreshToken = text(body.refreshToken)
  return {
    accessToken,
    ...(refreshToken !== undefined ? { refreshToken } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
    ...(account !== undefined ? { account } : {}),
  }
}

/** Fold a refresh answer into the old grant. A refresh token or account that it leaves out stays as it was. */
export function mapRefreshResponse(previous: OAuthGrant, body: ClineTokenResponse): OAuthGrant {
  const accessToken = text(body.accessToken)
  if (accessToken === undefined) throw new Error('The Cline refresh answered without an access token.')
  const refreshToken = text(body.refreshToken) ?? previous.refreshToken
  const expiresAt = epochMs(body.expiresAt) ?? Date.now() + (jwtExpiresIn(accessToken) ?? UNKNOWN_LIFETIME_SECONDS) * 1000
  return {
    accessToken,
    ...(refreshToken !== undefined ? { refreshToken } : {}),
    expiresAt,
    // The store refuses a field that is undefined, and the new refresh token would then be lost.
    ...(previous.account !== undefined ? { account: previous.account } : {}),
    ...(previous.plan !== undefined ? { plan: previous.plan } : {}),
  }
}

/** Exchange the code: read the embedded tokens, or ask the endpoint when the code holds none. */
async function exchangeCode(code: string, signal: AbortSignal): Promise<ClineTokenResponse> {
  const embedded = decodeEmbeddedCode(code)
  const accessToken = text(embedded?.accessToken)
  if (accessToken !== undefined) {
    return {
      accessToken,
      refreshToken: text(embedded?.refreshToken),
      email: text(embedded?.email),
      firstName: text(embedded?.firstName),
      lastName: text(embedded?.lastName),
      expiresAt: embedded?.expiresAt as string | number | undefined,
    }
  }
  const payload = record(await flowJson<unknown>(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ grant_type: 'authorization_code', code, client_type: CLIENT_TYPE, redirect_uri: CALLBACK_URL }),
    signal,
  }))
  const data = record(payload?.data) ?? payload ?? {}
  const userInfo = record(data.userInfo)
  return {
    accessToken: text(data.accessToken),
    refreshToken: text(data.refreshToken),
    email: text(userInfo?.email) ?? text(data.email),
    expiresAt: data.expiresAt as string | number | undefined,
  }
}

async function run(context: FlowContext): Promise<void> {
  context.notify(
    'Cline finishes the sign-in on its own page, which does not send you back here by itself.'
    + ' Open the page and sign in; when it ends, copy either the address you land on or the code it shows.',
    { url: buildAuthorizeUrl() },
  )
  for (;;) {
    const pasted = await context.prompt('Paste the callback URL, or the code the page shows.', 'secret', `${CALLBACK_URL}?code=...`)
    const code = extractCodeFromCallback(pasted)
    if (code === undefined) {
      context.notify('That was neither a callback URL with a code in it nor a bare code. Copy it once more.')
      continue
    }
    await context.commit(mapTokenResponse(await exchangeCode(code, context.signal)))
    return
  }
}

async function refresh(grant: OAuthGrant): Promise<OAuthGrant> {
  if (grant.refreshToken === undefined) throw new Error('The stored Cline sign-in has no refresh token. Sign in again.')
  const payload = record(await flowJson<unknown>(REFRESH_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: grant.refreshToken, grantType: 'refresh_token', clientType: CLIENT_TYPE }),
  }))
  const data = record(payload?.data) ?? payload ?? {}
  return mapRefreshResponse(grant, {
    accessToken: text(data.accessToken),
    refreshToken: text(data.refreshToken),
    expiresAt: data.expiresAt as string | number | undefined,
  })
}

/** Cline rejects a plain bearer: its WorkOS access token goes out `workos:` prefixed. */
export function workosToken(accessToken: string): string {
  const trimmed = accessToken.trim()
  return trimmed.startsWith('workos:') ? trimmed : `workos:${trimmed}`
}

function headers(grant: OAuthGrant): Record<string, string> {
  return { authorization: `Bearer ${workosToken(grant.accessToken)}` }
}

const flow: FlowDef = {
  id: 'cline',
  displayName: 'Cline',
  run,
  refresh,
  headers,
}

export default flow
