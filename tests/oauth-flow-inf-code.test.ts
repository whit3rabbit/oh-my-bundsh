/**
 * The InfCode (Token Infinity) subscription entry and its flow's pure helpers:
 * the row states what the page shows, the state guard keeps a hostile callback
 * from passing as this attempt, and the token, expiry and userinfo mappers sort
 * every answer the endpoints can give, including the JSON-only exchange and
 * refresh, and the JWT expiry the refresh answer leaves out. The network half
 * runs only in a real attempt.
 */

import { describe, expect, test } from 'bun:test'
import { catalog } from '../packages/providers/src/catalog.ts'
import infCodeEntry, { infCodeEntry as namedEntry } from '../packages/providers/src/oauth/entries/inf-code.ts'
import type { OAuthGrant } from '../packages/providers/src/oauth/types.ts'
import {
  AUTHORIZE_URL,
  CALLBACK_URL,
  CLIENT_ID,
  EXCHANGE_URL,
  INF_CODE_ORIGIN,
  LOOPBACK_PORT,
  REFRESH_URL,
  SCOPE,
  USERINFO_URL,
  accountOf,
  buildAuthorizeUrl,
  buildExchangeBody,
  buildRefreshBody,
  grantFromTokens,
  infCodeFlow,
  mapTokenResponse,
} from '../packages/providers/src/oauth/flows/inf-code.ts'
import { jwtExpiresIn } from '../packages/providers/src/oauth/flow-kit.ts'

/** A minimal JWT-shaped token: header, payload with `exp`, signature. */
function jwt(payload: Record<string, unknown>): string {
  const encode = (part: Record<string, unknown>): string => Buffer.from(JSON.stringify(part)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.${Buffer.from('sig').toString('base64url')}`
}

describe('the inf-code catalog row', () => {
  test('is one row, exported once, and collides with no other provider', () => {
    expect(namedEntry).toBe(infCodeEntry)
    expect(infCodeEntry.provider).toBe('inf-code')
    const others = catalog.filter(entry => entry !== infCodeEntry)
    expect(others.some(entry => entry.provider === 'inf-code')).toBe(false)
    expect(others.some(entry => entry.displayName === infCodeEntry.displayName)).toBe(false)
  })

  test('carries the terms warning and the plugin flow', () => {
    const { oauth } = infCodeEntry
    expect(oauth?.kind).toBe('plugin')
    expect(oauth?.tosNote.length).toBeGreaterThan(60)
    expect(oauth?.tosNote).toMatch(/terms|forbid|refuse|restrict/u)
    expect(oauth?.tosNote).toContain('own account')
    // InfCode hands out no credential a user holds elsewhere, so there is no paste path.
    expect(oauth?.importHint).toBeUndefined()
  })

  test('serves an OpenAI-compatible endpoint on Token Infinity\'s host', () => {
    expect(infCodeEntry.group).toBe('hosted')
    expect(infCodeEntry.api).toBe('openai-completions')
    // The engine appends `/chat/completions`, which lands on the verified endpoint.
    expect(infCodeEntry.baseURL).toBe('https://www.tokensinfinity.com/acode/v1')
    expect(infCodeEntry.baseURL).not.toMatch(/\/$|\/chat\/completions$/u)
    expect(infCodeEntry.keyURL).toStartWith('https://')
    expect(infCodeEntry.website).toStartWith('https://')
    expect(infCodeEntry.tags).toContain('hosted')
    expect(infCodeEntry.tags).toContain('unofficial')
    expect(infCodeEntry.keyless).toBeUndefined()
  })

  test('lists the registry models with positive windows and sound ids', () => {
    const models = infCodeEntry.oauth?.models ?? []
    expect(models.length).toBeGreaterThan(0)
    expect(models.length).toBeLessThanOrEqual(200)
    for (const model of models) {
      expect(model.id).toMatch(/^[A-Za-z0-9._:-]+$/u)
      expect(model.contextWindow).toBeGreaterThan(0)
      if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
    }
    expect(models.some(model => model.id === 'deepseek-v4-pro')).toBe(true)
    expect(models.some(model => model.id === 'glm-5.2')).toBe(true)
    expect(models.some(model => model.id === 'qwen3.8-max')).toBe(true)
  })

  test('carries no spoofing headers of its own', () => {
    expect(infCodeEntry.headers).toBeUndefined()
  })
})

describe('the sign-in handshake helpers', () => {
  test('every endpoint lives on Token Infinity\'s host, and the callback is the registered loopback', () => {
    expect(AUTHORIZE_URL).toBe('https://www.tokensinfinity.com/infcode/login')
    expect(EXCHANGE_URL).toBe('https://www.tokensinfinity.com/acode/v1/login_by_authcode')
    expect(USERINFO_URL).toBe('https://www.tokensinfinity.com/acode/v1/userinfo')
    expect(REFRESH_URL).toBe('https://www.tokensinfinity.com/acode/v1/refresh_token')
    expect(INF_CODE_ORIGIN).toBe('https://www.tokensinfinity.com')
    expect(LOOPBACK_PORT).toBe(56_124)
    expect(CALLBACK_URL).toBe('http://127.0.0.1:56124/callback')
    expect(CLIENT_ID).toBe('infcode')
    expect(SCOPE).toBe('profile')
  })

  test('the authorize URL is the extension\'s own query, with this attempt\'s state', () => {
    const url = buildAuthorizeUrl('s3cret')
    expect(url).toBe('https://www.tokensinfinity.com/infcode/login?loginType=&type=editor'
      + `&redirect=${encodeURIComponent(CALLBACK_URL)}&scope=profile&state=s3cret&client_id=infcode`)
    expect(buildAuthorizeUrl('s3cret').startsWith(AUTHORIZE_URL)).toBe(true)
    expect(buildAuthorizeUrl('s3cret', 'http://127.0.0.1:1/callback'))
      .toContain(`redirect=${encodeURIComponent('http://127.0.0.1:1/callback')}`)
  })

  test('the exchange and refresh bodies are bare JSON, the shape the endpoints take', () => {
    expect(buildExchangeBody('the-code')).toEqual({ code: 'the-code' })
    expect(buildRefreshBody('the-refresh-token')).toEqual({ refresh_token: 'the-refresh-token', rotate_refresh: true })
  })
})

describe('the token, expiry and userinfo mappers', () => {
  test('an exchange answer maps to tokens, and junk fields are dropped', () => {
    expect(mapTokenResponse({ access_token: ' at ', refresh_token: ' rt ', expires_in: 3600, token_type: 'Bearer', scope: 'profile' })).toEqual({
      accessToken: 'at',
      refreshToken: 'rt',
      expiresIn: 3600,
    })
    expect(mapTokenResponse({ access_token: 'at' })).toEqual({ accessToken: 'at' })
    expect(mapTokenResponse({ access_token: 'at', expires_in: 'not-a-number' })).toEqual({ accessToken: 'at' })
    expect(mapTokenResponse({ access_token: 'at', refresh_token: '' })).toEqual({ accessToken: 'at' })
    expect(mapTokenResponse({ access_token: 'at', expires_in: 0 })).toEqual({ accessToken: 'at' })
  })

  test('an answer without an access token is a failure that names the reason', () => {
    expect(() => mapTokenResponse({})).toThrow('InfCode sent no access token')
    expect(() => mapTokenResponse({ error_description: 'bad code' })).toThrow('bad code')
    expect(() => mapTokenResponse({ access_token: 42 })).toThrow()
  })

  test('the expiry comes from the JWT exp claim when the answer says nothing', () => {
    const nowMs = 1_000_000
    expect(jwtExpiresIn(jwt({ exp: 1120 }), nowMs)).toBe(120)
    expect(jwtExpiresIn(jwt({ exp: 1000 }), nowMs)).toBeUndefined()
    expect(jwtExpiresIn(jwt({ exp: 999 }), nowMs)).toBeUndefined()
    expect(jwtExpiresIn(jwt({}), nowMs)).toBeUndefined()
    expect(jwtExpiresIn('not-a-jwt', nowMs)).toBeUndefined()
    expect(jwtExpiresIn('a.b', nowMs)).toBeUndefined()
    expect(jwtExpiresIn('a.!!not-base64url!!.c', nowMs)).toBeUndefined()
  })

  test('a fresh grant takes its expiry from expiresIn, then the JWT, and never from the previous one', () => {
    const before = Date.now()
    const fromExpiresIn = grantFromTokens({ accessToken: 'a', expiresIn: 1800 }, 'user@example.com')
    expect(fromExpiresIn.expiresAt!).toBeGreaterThanOrEqual(before + 1800 * 1000)
    expect(fromExpiresIn.expiresAt!).toBeLessThan(before + 1800 * 1000 + 2000)

    const fromJwt = grantFromTokens({ accessToken: jwt({ exp: Math.floor(before / 1000) + 900 }) }, undefined)
    expect(fromJwt.expiresAt!).toBeGreaterThanOrEqual(before + 900 * 1000 - 1000)
    expect(fromJwt.expiresAt!).toBeLessThan(before + 900 * 1000 + 2000)

    const previous: OAuthGrant = {
      accessToken: 'old', refreshToken: 'kept', expiresAt: 123_456, account: 'kept-account', plan: 'kept-plan',
    }
    const silent = grantFromTokens({ accessToken: 'plain-token' }, undefined, previous)
    // The old expiry has passed. Keeping it would renew the token for every message.
    expect(silent).toEqual({ accessToken: 'plain-token', refreshToken: 'kept', expiresAt: expect.any(Number), account: 'kept-account', plan: 'kept-plan' })
    expect(silent.expiresAt).toBeGreaterThan(Date.now())

    // A refresh answer with both tokens replaces them and keeps the account.
    const renewed = grantFromTokens({ accessToken: 'new', refreshToken: 'rotated' }, undefined, previous)
    expect(renewed.refreshToken).toBe('rotated')
    expect(renewed.account).toBe('kept-account')
  })

  test('a grant without a name stays nameless, and a first sign-in holds no plan', () => {
    const grant = grantFromTokens({ accessToken: 'a' }, undefined)
    expect(Object.keys(grant)).toEqual(['accessToken'])

    const first = grantFromTokens({ accessToken: 'a', refreshToken: 'r' }, 'user@example.com')
    expect(first.plan).toBeUndefined()
    expect(first.account).toBe('user@example.com')
  })

  test('userinfo names the account: profile name, then email, then username', () => {
    expect(accountOf({ name: 'Ada', email: 'ada@example.com' })).toBe('Ada')
    expect(accountOf({ displayName: 'Ada L', email: 'ada@example.com' })).toBe('Ada L')
    expect(accountOf({ email: 'ada@example.com' })).toBe('ada@example.com')
    expect(accountOf({ username: 'ada' })).toBe('ada')
    expect(accountOf({ email: ' ', username: ' ada ' })).toBe('ada')
    expect(accountOf({ email: '', username: '' })).toBeUndefined()
    expect(accountOf({})).toBeUndefined()
    expect(accountOf({ name: 42 })).toBeUndefined()
  })
})

describe('the flow definition', () => {
  test('binds to the provider, renews with the rotating refresh, and sends only the bearer', () => {
    expect(infCodeFlow.id).toBe('inf-code')
    expect(infCodeFlow.displayName).toBe('InfCode')
    // The refresh token rotates, so a renewal is part of the flow, not an option.
    expect(typeof infCodeFlow.refresh).toBe('function')
    // No documented user-held credential exists, so there is no import.
    expect(infCodeFlow.import).toBeUndefined()

    const grant = { accessToken: 'inf-token', account: 'user@example.com' }
    expect(infCodeFlow.headers(grant)).toEqual({ authorization: 'Bearer inf-token' })
    expect(Object.keys(infCodeFlow.headers(grant))).toEqual(['authorization'])
  })
})
