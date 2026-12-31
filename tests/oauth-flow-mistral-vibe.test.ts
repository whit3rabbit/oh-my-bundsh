/**
 * The Mistral Vibe subscription entry and its flow's pure helpers: the row states
 * what the page shows, the URL guards keep a hostile console answer from steering
 * the sign-in elsewhere, and the poll, exchange and whoami mappers sort every
 * answer the console can give. The network half runs only in a real attempt.
 */

import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { catalog } from '../packages/providers/src/catalog.ts'
import mistralVibeEntry, { mistralVibeEntry as namedEntry } from '../packages/providers/src/oauth/entries/mistral-vibe.ts'
import {
  CONSOLE_ORIGIN,
  PKCE_VERIFIER_BYTES,
  SIGN_IN_PAGE_PATH,
  SIGN_IN_URL,
  WHOAMI_URL,
  attemptBudgetMs,
  buildExchangeRequest,
  buildSignInRequest,
  interpretPoll,
  isTrustedPollUrl,
  isTrustedSignInPage,
  isUrlUnder,
  mapSignInResponse,
  mapTokenResponse,
  mapWhoami,
  mistralVibeFlow,
  planTypeOf,
} from '../packages/providers/src/oauth/flows/mistral-vibe.ts'

describe('the mistral-vibe catalog row', () => {
  test('is one row, exported once, and collides with no other provider', () => {
    expect(namedEntry).toBe(mistralVibeEntry)
    expect(mistralVibeEntry.provider).toBe('mistral-vibe')
    const others = catalog.filter(entry => entry !== mistralVibeEntry)
    expect(others.some(entry => entry.provider === 'mistral-vibe')).toBe(false)
    expect(others.some(entry => entry.displayName === mistralVibeEntry.displayName)).toBe(false)
  })

  test('carries the terms warning and the plugin flow', () => {
    const { oauth } = mistralVibeEntry
    expect(oauth?.kind).toBe('plugin')
    expect(oauth?.tosNote.length).toBeGreaterThan(60)
    expect(oauth?.tosNote).toMatch(/terms|forbid|refuse|restrict/u)
    expect(oauth?.tosNote).toContain('own account')
  })

  test('serves an OpenAI-compatible endpoint on Mistral\'s API host', () => {
    expect(mistralVibeEntry.group).toBe('hosted')
    expect(mistralVibeEntry.api).toBe('openai-completions')
    expect(mistralVibeEntry.baseURL).toBe('https://api.mistral.ai/v1')
    expect(mistralVibeEntry.keyURL).toStartWith('https://console.mistral.ai')
    expect(mistralVibeEntry.tags).toContain('hosted')
    expect(mistralVibeEntry.tags).toContain('unofficial')
    expect(mistralVibeEntry.keyless).toBeUndefined()
  })

  test('lists the registry models with positive windows and sound ids', () => {
    const models = mistralVibeEntry.oauth?.models ?? []
    expect(models.length).toBeGreaterThan(0)
    expect(models.length).toBeLessThanOrEqual(200)
    for (const model of models) {
      expect(model.id).toMatch(/^[A-Za-z0-9._:-]+$/u)
      expect(model.contextWindow).toBeGreaterThan(0)
    }
    expect(models.some(model => model.id === 'mistral-vibe-cli-latest')).toBe(true)
  })

  test('carries no spoofing headers of its own', () => {
    expect(mistralVibeEntry.headers).toBeUndefined()
  })
})

describe('the sign-in handshake helpers', () => {
  test('a 64-byte verifier and its S256 challenge start the sign-in', () => {
    const { verifier, challenge } = (() => {
      // The flow derives its pair from the flow kit; here only the shape is checked.
      const bytes = PKCE_VERIFIER_BYTES
      expect(bytes).toBe(64)
      const raw = Array.from({ length: bytes }, () => 'A').join('')
      return { verifier: raw, challenge: createHash('sha256').update(raw).digest('base64url') }
    })()
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))

    const request = buildSignInRequest('challenge-value')
    expect(request.url).toBe(`${CONSOLE_ORIGIN}/api/vibe/sign-in`)
    expect(request.method).toBe('POST')
    expect(request.body).toEqual({ code_challenge: 'challenge-value', code_challenge_method: 'S256' })
    expect(SIGN_IN_URL).toBe('https://console.mistral.ai/api/vibe/sign-in')
    expect(WHOAMI_URL).toBe('https://console.mistral.ai/api/vibe/whoami')
  })

  test('a started sign-in maps its process, page and poll URLs', () => {
    const attempt = mapSignInResponse({
      process_id: ' proc-1 ',
      sign_in_url: `${CONSOLE_ORIGIN}${SIGN_IN_PAGE_PATH}?attempt=proc-1`,
      poll_url: `${CONSOLE_ORIGIN}/api/vibe/sign-in/proc-1/poll`,
      expires_at: '2026-12-30T12:00:00Z',
    })
    expect(attempt).toEqual({
      processId: 'proc-1',
      signInUrl: `${CONSOLE_ORIGIN}${SIGN_IN_PAGE_PATH}?attempt=proc-1`,
      pollUrl: `${CONSOLE_ORIGIN}/api/vibe/sign-in/proc-1/poll`,
      expiresAt: '2026-12-30T12:00:00Z',
    })
    expect(mapSignInResponse({}).processId).toBe('')
    expect(mapSignInResponse({ process_id: 42 }).processId).toBe('')
  })

  test('the poll budget follows the console expiry and stays inside the cap', () => {
    const now = Date.now()
    expect(attemptBudgetMs(new Date(now + 3 * 60_000).toISOString(), now)).toBe(3 * 60_000)
    expect(attemptBudgetMs(new Date(now + 60 * 60_000).toISOString(), now)).toBe(15 * 60_000)
    expect(attemptBudgetMs('', now)).toBe(15 * 60_000)
    expect(attemptBudgetMs('not-a-date', now)).toBe(15 * 60_000)
    expect(attemptBudgetMs(new Date(now - 1).toISOString(), now)).toBe(3_000)
  })
})

describe('the console URL guards', () => {
  test('the sign-in page must be the console page, https, and on the console host', () => {
    expect(isTrustedSignInPage(`${CONSOLE_ORIGIN}${SIGN_IN_PAGE_PATH}`)).toBe(true)
    expect(isTrustedSignInPage(`${CONSOLE_ORIGIN}${SIGN_IN_PAGE_PATH}?attempt=1`)).toBe(true)
    for (const bad of [
      'http://console.mistral.ai/codestral/cli/authenticate',
      'https://evil.example/codestral/cli/authenticate',
      'https://console.mistral.ai@evil.example/codestral/cli/authenticate',
      'https://console.mistral.ai:8443/codestral/cli/authenticate',
      'https://console.mistral.ai/code/vibe',
      '',
      undefined,
      'not a url',
    ]) {
      expect(isTrustedSignInPage(bad), String(bad)).toBe(false)
    }
  })

  test('the poll URL must stay under the console API', () => {
    expect(isTrustedPollUrl(`${CONSOLE_ORIGIN}/api/vibe/sign-in/p/poll`)).toBe(true)
    expect(isUrlUnder(`${CONSOLE_ORIGIN}/api`, '/api')).toBe(true)
    for (const bad of [
      `${CONSOLE_ORIGIN}/codestral/cli/authenticate`,
      'https://evil.example/api/poll',
      'https://console.mistral.ai@evil.example/api/poll',
      'https://console.mistral.ai/apicide/poll',
    ]) {
      expect(isTrustedPollUrl(bad), String(bad)).toBe(false)
    }
  })
})

describe('the poll, exchange and whoami mappers', () => {
  test('pending keeps polling; completed hands over the exchange token', () => {
    expect(interpretPoll(200, { status: 'pending' })).toEqual({ state: 'pending' })
    expect(interpretPoll(200, {})).toEqual({ state: 'pending' })
    expect(interpretPoll(200, { status: 'completed', exchange_token: ' et ' })).toEqual({ state: 'completed', exchangeToken: 'et' })
  })

  test('expired, refused and broken sign-ins end the attempt with a reason', () => {
    expect(interpretPoll(410, {})).toEqual({ state: 'expired' })
    expect(interpretPoll(200, { status: 'expired' })).toEqual({ state: 'expired' })
    expect(interpretPoll(200, { status: 'denied' })).toEqual({ state: 'denied' })
    expect(interpretPoll(200, { status: 'error', message: 'workspace suspended' })).toEqual({ state: 'error', message: 'workspace suspended' })
    expect(interpretPoll(200, { status: 'error' })).toEqual({ state: 'error', message: '' })
    expect(interpretPoll(200, { status: 'completed' })).toEqual({ state: 'error', message: 'The sign-in completed without an exchange token. Start again.' })
    expect(interpretPoll(400, { status: 'puzzling' })).toEqual({ state: 'unknown', status: 400 })
    expect(interpretPoll(502, {})).toEqual({ state: 'pending' })
  })

  test('the exchange names the process and carries the verifier', () => {
    const exchange = buildExchangeRequest('proc/1 x', 'et', 'verifier-value')
    expect(exchange.url).toBe(`${CONSOLE_ORIGIN}/api/vibe/sign-in/proc%2F1%20x/exchange`)
    expect(exchange.body).toEqual({ exchange_token: 'et', code_verifier: 'verifier-value' })
  })

  test('the exchange yields the key, or the console words for a refusal', () => {
    expect(mapTokenResponse(200, { api_key: ' k-1 ' })).toEqual({ ok: true, apiKey: 'k-1' })
    expect(mapTokenResponse(403, { error_code: 9004 }).ok).toBe(false)
    expect(mapTokenResponse(403, { error_code: 9004 })).toEqual({
      ok: false,
      message: 'This Mistral workspace cannot issue a Vibe key. Sign in again and pick a Vibe plan workspace.',
    })
    expect(mapTokenResponse(400, { message: 'bad request' })).toEqual({ ok: false, message: 'bad request' })
    expect(mapTokenResponse(500, { detail: 'boom' })).toEqual({ ok: false, message: 'boom' })
    expect(mapTokenResponse(200, {})).toEqual({ ok: false, message: 'Mistral did not finish the sign-in (200).' })
  })

  test('whoami maps the plan and workspace, and junk is unknown', () => {
    expect(mapWhoami({ plan_type: 'Chat', plan_name: 'Vibe Pro', workspace_name: ' acme ' })).toEqual({
      planType: 'chat',
      planName: 'Vibe Pro',
      workspaceName: 'acme',
    })
    expect(mapWhoami({ plan_type: 'api' })).toEqual({ planType: 'api', planName: undefined, workspaceName: undefined })
    expect(mapWhoami({ plan_type: 'enterprise-xyz' })).toEqual({ planType: 'unknown', planName: undefined, workspaceName: undefined })
    expect(mapWhoami({})).toEqual({ planType: 'unknown', planName: undefined, workspaceName: undefined })
    expect(planTypeOf(null)).toBe('unknown')
    expect(planTypeOf('API')).toBe('api')
  })
})

describe('the flow definition', () => {
  test('binds to the provider, needs no refresh, and sends the key as the bearer', () => {
    expect(mistralVibeFlow.id).toBe('mistral-vibe')
    expect(mistralVibeFlow.displayName).toBe('Mistral Vibe')
    // The Vibe key is long-lived: Mistral hands out no refresh token for it.
    expect(mistralVibeFlow.refresh).toBeUndefined()

    const grant = { accessToken: 'vibe-key-value', account: 'acme' }
    expect(mistralVibeFlow.headers(grant)).toEqual({ authorization: 'Bearer vibe-key-value' })
    expect(Object.keys(mistralVibeFlow.headers(grant))).toEqual(['authorization'])
  })
})
