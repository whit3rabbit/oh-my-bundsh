/**
 * The `cline` subscription entry and its paste-the-callback flow: the row is
 * unique and carries the terms warning, the authorize URL is the one Cline's
 * extension opens, the pasted callback or code is read without echoing it, and
 * the grant, its refresh and the request headers keep the account stable.
 */

import { describe, expect, test } from 'bun:test'
import { catalog } from '../packages/providers/src/catalog.ts'
import clineEntry from '../packages/providers/src/oauth/entries/cline.ts'
import flow, { buildAuthorizeUrl, decodeEmbeddedCode, extractCodeFromCallback, mapRefreshResponse, mapTokenResponse } from '../packages/providers/src/oauth/flows/cline.ts'
import type { FlowContext, OAuthGrant } from '../packages/providers/src/oauth/types.ts'
import { omniRouteProviders } from '../packages/providers/src/omniroute.generated.ts'

/** A flow context that records what the page would have seen. */
function fakeContext(answers: string[]): {
  context: FlowContext
  notices: { message: string; url?: string }[]
  prompts: string[]
  commits: OAuthGrant[]
} {
  const notices: { message: string; url?: string }[] = []
  const prompts: string[] = []
  const commits: OAuthGrant[] = []
  const queue = [...answers]
  const context: FlowContext = {
    notify(message, link) {
      notices.push({ message, ...(link !== undefined ? { url: link.url } : {}) })
    },
    async prompt(message) {
      prompts.push(message)
      const answer = queue.shift()
      if (answer === undefined) throw new Error('declined')
      return answer
    },
    async commit(grant) {
      commits.push(grant)
    },
    signal: new AbortController().signal,
  }
  return { context, notices, prompts, commits }
}

describe('cline catalog entry', () => {
  test('no other catalog row uses the cline id or name', () => {
    // `catalog` already merges the rows of `omniroute.generated.ts`, so it is the whole field.
    // Before this row is wired into `entries/index.ts` nothing matches; afterwards, only the row itself.
    const clash = catalog.filter(entry => entry.provider === clineEntry.provider || entry.displayName === clineEntry.displayName)
    expect(clash.every(entry => entry.oauth !== undefined)).toBe(true)
    expect(omniRouteProviders.some(entry => entry.provider === clineEntry.provider)).toBe(false)
    expect(omniRouteProviders.some(entry => entry.displayName === clineEntry.displayName)).toBe(false)
  })

  test('it is a hosted plugin-flow row that asks for no key', () => {
    expect(clineEntry.provider).toBe('cline')
    expect(clineEntry.group).toBe('hosted')
    expect(clineEntry.api).toBe('openai-completions')
    expect(clineEntry.baseURL).toBe('https://api.cline.bot/api/v1')
    expect(clineEntry.keyless).toBeUndefined()
    expect(clineEntry.tags).toContain('hosted')
    expect(clineEntry.tags).toContain('unofficial')
    expect(clineEntry.oauth?.kind).toBe('plugin')
    expect(clineEntry.oauth?.engineKey).toBeUndefined()
  })

  test('the terms note names Cline, the risk to the account, and the user behind the prompts', () => {
    const note = clineEntry.oauth?.tosNote ?? ''
    expect(note.length).toBeGreaterThan(60)
    expect(note).toMatch(/terms|forbid|refuse|restrict/u)
    expect(note).toMatch(/Cline/u)
    expect(note).toMatch(/your own account/u)
  })

  test('any model it ever lists keeps the shape every subscription row must keep', () => {
    for (const model of clineEntry.oauth?.models ?? []) {
      expect(model.id).toMatch(/^[A-Za-z0-9._:/-]+$/u)
      if (model.contextWindow !== undefined) expect(model.contextWindow).toBeGreaterThan(0)
      if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
    }
  })
})

describe('cline authorize URL', () => {
  test('it opens Cline\'s authorize endpoint with the extension client and one callback', () => {
    const url = new URL(buildAuthorizeUrl('http://127.0.0.1:31345/callback'))
    expect(`${url.origin}${url.pathname}`).toBe('https://api.cline.bot/api/v1/auth/authorize')
    expect(url.searchParams.get('client_type')).toBe('extension')
    expect(url.searchParams.get('callback_url')).toBe('http://127.0.0.1:31345/callback')
    expect(url.searchParams.get('redirect_uri')).toBe(url.searchParams.get('callback_url'))
    // Cline's redirect echoes no state back, so none is sent.
    expect(url.searchParams.get('state')).toBeNull()
  })
})

describe('reading the pasted callback', () => {
  test('a full callback URL gives up its decoded code', () => {
    expect(extractCodeFromCallback('http://127.0.0.1:31345/callback?code=Ab%2Bcd%2Fef%3D&state=none')).toBe('Ab+cd/ef=')
    expect(extractCodeFromCallback('http://127.0.0.1:31345/callback?code=Ab+cd')).toBe('Ab+cd')
  })

  test('a bare code and a bare blob pass through, garbage does not', () => {
    expect(extractCodeFromCallback('eyJhY2Nlc3NUb2tlbiI6ImEifQ')).toBe('eyJhY2Nlc3NUb2tlbiI6ImEifQ')
    expect(extractCodeFromCallback('  padded-code  ')).toBe('padded-code')
    expect(extractCodeFromCallback('https://app.cline.bot/dashboard')).toBeUndefined()
    expect(extractCodeFromCallback('')).toBeUndefined()
    expect(extractCodeFromCallback('   ')).toBeUndefined()
  })
})

describe('mapping Cline answers', () => {
  test('an embedded-code answer maps to a grant with the person behind it', () => {
    const grant = mapTokenResponse({
      accessToken: 'at', refreshToken: 'rt', email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace',
      expiresAt: '2030-01-01T00:00:00.000Z',
    })
    expect(grant).toEqual({ accessToken: 'at', refreshToken: 'rt', account: 'Ada Lovelace', expiresAt: Date.parse('2030-01-01T00:00:00.000Z') })
    expect(mapTokenResponse({ accessToken: 'at', expiresAt: 1_900_000_000_000 }).expiresAt).toBe(1_900_000_000_000)
    expect(mapTokenResponse({ accessToken: 't', email: 'a@b.c' })).toEqual({ accessToken: 't', account: 'a@b.c' })
    expect(mapTokenResponse({ accessToken: 't' })).toEqual({ accessToken: 't' })
  })

  test('an answer without an access token is refused', () => {
    expect(() => mapTokenResponse({ refreshToken: 'rt' })).toThrow('access token')
  })

  test('a code that is base64 JSON decodes; anything else does not', () => {
    const code = Buffer.from(JSON.stringify({ accessToken: 'a' }), 'utf-8').toString('base64').replace(/=+$/u, '')
    expect(decodeEmbeddedCode(code)).toEqual({ accessToken: 'a' })
    expect(decodeEmbeddedCode('e30')).toEqual({})
    expect(decodeEmbeddedCode('plainly not a code at all')).toBeUndefined()
  })

  test('a refresh answer replaces the tokens and keeps the account, the plan and what it left out', () => {
    const previous: OAuthGrant = { accessToken: 'old', refreshToken: 'old-r', expiresAt: 111, account: 'ada@example.com', plan: 'free' }
    expect(mapRefreshResponse(previous, { accessToken: 'new', refreshToken: 'new-r', expiresAt: 222 })).toEqual({
      accessToken: 'new', refreshToken: 'new-r', expiresAt: 222, account: 'ada@example.com', plan: 'free',
    })
    // The old expiry has passed. Keeping it would renew the token for every message.
    const renewed = mapRefreshResponse(previous, { accessToken: 'new' })
    expect(renewed).toMatchObject({ accessToken: 'new', refreshToken: 'old-r', account: 'ada@example.com', plan: 'free' })
    expect(renewed.expiresAt).toBeGreaterThan(Date.now())
    // The store refuses undefined fields, and the new refresh token would then be lost.
    expect(Object.values(mapRefreshResponse({ accessToken: 'old', refreshToken: 'r' }, { accessToken: 'new' }))).not.toContain(undefined)
    // An answer without a token is no renewal, even with an old one at hand.
    expect(() => mapRefreshResponse(previous, {})).toThrow('access token')
  })
})

describe('cline headers', () => {
  test('the bearer token goes out workos-prefixed, once, and nothing poses as Cline', () => {
    expect(flow.headers({ accessToken: 'tok' }).authorization).toBe('Bearer workos:tok')
    expect(flow.headers({ accessToken: 'workos:tok' }).authorization).toBe('Bearer workos:tok')
    expect(Object.keys(flow.headers({ accessToken: 'tok' }))).toEqual(['authorization'])
  })
})

describe('cline refresh over the wire', () => {
  test('it posts the stored refresh token to the refresh endpoint and keeps the account', async () => {
    const calls: { url: string; body: string }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body) })
      return new Response(JSON.stringify({ data: { accessToken: 'fresh', refreshToken: 'fresh-r', expiresAt: 1_900_000_000_000 } }),
        { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    try {
      const grant = await flow.refresh!({ accessToken: 'old', refreshToken: 'old-r', expiresAt: 1, account: 'ada@example.com', plan: 'free' })
      expect(calls).toHaveLength(1)
      expect(calls[0]!.url).toBe('https://api.cline.bot/api/v1/auth/refresh')
      expect(JSON.parse(calls[0]!.body)).toEqual({ refreshToken: 'old-r', grantType: 'refresh_token', clientType: 'extension' })
      expect(grant).toEqual({ accessToken: 'fresh', refreshToken: 'fresh-r', expiresAt: 1_900_000_000_000, account: 'ada@example.com', plan: 'free' })
    } finally {
      globalThis.fetch = original
    }
  })
})

describe('cline sign-in attempt', () => {
  test('an embedded-code callback commits without touching any host, and no notice repeats the code', async () => {
    const code = Buffer.from(JSON.stringify({
      accessToken: 'at-token', refreshToken: 'rt-token', email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace',
      expiresAt: 1_900_000_000_000,
    }), 'utf-8').toString('base64').replace(/=+$/u, '')
    const callback = `http://127.0.0.1:31345/callback?code=${encodeURIComponent(code)}`
    const { context, notices, prompts, commits } = fakeContext([callback])
    const original = globalThis.fetch
    globalThis.fetch = (async () => { throw new Error('this attempt must not touch the network') }) as unknown as typeof fetch
    try {
      await flow.run(context)
    } finally {
      globalThis.fetch = original
    }
    expect(commits).toEqual([{
      accessToken: 'at-token', refreshToken: 'rt-token', account: 'Ada Lovelace', expiresAt: 1_900_000_000_000,
    }])
    expect(notices[0]?.url).toContain('https://api.cline.bot/api/v1/auth/authorize')
    const shown = JSON.stringify(notices)
    expect(shown).not.toContain(code)
    expect(shown).not.toContain('at-token')
    expect(prompts).toHaveLength(1)
  })

  test('a paste that holds no code asks again instead of failing', async () => {
    const code = Buffer.from(JSON.stringify({ accessToken: 'second-token', expiresAt: 1_900_000_000_000 }), 'utf-8').toString('base64')
    const callback = `http://127.0.0.1:31345/callback?code=${encodeURIComponent(code)}`
    const { context, notices, prompts, commits } = fakeContext(['https://app.cline.bot/dashboard', callback])
    const original = globalThis.fetch
    globalThis.fetch = (async () => { throw new Error('this attempt must not touch the network') }) as unknown as typeof fetch
    try {
      await flow.run(context)
    } finally {
      globalThis.fetch = original
    }
    expect(prompts).toHaveLength(2)
    expect(notices).toHaveLength(2)
    expect(notices[1]?.message).not.toContain('app.cline.bot/dashboard')
    expect(commits).toHaveLength(1)
  })
})
