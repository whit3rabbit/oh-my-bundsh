/**
 * The Openference subscription entry and its flow's pure helpers: the row
 * states what the page shows, the callback reader refuses a state that does
 * not match or a provider error, the token mapper sorts every answer the
 * endpoint can give, and the id_token decoder stays quiet on junk. The network
 * half, the loopback listener, the exchange, the renewal, runs only in a
 * real attempt.
 */

import { describe, expect, test } from 'bun:test'
import { catalog } from '../packages/providers/src/catalog.ts'
import openferenceEntry, { openferenceEntry as namedEntry } from '../packages/providers/src/oauth/entries/openference.ts'
import {
  AUTHORIZE_URL,
  AUTH_ORIGIN,
  CLIENT_ID,
  REDIRECT_URI,
  SCOPE,
  TOKEN_URL,
  USERINFO_URL,
  accountFor,
  buildAuthUrl,
  buildExchangeRequest,
  buildRefreshRequest,
  idTokenIdentity,
  mapTokenResponse,
  openferenceFlow,
  readCallback,
} from '../packages/providers/src/oauth/flows/openference.ts'

describe('the openference catalog row', () => {
  test('is one row, exported once, and collides with no other provider', () => {
    expect(namedEntry).toBe(openferenceEntry)
    expect(openferenceEntry.provider).toBe('openference')
    const others = catalog.filter(entry => entry !== openferenceEntry)
    expect(others.some(entry => entry.provider === 'openference')).toBe(false)
    // The gateway's API-key row is a different provider; neither name nor id may blur into it.
    expect(others.some(entry => entry.provider === 'openference-api')).toBe(true)
    expect(others.some(entry => entry.displayName === openferenceEntry.displayName)).toBe(false)
  })

  test('carries the terms warning and the plugin flow', () => {
    const { oauth } = openferenceEntry
    expect(oauth?.kind).toBe('plugin')
    expect(oauth?.tosNote.length).toBeGreaterThan(60)
    expect(oauth?.tosNote).toMatch(/terms|forbid|refuse|restrict/u)
    expect(oauth?.tosNote).toContain('own account')
  })

  test('serves an OpenAI-compatible endpoint on Openference\'s API host', () => {
    expect(openferenceEntry.group).toBe('hosted')
    expect(openferenceEntry.api).toBe('openai-completions')
    expect(openferenceEntry.baseURL).toBe('https://api.openference.com/v1')
    expect(openferenceEntry.keyURL).toStartWith('https://openference.com')
    expect(openferenceEntry.website).toBe('https://openference.com')
    expect(openferenceEntry.tags).toContain('hosted')
    expect(openferenceEntry.tags).toContain('unofficial')
    expect(openferenceEntry.keyless).toBeUndefined()
  })

  test('lists live-verified models with sound ids and positive windows', () => {
    const models = openferenceEntry.oauth?.models ?? []
    expect(models.length).toBeGreaterThan(0)
    expect(models.length).toBeLessThanOrEqual(200)
    for (const model of models) {
      expect(model.id).toMatch(/^[A-Za-z0-9._:/-]+$/u)
      if (model.contextWindow !== undefined) expect(model.contextWindow).toBeGreaterThan(0)
      if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
    }
    expect(models.some(model => model.id === 'GLM-5.4')).toBe(true)
  })

  test('carries no spoofing headers and no pasted-credential offer', () => {
    expect(openferenceEntry.headers).toBeUndefined()
    // No documented verification exists for a pasted key (the model list is
    // public), so the entry must not advertise an import either.
    expect(openferenceEntry.oauth?.importHint).toBeUndefined()
  })
})

describe('the authorize URL and the callback', () => {
  test('the authorize URL is the S256 PKCE question on Openference\'s own page', () => {
    const url = new URL(buildAuthUrl('challenge-value', 'state-value'))
    expect(url.origin).toBe(AUTH_ORIGIN)
    expect(url.pathname).toBe('/app/oauth/authorize')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID)
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT_URI)
    expect(url.searchParams.get('scope')).toBe(SCOPE)
    expect(SCOPE).toContain('offline_access')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-value')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toBe('state-value')
    expect(AUTHORIZE_URL).toBe('https://openference.com/app/oauth/authorize')
    expect(TOKEN_URL).toBe('https://openference.com/oauth/token')
    expect(USERINFO_URL).toBe('https://openference.com/oauth/userinfo')
    expect(REDIRECT_URI).toBe('http://127.0.0.1:56123/callback')
  })

  test('a callback with the right state hands over its code', () => {
    const query = new URLSearchParams('code=abc-123&state=state-value')
    expect(readCallback(query, 'state-value')).toEqual({ code: 'abc-123' })
    // Whitespace around the code is the browser's to make; it is trimmed.
    expect(readCallback(new URLSearchParams('code= abc &state=s'), 's')).toEqual({ code: 'abc' })
  })

  test('a provider error, a foreign state, or no code ends the attempt', () => {
    expect(() => readCallback(new URLSearchParams('error=access_denied&error_description=nope'), 's'))
      .toThrow('Openference refused the sign-in: nope')
    expect(() => readCallback(new URLSearchParams('error=server_error'), 's'))
      .toThrow('Openference refused the sign-in: server_error')
    expect(() => readCallback(new URLSearchParams('code=x&state=other'), 's'))
      .toThrow('wrong attempt')
    expect(() => readCallback(new URLSearchParams('state=s'), 's'))
      .toThrow('without a sign-in code')
    expect(() => readCallback(new URLSearchParams('code= &state=s'), 's'))
      .toThrow('without a sign-in code')
  })
})

describe('the token mappers', () => {
  test('the exchange repeats the redirect and carries the verifier', () => {
    const exchange = buildExchangeRequest('the-code', 'the-verifier')
    expect(exchange.url).toBe('https://openference.com/oauth/token')
    expect(exchange.body).toEqual({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      code: 'the-code',
      redirect_uri: REDIRECT_URI,
      code_verifier: 'the-verifier',
    })
  })

  test('the renewal names only the grant and the client', () => {
    expect(buildRefreshRequest('oar_1')).toEqual({
      url: 'https://openference.com/oauth/token',
      body: { grant_type: 'refresh_token', refresh_token: 'oar_1', client_id: CLIENT_ID },
    })
  })

  test('a token answer maps to a grant with an absolute expiry', () => {
    const now = 1_000_000
    expect(mapTokenResponse({ access_token: ' jwt ', refresh_token: 'oar_1', expires_in: 3600 }, now)).toEqual({
      accessToken: 'jwt',
      refreshToken: 'oar_1',
      expiresAt: now + 3_600_000,
    })
    expect(mapTokenResponse({ access_token: 'jwt' }, now)).toEqual({ accessToken: 'jwt' })
    expect(mapTokenResponse({ access_token: 'jwt', expires_in: 0 }, now)).toEqual({ accessToken: 'jwt' })
    expect(mapTokenResponse({ access_token: 'jwt', expires_in: 'soon' }, now)).toEqual({ accessToken: 'jwt' })
  })

  test('an answer without an access token is no grant', () => {
    expect(() => mapTokenResponse({})).toThrow('without an access token')
    expect(() => mapTokenResponse({ access_token: '   ' })).toThrow('without an access token')
    expect(() => mapTokenResponse({ access_token: 42 })).toThrow('without an access token')
  })

  test('an id_token yields its identity, and junk stays quiet', () => {
    const payload = Buffer.from(JSON.stringify({ email: ' user@x.io ', preferred_username: 'u', name: ' User ' })).toString('base64url')
    const header = Buffer.from('{"alg":"ES256"}').toString('base64url')
    const identity = idTokenIdentity(`${header}.${payload}.sig`)
    expect(identity).toEqual({ email: 'user@x.io', name: 'User' })

    expect(idTokenIdentity(`${header}.${Buffer.from(JSON.stringify({ preferred_username: 'u' })).toString('base64url')}.sig`))
      .toEqual({ email: 'u' })
    expect(idTokenIdentity(`${header}.${Buffer.from(JSON.stringify({ name: 'N' })).toString('base64url')}.sig`))
      .toEqual({ name: 'N' })
    expect(idTokenIdentity(`${header}.${Buffer.from('not json').toString('base64url')}.sig`)).toEqual({})
    expect(idTokenIdentity('two.parts')).toEqual({})
    expect(idTokenIdentity(42)).toEqual({})
    expect(idTokenIdentity(undefined)).toEqual({})
  })

  test('the account prefers the id_token, then the userinfo answer', () => {
    expect(accountFor({ email: 'a@x.io' }, { email: 'b@x.io' })).toBe('a@x.io')
    expect(accountFor({ name: 'N' }, { email: ' b@x.io ' })).toBe('b@x.io')
    expect(accountFor({ name: 'N' }, { preferred_username: ' u ' })).toBe('u')
    expect(accountFor({ name: 'N' }, { email: 42 })).toBeUndefined()
    expect(accountFor({}, undefined)).toBeUndefined()
    expect(accountFor({}, {})).toBeUndefined()
  })
})

describe('the flow definition', () => {
  test('binds to the provider, renews, and sends only the bearer header', () => {
    expect(openferenceFlow.id).toBe('openference')
    expect(openferenceFlow.displayName).toBe('Openference')
    expect(typeof openferenceFlow.refresh).toBe('function')

    const grant = { accessToken: 'jwt-value' }
    expect(openferenceFlow.headers(grant)).toEqual({ authorization: 'Bearer jwt-value' })
    expect(Object.keys(openferenceFlow.headers(grant))).toEqual(['authorization'])
  })
})
