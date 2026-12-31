/**
 * What the Kilo subscription sign-in must do, on its own before its row and
 * flow land in the shared index files: the entry carries the terms warning and
 * Kilo's OpenRouter-style model ids, the poll helper sorts the statuses the
 * reference client sorts, and the grant of a long-lived token carries no
 * expiry and no refresh.
 */

import { describe, expect, test } from 'bun:test'
import { catalog } from '../packages/providers/src/catalog.ts'
import entry from '../packages/providers/src/oauth/entries/kilocode.ts'
import flow, { buildInitiateRequest, mapPollResponse, mapTokenResponse } from '../packages/providers/src/oauth/flows/kilocode.ts'
import type { OAuthGrant } from '../packages/providers/src/oauth/types.ts'

describe('kilocode entry', () => {
  test('it is a plugin-kind subscription row of its own, beside the keyless kilo gateway', () => {
    expect(entry.provider).toBe('kilocode')
    expect(entry.group).toBe('hosted')
    expect(entry.oauth?.kind).toBe('plugin')
    expect(entry.keyless).toBeUndefined()
    expect(entry.baseURL).toBe('https://api.kilo.ai/api/openrouter')
    expect(entry.api).toBe('openai-completions')
    expect(entry.keyURL).toMatch(/^https:\/\/app\.kilo\.ai\/?$/u)
    expect(entry.tags).toContain('hosted')
    expect(entry.tags).toContain('unofficial')
  })

  test('the id and the name do not collide with any other row of the catalog', () => {
    for (const other of catalog) {
      if (other.provider === entry.provider) continue
      expect(other.provider).not.toBe(entry.provider)
      expect(other.displayName).not.toBe(entry.displayName)
    }
  })

  test('the terms note names Kilo, its terms, and what its systems may do', () => {
    expect(entry.oauth?.tosNote.length).toBeGreaterThan(60)
    expect(entry.oauth?.tosNote).toMatch(/terms|forbid|refuse|restrict/u)
    expect(entry.oauth?.tosNote).toMatch(/Kilo/u)
    expect(entry.oauth?.tosNote).toMatch(/your own account/u)
  })

  test('the models are Kilo\'s wire ids, vendor slash and all', () => {
    const models = entry.oauth?.models ?? []
    expect(models.length).toBeGreaterThan(0)
    expect(models.length).toBeLessThanOrEqual(200)
    expect(new Set(models.map(model => model.id)).size).toBe(models.length)
    for (const model of models) {
      // The foundation test of `oauth-providers.test.ts` reads ids without a
      // slash; Kilo's OpenRouter-compatible endpoint routes by `vendor/model`,
      // so this row needs the wider shape.
      expect(model.id).toMatch(/^[A-Za-z0-9._:/-]+$/u)
      expect(model.id).toContain('/')
      if (model.contextWindow !== undefined) expect(model.contextWindow).toBeGreaterThan(0)
      if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
    }
  })

  test('the static headers are exactly the editor name the gateway asks for, and nothing reserved', () => {
    const reserved = ['authorization', 'x-api-key', 'x-goog-api-key', 'user-agent', 'host', 'content-length', 'content-type']
    const names = Object.keys(entry.headers ?? {})
    expect(names).toEqual(['X-KILOCODE-EDITORNAME'])
    for (const name of names) expect(reserved).not.toContain(name.toLowerCase())
    expect(entry.headers?.['X-KILOCODE-EDITORNAME']).toBe('bundsh')
  })
})

describe('kilocode flow helpers', () => {
  test('the initiate request is one JSON POST to the codes endpoint of api.kilo.ai', () => {
    const { url, init } = buildInitiateRequest()
    expect(url).toBe('https://api.kilo.ai/api/device-auth/codes')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json')
    expect(new URL(url).host).toBe('api.kilo.ai')
  })

  test('a poll that is still waiting reads as pending', () => {
    expect(mapPollResponse(202, undefined).state).toBe('pending')
    expect(mapPollResponse(200, { status: 'pending' }).state).toBe('pending')
    expect(mapPollResponse(200, { status: 'approved' }).state).toBe('pending')
    expect(mapPollResponse(200, { status: 'approved', token: '' }).state).toBe('pending')
    expect(mapPollResponse(200, undefined).state).toBe('pending')
  })

  test('an approved poll with a token is done, and carries the account', () => {
    const answer = mapPollResponse(200, { status: 'approved', token: 'kilo-token', userEmail: 'user@example.com' })
    expect(answer).toEqual({ state: 'approved', accessToken: 'kilo-token', account: 'user@example.com' })
    expect(mapPollResponse(200, { status: 'approved', token: 'kilo-token' })).toEqual({ state: 'approved', accessToken: 'kilo-token' })
  })

  test('a refusal, an expired code and a broken poll are their own endings', () => {
    expect(mapPollResponse(403, undefined)).toEqual({ state: 'denied', reason: expect.stringMatching(/denied/) })
    expect(mapPollResponse(410, undefined)).toEqual({ state: 'expired', reason: expect.stringMatching(/expired/i) })
    // A server in trouble says nothing about the sign-in.
    expect(mapPollResponse(502, undefined).state).toBe('pending')
    const failed = mapPollResponse(400, undefined)
    expect(failed.state).toBe('failed')
    if (failed.state === 'failed') expect(failed.reason).toContain('400')
  })

  test('the token of an approved answer becomes the grant fields, and nothing else', () => {
    expect(mapTokenResponse({ token: 'kilo-token', userEmail: 'user@example.com' }))
      .toEqual({ accessToken: 'kilo-token', account: 'user@example.com' })
    expect(mapTokenResponse({ token: 'kilo-token' })).toEqual({ accessToken: 'kilo-token' })
  })

  test('the token is long-lived: an expiresIn in the body never becomes an expiry or a refresh', () => {
    const fields = mapTokenResponse({ token: 'kilo-token', expiresIn: 3600 })
    expect(Object.keys(fields)).not.toContain('expiresAt')
    expect(Object.keys(fields)).not.toContain('refreshToken')
    expect(flow.refresh).toBeUndefined()
  })

  test('a body without a token has no grant fields to give', () => {
    expect(() => mapTokenResponse({})).toThrow(/token/)
    expect(() => mapTokenResponse({ token: 42 })).toThrow(/token/)
  })
})

describe('kilocode flow', () => {
  test('it is bound to its provider id, and sends the stored token as the bearer', () => {
    expect(flow.id).toBe('kilocode')
    expect(flow.displayName).toBe('Kilo Code')
    const grant: OAuthGrant = { accessToken: 'stored-token' }
    expect(flow.headers(grant)).toEqual({ authorization: 'Bearer stored-token' })
    expect(Object.keys(flow.headers(grant))).toEqual(['authorization'])
  })
})
