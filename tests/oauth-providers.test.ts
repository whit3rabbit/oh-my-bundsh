/**
 * The parts that all subscription sign-ins share, without a provider or an engine.
 * `oauth-engine.test.ts` uses them in the real engine, and each flow has a file of its own.
 */

import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog } from '../packages/providers/src/catalog.ts'
import { hostText, labelText, termsText } from '../packages/providers/src/client/host-text.ts'
import { en, fallback } from '../packages/providers/src/client/locales.ts'
import { AttemptBook } from '../packages/providers/src/oauth/attempt.ts'
import { flowJson, listenOnce, oauthErrorMessage, pkcePair, pollUntil, randomState, SignInRefused } from '../packages/providers/src/oauth/flow-kit.ts'
import { boundFlows } from '../packages/providers/src/oauth/flows/index.ts'
import { dropGrant, grantKey, grantSummary, readGrant, writeGrant } from '../packages/providers/src/oauth/grants.ts'
import { offers } from '../packages/providers/src/offers.ts'
type PluginContext = Parameters<typeof readGrant>[0]
import type { OAuthGrant } from '../packages/providers/src/oauth/types.ts'

/** Every entry that signs in with a subscription. */
const subscriptionEntries = catalog.filter(entry => entry.oauth !== undefined)

/** A credentials store in memory, shaped like the part of the service we use. */
function fakeStore(records: Map<string, unknown> = new Map()): {
  readRecord(key: string): Promise<unknown>
  modifyRecord(key: string, mutate: (current: unknown) => Promise<unknown>): Promise<unknown>
  deleteRecord(key: string): Promise<void>
  listRecords(): Promise<readonly { key: string }[]>
} & { records: Map<string, unknown> } {
  const store = {
    records,
    async readRecord(key: string) {
      return records.get(key)
    },
    async modifyRecord(key: string, mutate: (current: unknown) => Promise<unknown>) {
      const next = await mutate(records.get(key))
      if (next === undefined) records.delete(key)
      else records.set(key, next)
      return next
    },
    async deleteRecord(key: string) {
      records.delete(key)
    },
    async listRecords() {
      return [...records.keys()].map(key => ({ key }))
    },
  }
  return store
}

/** A plugin context over one fake store, cast because only `get` is read. */
function fakeCtx(store: ReturnType<typeof fakeStore> | undefined): PluginContext {
  return { get: (name: string) => (name === 'credentials' ? store : undefined), logger: { warn: () => {} } } as unknown as PluginContext
}

describe('subscription entries in the catalog', () => {
  test('every subscription entry carries a terms note long enough to say something', () => {
    expect(subscriptionEntries.length).toBeGreaterThan(0)
    for (const entry of subscriptionEntries) {
      expect(entry.oauth?.tosNote).toBeString()
      expect(entry.oauth!.tosNote.length).toBeGreaterThan(60)
      expect(entry.oauth!.tosNote).toMatch(/terms|forbid|refuse|restrict/u)
    }
  })

  test('engine entries name a record address; plugin entries have a flow file', () => {
    for (const entry of subscriptionEntries) {
      if (entry.oauth?.kind === 'engine') {
        expect(entry.oauth.engineKey).toMatch(/^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/u)
      } else {
        expect(entry.oauth?.kind).toBe('plugin')
      }
    }
    const ours = subscriptionEntries.filter(entry => entry.oauth?.kind === 'plugin').map(entry => entry.provider)
    expect(ours.toSorted()).toEqual([...boundFlows().keys()].toSorted())
    // The engine's Models page would take a key for them, which is never sent.
    expect(offers.filter(offer => ours.includes(offer.provider))).toEqual([])
    // The page offers a paste exactly where the flow can check one.
    for (const [id, flow] of boundFlows()) expect(catalog.find(entry => entry.provider === id)?.oauth?.importHint !== undefined, id).toBe(flow.hasImport)
  })

  test('every subscription entry has a local icon', () => {
    for (const entry of subscriptionEntries) {
      expect(entry.icon, entry.provider).toBeString()
    }
  })

  test('no subscription entry is keyless, and none hides a key', () => {
    for (const entry of subscriptionEntries) {
      expect(entry.keyless).toBeUndefined()
      expect(entry.oauth?.models?.length ?? 0).toBeLessThanOrEqual(200)
      for (const model of entry.oauth?.models ?? []) {
        // The slash is for OpenRouter-style `vendor/model` ids on gateways that route by it.
        expect(model.id).toMatch(/^[A-Za-z0-9._:/-]+$/u)
        if (model.contextWindow !== undefined) expect(model.contextWindow).toBeGreaterThan(0)
        if (model.maxTokens !== undefined) expect(model.maxTokens).toBeGreaterThan(0)
      }
    }
  })

  test('subscription ids and names do not collide with the rest of the catalog', () => {
    const ids = catalog.map(entry => entry.provider)
    const names = catalog.map(entry => entry.displayName)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('the words of the catalog in the dictionary of the page', () => {
  const key = (name: string): string => `<${name}>`

  test('English stays as the catalog wrote it', () => {
    for (const { provider, authHint, label, oauth } of catalog) {
      for (const text of [authHint, oauth?.importHint]) if (text !== undefined) expect(hostText(text, fallback)).toBe(text)
      if (label !== undefined) expect(labelText(label, fallback)).toBe(label)
      if (oauth !== undefined) expect(termsText(provider, oauth.tosNote, fallback)).toBe(oauth.tosNote)
    }
  })

  // Only for our own entries: a catalog sync may change the hint of any other, which then shows in English.
  test('has what our sign-ins say', async () => {
    for (const { provider, authHint, oauth } of subscriptionEntries) {
      expect(termsText(provider, oauth!.tosNote, key)).toBe(`<tos.${provider}>`)
      if (oauth!.importHint !== undefined) expect(hostText(oauth!.importHint, key)).toBe(`<import.${provider}>`)
      if (authHint !== undefined) expect(hostText(authHint, key)).toStartWith('<hint.')
    }
    const flows = join(import.meta.dir, '../packages/providers/src/oauth/flows')
    // A long sentence is written in parts there.
    const sources = readdirSync(flows).map(name => readFileSync(join(flows, name), 'utf8')).join('\n').replaceAll(/'\s*\+ '/gu, '').replaceAll("\\'", "'")
    for (const [name, text] of Object.entries(en)) {
      if (name.startsWith('notice.')) for (const part of text.split('{code}')) expect(sources).toContain(part)
    }
  })

  test('never shows a translation of other terms', () => {
    expect(termsText('xai', 'Other terms.', key)).toBe('Other terms.')
    expect(termsText('unknown', 'Terms.', key)).toBe('Terms.')
  })
})

describe('flow kit', () => {
  test('a PKCE pair is a verifier and the base64url SHA-256 of it', () => {
    const { verifier, challenge } = pkcePair()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{40,}$/u)
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
    expect(pkcePair().verifier).not.toBe(verifier)
    expect(randomState()).not.toBe(randomState())
  })

  test('pollUntil returns the first answer and stops on cancel and deadline', async () => {
    let calls = 0
    const found = await pollUntil(async () => {
      calls += 1
      return calls >= 2 ? 'done' : undefined
    }, { signal: new AbortController().signal, intervalMs: 1, timeoutMs: 5_000 })
    expect(found).toBe('done')

    const cancel = new AbortController()
    const never = pollUntil(async () => undefined, { signal: cancel.signal, intervalMs: 5, timeoutMs: 60_000 })
    cancel.abort()
    await expect(never).rejects.toThrow('cancelled')

    await expect(pollUntil(async () => undefined, { signal: new AbortController().signal, intervalMs: 1, timeoutMs: 20 }))
      .rejects.toThrow('did not finish')
  })

  test('polling survives a lost connection, and ends on a refusal', async () => {
    const options = { signal: new AbortController().signal, intervalMs: 1, timeoutMs: 5_000 }
    let calls = 0
    await expect(pollUntil(async () => {
      if (++calls < 3) throw new TypeError('connection reset')
      return 'done'
    }, options)).resolves.toBe('done')
    await expect(pollUntil(async () => { throw new SignInRefused('No.') }, options)).rejects.toThrow('No.')
    // The user reads what kept it from working.
    await expect(pollUntil(async () => { throw new Error('no route to host') }, { ...options, timeoutMs: 20 })).rejects.toThrow('no route to host')
  })

  test('the loopback listener waits for the callback of this attempt', async () => {
    const free = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response() })
    const port = free.port!
    // The port is fixed by the provider, so the user has to know who holds it.
    await expect(listenOnce(port, 'xyz', new AbortController().signal)).rejects.toThrow(`Port ${port}`)
    await free.stop(true)

    const waiting = listenOnce(port, 'xyz', new AbortController().signal)
    const call = (path: string) => fetch(`http://127.0.0.1:${port}${path}`)
    // Any website can make the browser call these. None may end the sign-in or take it over.
    for (const path of ['/', '/callback', '/callback?code=evil', '/callback?code=evil&state=other', '/callback?error=access_denied']) {
      expect((await call(path)).status, path).toBe(404)
    }
    const page = await (await call('/callback?code=abc&state=xyz')).text()
    expect(page).not.toContain('Signed in')
    expect((await waiting).get('code')).toBe('abc')

    const cancel = new AbortController()
    const second = listenOnce(port, 'xyz', cancel.signal)
    cancel.abort()
    await expect(second).rejects.toThrow('cancelled')
    await expect(listenOnce(port, 'xyz', cancel.signal)).rejects.toThrow('cancelled')
  })

  test('a refused callback says so in the browser', async () => {
    const free = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response() })
    const port = free.port!
    await free.stop(true)
    const waiting = listenOnce(port, 'xyz', new AbortController().signal)
    const refused = expect(waiting).rejects.toThrow('The provider refused the sign-in: access_denied')
    expect(await (await fetch(`http://127.0.0.1:${port}/callback?error=access_denied&state=xyz`)).text()).toContain('Not signed in')
    await refused
  })

  test('an error of a token endpoint never repeats its text', async () => {
    using server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: request => new URL(request.url).pathname === '/json'
      ? Response.json({ error: 'invalid_grant', refresh_token: 'secret' }, { status: 400 })
      : new Response('refresh_token=secret', { status: 500 }) })
    const message = (path: string) => flowJson(`http://127.0.0.1:${server.port}${path}`).then(() => '', (error: Error) => error.message)
    expect(await message('/json')).toEndWith('answered 400: invalid_grant')
    expect(await message('/text')).toEndWith('answered 500')
  })

  test('an OAuth error body names what went wrong', () => {
    expect(oauthErrorMessage({ error: 'slow_down' }, 'fallback')).toBe('slow_down')
    expect(oauthErrorMessage({ error_description: 'too many attempts' }, 'fallback')).toBe('too many attempts')
    expect(oauthErrorMessage(undefined, 'fallback')).toBe('fallback')
  })
})

describe('attempt book', () => {
  test('notices reach the page and a prompt carries an answer back', async () => {
    const book = new AttemptBook()
    const record = book.begin({ key: 'bundsh-providers/test', label: 'Test', methods: [{ id: 'default', label: 'Sign in' }] })
    const relay = book.interaction(record.id)
    relay.notify({ message: 'Open the page.', url: 'https://example.com/', code: 'ABC-123' })
    const view = record.view()
    expect(view.notices).toEqual([{ message: 'Open the page.', url: 'https://example.com/', code: 'ABC-123' }])

    // Only a website becomes a link.
    relay.notify({ message: 'Run this.', url: 'javascript:alert(1)' })
    expect(record.view().notices[1]).toEqual({ message: 'Run this.' })

    const answering = relay.prompt({ kind: 'text', message: 'Paste the code.', placeholder: 'code' })
    expect(record.view().prompt).toEqual({ kind: 'text', message: 'Paste the code.', placeholder: 'code' })
    expect(record.answer('XYZ')).toBe(true)
    await expect(answering).resolves.toBe('XYZ')
    expect(record.view().prompt).toBeUndefined()
  })

  test('a declined prompt rejects, and a withdrawn attempt reads as cancelled', async () => {
    const book = new AttemptBook()
    const record = book.begin({ key: 'bundsh-providers/test', label: 'Test', methods: [{ id: 'default', label: 'Sign in' }] })
    const relay = book.interaction(record.id)
    const declining = relay.prompt({ kind: 'secret', message: 'Paste the token.' })
    expect(record.decline()).toBe(true)
    await expect(declining).rejects.toThrow('declined')

    const cancelling = relay.prompt({ kind: 'text', message: 'One more.' })
    record.cancel()
    await expect(cancelling).rejects.toThrow('cancelled')
    record.finish('failed', 'the flow threw after the cancel')
    expect(record.view().outcome).toBe('cancelled')
  })

  test('an outcome is final: the first call wins', () => {
    const book = new AttemptBook()
    const record = book.begin({ key: 'bundsh-providers/test', label: 'Test', methods: [{ id: 'default', label: 'Sign in' }] })
    record.finish('authorized')
    record.finish('failed', 'late')
    expect(record.view().outcome).toBe('authorized')
    expect(record.view().error).toBeUndefined()
  })
})

describe('grants', () => {
  test('a grant round-trips the store, and sign-out removes it', async () => {
    const store = fakeStore()
    const ctx = fakeCtx(store)
    const grant: OAuthGrant = { accessToken: 'a-token', refreshToken: 'r-token', expiresAt: Date.now() + 60_000, account: 'user@example.com' }
    await writeGrant(ctx, 'test', grant)
    expect(await readGrant(ctx, 'test')).toEqual(grant)
    const summary = await grantSummary(ctx, new Map([['test', grantKey('test')], ['other', grantKey('other')]]))
    expect(summary).toEqual({ test: { signedIn: true, account: 'user@example.com' }, other: { signedIn: false } })
    await dropGrant(ctx, grantKey('test'))
    expect(await readGrant(ctx, 'test')).toBeUndefined()
    expect(grantKey('test').toString()).toBe('bundsh-providers/test')
  })

  test('sign-out leaves an API key that the engine keeps at the same address', async () => {
    const store = fakeStore(new Map([['bundsh-providers/test', { kind: 'api-key', value: 'k' }]]))
    await dropGrant(fakeCtx(store), grantKey('test'))
    expect(store.records.size).toBe(1)
  })

  test('a composition without a store reads nothing', async () => {
    expect(await readGrant(fakeCtx(undefined), 'test')).toBeUndefined()
    expect((await grantSummary(fakeCtx(undefined), new Map([['test', grantKey('test')]]))).test?.signedIn).toBe(false)
  })
})
