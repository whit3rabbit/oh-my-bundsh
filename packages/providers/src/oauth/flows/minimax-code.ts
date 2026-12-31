/**
 * MiniMax Coding Plan: the device sign-in of MiniMax's own coding tools, and
 * the headers one request to their managed gateway needs.
 *
 * The sign-in is RFC 8628 with S256 PKCE against MiniMax's account service:
 * the user approves a code in the browser, and bundsh polls the token endpoint
 * until the grant comes back. A pending device code arrives as a 400 with a
 * JSON body, so the body of an answer decides what happens, not its status.
 *
 * The account host follows the region: the global service lives on
 * account.minimax.io, the Chinese one on account.minimax.cn.
 * `MINIMAX_CODE_REGION` picks it (`cn` for China). The chosen region rides the
 * grant, so a refresh goes back to the host that issued the token.
 *
 * Only MiniMax's own hosts are contacted, and only while an attempt or a
 * renewal runs. The grant never reaches a notice, a log, or a route.
 */

import { flowFetch, flowJson, oauthErrorMessage, pause, pkcePair, pollUntil, postForm, SignInRefused } from '../flow-kit.ts'
import type { FlowContext, OAuthGrant } from '../types.ts'
import type { FlowDef } from './index.ts'

/**
 * The public PKCE client id of the MiniMax Code CLI. It is a client identity,
 * not a secret: native OAuth clients are public by design. Ported from
 * OmniRoute (`open-sse/utils/publicCreds.ts`, key `minimax_id`), which notes
 * it is also the name of the profile directory the CLI keeps its credential in.
 */
const CLIENT_ID = 'mcode-public'

/** Scope and audience the MiniMax Code agent asks for (OmniRoute's `open-sse/config/minimaxCode.ts`). */
const SCOPE = 'agent.default'
const AUDIENCE = 'agent-backend'

/** The RFC 8628 device grant, spelled the way the token endpoint expects it. */
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

const CHALLENGE_METHOD = 'S256'

/** The API version of the Anthropic Messages contract the gateway was built against. */
const ANTHROPIC_VERSION = '2023-06-01'

/** The account host of each region; an unknown region falls back to the global one. */
const ACCOUNT_BASES = {
  en: 'https://account.minimax.io',
  cn: 'https://account.minimax.cn',
} as const

const DEFAULT_REGION = 'en'

/** The grant this flow stores: the shared shape plus the region the token came from. */
export interface MiniMaxGrant extends OAuthGrant {
  /** Region key the account host was chosen by. Nothing but this flow reads it. */
  region?: string
}

type DeviceCodeResponse = {
  device_code?: unknown
  user_code?: unknown
  verification_uri?: unknown
  verification_uri_complete?: unknown
  expires_in?: unknown
  interval?: unknown
  error?: unknown
  error_description?: unknown
}

/** Normalize a `MINIMAX_CODE_REGION` value to its key; an unset one is the global service. */
export function normalizeRegion(region?: string | null): string {
  const key = (region ?? '').trim().toLowerCase()
  return key === '' ? DEFAULT_REGION : key
}

/** The account host of a region. */
export function accountBase(region?: string | null): string {
  return ACCOUNT_BASES[normalizeRegion(region) as keyof typeof ACCOUNT_BASES] ?? ACCOUNT_BASES.en
}

/** The form the device-authorization endpoint takes: the client, its scope and audience, and the PKCE challenge. */
export function buildDeviceAuthRequest(codeChallenge: string): Record<string, string> {
  return {
    client_id: CLIENT_ID,
    scope: SCOPE,
    audience: AUDIENCE,
    code_challenge: codeChallenge,
    code_challenge_method: CHALLENGE_METHOD,
  }
}

/** The form the token endpoint takes while the device code is pending. */
export function buildTokenPollRequest(deviceCode: string, codeVerifier: string): Record<string, string> {
  return {
    grant_type: DEVICE_GRANT,
    device_code: deviceCode,
    client_id: CLIENT_ID,
    code_verifier: codeVerifier,
  }
}

/** The refresh grant, the same fields OmniRoute's token refresh sends. */
export function buildRefreshRequest(refreshToken: string): Record<string, string> {
  return {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
    scope: SCOPE,
    audience: AUDIENCE,
  }
}

/** What one answer of the token endpoint means for the poll. */
export type PollOutcome = 'done' | 'pending' | 'slow-down' | 'refused'

/** Read one poll answer. A pending device code is a 400 with a body, so the body decides. */
export function pollOutcome(body: Record<string, unknown>): PollOutcome {
  const token = body.access_token
  if (typeof token === 'string' && token.length > 0) return 'done'
  if (body.error === 'authorization_pending') return 'pending'
  if (body.error === 'slow_down') return 'slow-down'
  // A busy gateway answers with a page or an empty body. Only a named error is a refusal.
  return typeof body.error === 'string' && body.error !== '' ? 'refused' : 'pending'
}

/**
 * The grant one token answer holds. The account endpoint reports no account
 * identity and no plan, so neither is invented here. `expires_in` falls back
 * to the hour OmniRoute observed for answers that omit it.
 */
export function mapTokenResponse(
  body: Record<string, unknown>,
  options: { previous?: OAuthGrant; region?: string } = {},
): MiniMaxGrant {
  const token = body.access_token
  const accessToken = typeof token === 'string' && token.length > 0 ? token : undefined
  if (accessToken === undefined) {
    throw new Error(`MiniMax sent no access token: ${oauthErrorMessage(body, 'the answer held none')}`)
  }
  const fresh = body.refresh_token
  const refreshToken = typeof fresh === 'string' && fresh.length > 0 ? fresh : options.previous?.refreshToken
  const expiresIn = Number(body.expires_in)
  return {
    accessToken,
    ...(refreshToken !== undefined ? { refreshToken } : {}),
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3_600) * 1000,
    ...(options.region !== undefined ? { region: options.region } : {}),
  }
}

/** The grant a refresh leaves behind: the new tokens, the old account and plan. */
export function renewGrant(previous: OAuthGrant, body: Record<string, unknown>): MiniMaxGrant {
  const renewed = mapTokenResponse(body, { previous, region: (previous as MiniMaxGrant).region })
  return {
    ...renewed,
    ...(previous.account !== undefined ? { account: previous.account } : {}),
    ...(previous.plan !== undefined ? { plan: previous.plan } : {}),
  }
}

/** One form POST whose answer is read as JSON whatever the status says. */
async function postFormLoose(url: string, body: Record<string, string>, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await flowFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
    signal,
  })
  const text = await response.text()
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/** A positive whole number of seconds from an endpoint field, or the fallback. */
function seconds(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

async function run(context: FlowContext): Promise<void> {
  const { verifier, challenge } = pkcePair()
  const region = normalizeRegion(process.env.MINIMAX_CODE_REGION)
  const base = accountBase(region)

  const device = await flowJson<DeviceCodeResponse>(`${base}/oauth2/device/code`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(buildDeviceAuthRequest(challenge)).toString(),
    signal: context.signal,
  })
  const deviceCode = typeof device.device_code === 'string' ? device.device_code : ''
  const userCode = typeof device.user_code === 'string' ? device.user_code : ''
  if (deviceCode === '' || userCode === '') {
    throw new Error(`MiniMax did not start the sign-in: ${oauthErrorMessage(device, 'the account endpoint named no device code')}`)
  }

  // The complete page carries the code already; the plain one needs it typed.
  const complete = typeof device.verification_uri_complete === 'string' ? device.verification_uri_complete : ''
  const plain = typeof device.verification_uri === 'string' ? device.verification_uri : ''
  const page = complete !== '' ? complete : plain
  context.notify(
    page === ''
      ? `MiniMax's sign-in page shows the code ${userCode}; approve it there, and bundsh continues as soon as MiniMax confirms it.`
      : 'Open MiniMax\'s page, check the code, and approve the sign-in. bundsh continues as soon as MiniMax confirms it.',
    page === '' ? undefined : { url: page, code: userCode },
  )

  const intervalMs = seconds(device.interval, 5) * 1000
  const timeoutMs = seconds(device.expires_in, 300) * 1000
  // Each slow_down adds five seconds, as RFC 8628 asks. The wait sits inside
  // the step, because the poll loop's own interval is fixed for the attempt.
  let slowDownMs = 0
  const grant = await pollUntil(async () => {
    if (slowDownMs > 0) await pause(slowDownMs, context.signal)
    const body = await postFormLoose(`${base}/oauth2/token`, buildTokenPollRequest(deviceCode, verifier), context.signal)
    const outcome = pollOutcome(body)
    if (outcome === 'done') return mapTokenResponse(body, { region })
    if (outcome === 'pending') return undefined
    if (outcome === 'slow-down') {
      slowDownMs += 5_000
      return undefined
    }
    throw new SignInRefused(`MiniMax refused the sign-in: ${oauthErrorMessage(body, 'no reason was given')}`)
  }, { signal: context.signal, intervalMs, timeoutMs })

  await context.commit(grant)
}

async function refresh(grant: OAuthGrant): Promise<OAuthGrant> {
  const previous = grant as MiniMaxGrant
  if (previous.refreshToken === undefined) return grant
  const base = accountBase(previous.region ?? process.env.MINIMAX_CODE_REGION)
  const body = await postForm<Record<string, unknown>>(`${base}/oauth2/token`, buildRefreshRequest(previous.refreshToken))
  return renewGrant(previous, body)
}

function headers(grant: OAuthGrant): Record<string, string> {
  return {
    authorization: `Bearer ${grant.accessToken}`,
    'anthropic-version': ANTHROPIC_VERSION,
  }
}

const flow: FlowDef = {
  id: 'minimax-code',
  displayName: 'MiniMax',
  run,
  refresh,
  // A refresh token copied out of MiniMax Code's own profile becomes a grant by
  // being exchanged once: MiniMax accepts it or refuses it, and a refusal
  // stores nothing.
  async import(value: string): Promise<OAuthGrant> {
    const refreshToken = value.trim()
    if (!/^[A-Za-z0-9._~+/=-]{16,512}$/u.test(refreshToken)) {
      throw new Error('That does not look like a MiniMax refresh token. Paste the token itself.')
    }
    const base = accountBase(process.env.MINIMAX_CODE_REGION)
    let body: Record<string, unknown>
    try {
      body = await postForm<Record<string, unknown>>(`${base}/oauth2/token`, buildRefreshRequest(refreshToken))
    } catch {
      throw new Error('MiniMax did not accept that token, or the account host did not answer. Nothing was stored.')
    }
    if (typeof body.access_token !== 'string' || body.access_token === '') {
      throw new Error(oauthErrorMessage(body, 'MiniMax refused that token. Nothing was stored.'))
    }
    return renewGrant({ accessToken: '', refreshToken }, body)
  },
  headers,
}

export { flow as minimaxCodeFlow }
export default flow
