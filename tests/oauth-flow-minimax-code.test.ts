/**
 * The MiniMax Coding Plan subscription: its catalog row stays unique and says
 * what signing in means, the device sign-in's requests carry the public client
 * and its PKCE challenge, token answers become grants, a refresh keeps the old
 * account and plan, and one request to the gateway carries the bearer token.
 *
 * Nothing here contacts MiniMax; the live endpoint is `bun scripts/check-providers.ts minimax-code`.
 */

import { describe, expect, test } from 'bun:test'
import { catalog } from '../packages/providers/src/catalog.ts'
import { omniRouteProviders } from '../packages/providers/src/omniroute.generated.ts'
import entry, { minimaxCodeEntry } from '../packages/providers/src/oauth/entries/minimax-code.ts'
import flow, {
  accountBase,
  buildDeviceAuthRequest,
  buildRefreshRequest,
  buildTokenPollRequest,
  mapTokenResponse,
  pollOutcome,
  renewGrant,
} from '../packages/providers/src/oauth/flows/minimax-code.ts'
import type { OAuthGrant } from '../packages/providers/src/oauth/types.ts'

describe('the minimax-code entry', () => {
  test('it is the row it says it is, and neither default export is a copy', () => {
    expect(entry).toBe(minimaxCodeEntry)
    expect(entry.provider).toBe('minimax-code')
    expect(entry.oauth?.kind).toBe('plugin')
    expect(entry.keyless).toBeUndefined()
  })

  test('its id and display name do not collide with the rest of the catalog', () => {
    const rows = catalog.filter(row => row.provider !== entry.provider)
    expect(rows.some(row => row.provider === entry.provider)).toBe(false)
    expect(rows.some(row => row.displayName === entry.displayName)).toBe(false)
    expect(omniRouteProviders.some(row => row.provider === entry.provider)).toBe(false)
  })

  test('it speaks the Anthropic Messages contract at the managed gateway', () => {
    expect(entry.group).toBe('hosted')
    expect(entry.api).toBe('anthropic-messages')
    expect(entry.baseURL).toBe('https://agent.minimax.io/mavis/api/v1/llm')
    expect(entry.baseURL + '/v1/messages').toBe('https://agent.minimax.io/mavis/api/v1/llm/v1/messages')
    expect(entry.tags).toContain('unofficial')
    expect(entry.tags).toContain('hosted')
  })

  test('its terms note says what signing in means', () => {
    const note = entry.oauth?.tosNote ?? ''
    expect(note.length).toBeGreaterThan(60)
    expect(note).toMatch(/terms|forbid|refuse|restrict/u)
    expect(note).toContain('MiniMax')
  })

  test('its models are the ones the MiniMax Code product lists', () => {
    const models = entry.oauth?.models ?? []
    expect(models.map(model => model.id)).toEqual(['MiniMax-M3.1-Flash', 'MiniMax-M3'])
    for (const model of models) {
      expect(model.id).toMatch(/^[A-Za-z0-9._:-]+$/u)
      expect(model.contextWindow).toBeGreaterThan(0)
      if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
      expect(model.input).toEqual(['text', 'image'])
    }
  })
})

describe('the minimax-code device sign-in', () => {
  test('the flow is bound to its provider id', () => {
    expect(flow.id).toBe('minimax-code')
    expect(flow.displayName).toBe('MiniMax')
  })

  test('the device request carries the public client, its scope and the challenge', () => {
    expect(buildDeviceAuthRequest('challenge-abc')).toEqual({
      client_id: 'mcode-public',
      scope: 'agent.default',
      audience: 'agent-backend',
      code_challenge: 'challenge-abc',
      code_challenge_method: 'S256',
    })
  })

  test('the poll form names the device grant and carries the verifier', () => {
    expect(buildTokenPollRequest('device-1', 'verifier-1')).toEqual({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: 'device-1',
      client_id: 'mcode-public',
      code_verifier: 'verifier-1',
    })
  })

  test('the account host follows the region', () => {
    expect(accountBase('en')).toBe('https://account.minimax.io')
    expect(accountBase(' cn ')).toBe('https://account.minimax.cn')
    expect(accountBase(undefined)).toBe('https://account.minimax.io')
    expect(accountBase('jp')).toBe('https://account.minimax.io')
  })
})

describe('minimax-code token answers', () => {
  test('a token answer becomes a grant, with an hour as the fallback expiry', () => {
    const before = Date.now()
    const grant = mapTokenResponse({ access_token: 'at', refresh_token: 'rt', expires_in: 3600 }, { region: 'en' })
    expect(grant.accessToken).toBe('at')
    expect(grant.refreshToken).toBe('rt')
    expect(grant.expiresAt).toBeGreaterThanOrEqual(before + 3_599_000)
    expect(grant.expiresAt).toBeLessThanOrEqual(Date.now() + 3_601_000)
    expect(grant.region).toBe('en')
    // The account endpoint reports no identity and no plan; none is invented.
    expect(grant.account).toBeUndefined()
    expect(grant.plan).toBeUndefined()
  })

  test('an answer without a token refuses with the endpoint\'s words', () => {
    expect(() => mapTokenResponse({ error: 'access_denied', error_description: 'the user said no' }))
      .toThrow('the user said no')
  })

  test('the poll answer\'s body decides what happens next', () => {
    expect(pollOutcome({ access_token: 'at' })).toBe('done')
    expect(pollOutcome({ error: 'authorization_pending' })).toBe('pending')
    expect(pollOutcome({ error: 'slow_down' })).toBe('slow-down')
    expect(pollOutcome({ error: 'expired_token' })).toBe('refused')
    // A busy gateway sends an empty body or a page.
    expect(pollOutcome({})).toBe('pending')
  })
})

describe('the minimax-code refresh', () => {
  test('its form is the refresh grant for the same client', () => {
    expect(buildRefreshRequest('refresh-1')).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'refresh-1',
      client_id: 'mcode-public',
      scope: 'agent.default',
      audience: 'agent-backend',
    })
  })

  test('a refresh keeps the account, the plan, the region and the previous refresh token', () => {
    const previous = {
      accessToken: 'old',
      refreshToken: 'rt-old',
      account: 'user@example.com',
      plan: 'M Plan',
      region: 'cn',
    } satisfies OAuthGrant & { region?: string }
    const renewed = renewGrant(previous, { access_token: 'new', expires_in: 7_200 })
    expect(renewed.accessToken).toBe('new')
    expect(renewed.refreshToken).toBe('rt-old')
    expect(renewed.account).toBe('user@example.com')
    expect(renewed.plan).toBe('M Plan')
    expect(renewed.region).toBe('cn')
    expect(renewed.expiresAt).toBeGreaterThan(Date.now() + 7_100_000)
  })
})

describe('minimax-code request headers', () => {
  test('one request carries the bearer token and the API version the gateway speaks', () => {
    expect(flow.headers({ accessToken: 'token-1' })).toEqual({
      authorization: 'Bearer token-1',
      'anthropic-version': '2023-06-01',
    })
  })
})
