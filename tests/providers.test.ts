import { expect, test } from 'bun:test'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog, headersByProvider } from '../packages/providers/src/catalog.ts'
import {
  buildEndpointOps,
  countByTab,
  filterProviders,
  groupProviders,
  headersFromRecord,
  isLoopback,
  compatFor,
  priceText,
  normalizeBaseURL,
  parseTokens,
  recordFromHeaders,
  splitLabelChips,
  validateApiKey,
  withFacts,
} from '../packages/providers/src/client/filter.ts'
import { toneOf } from '../packages/providers/src/client/icon-tone.ts'
import { addedKey, applyDiff, askAll, canRefresh, changedKey, diffModels, discoveryRequest, missingKey, savedModels } from '../packages/providers/src/client/refresh.ts'
import { applyDefaultHeaders } from '../packages/providers/src/index.ts'
import { offers } from '../packages/providers/src/offers.ts'
import { CATALOG_ROUTE, ICONS_PREFIX, MODELS_ROUTE } from '../packages/providers/src/routes.ts'
import { buildClient } from '../scripts/build-providers.ts'
import { factsFile, factsSource } from '../scripts/sync-model-facts.ts'
import { bundsh, freshEnv, launch, open, packages, temp } from './helpers.ts'

interface Entry { provider: string; displayName: string; declared?: boolean; offer?: { group: string; label?: string; baseURL?: string } }
interface Result { supported: boolean; directory: Entry[] }

const iconDirs = ['icons', 'subscription-icons'].map(name => join(packages, 'providers/assets', name))
const builtClient = join(packages, 'providers/lib/client.js')

/** Start the Web UI with the fixture that reads the provider directory. */
async function directory(env = freshEnv(), ask?: { provider: string; model: string; cwd: string; messages?: string[] }, rows: object[] = []): Promise<Result> {
  const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/provider-directory')
  mkdirSync(plugin, { recursive: true })
  copyFileSync(join(import.meta.dir, 'fixtures/provider-directory.js'), join(plugin, 'index.js'))
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/provider-directory", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  const files = temp()
  const [output, patch] = [join(files, 'out.json'), join(files, 'patch.yml')]
  writeFileSync(patch, JSON.stringify([...rows, { insert: [{ id: 'provider-directory', name: '@fixture/provider-directory', config: { ask, output } }] }]))
  const app = launch({ env, args: ['--patch', patch] })
  try {
    await app.until('provider directory written')
  } finally {
    await app.stop()
  }
  expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  const result = JSON.parse(readFileSync(output, 'utf8')) as Result & { error?: string }
  if (result.error) throw new Error(result.error)
  return result
}

/** Providers the engine's privacy layer hides, read from the configuration it runs with. */
async function hidden(): Promise<string[]> {
  const { stdout } = await bundsh(freshEnv(), '--dump-config')
  const list = /^( +)excludedCatalogProviders:\n((?:\1(?: {2})?- .+\n)+)/mu.exec(stdout)?.[2]
  return (list ?? '').trimEnd().split('\n').map(line => line.replace(/^ *- /u, '').replaceAll(/['"]/gu, ''))
}

test('the list is consistent', () => {
  expect(offers.map(offer => offer.provider)).toEqual([...new Set(offers.map(offer => offer.provider))])
  expect(offers.map(offer => offer.displayName)).toEqual([...new Set(offers.map(offer => offer.displayName))])
  for (const { provider, api, baseURL, keyURL, keyless, label, group } of offers) {
    expect(provider).toMatch(/^[a-z][a-z0-9-]*$/u)
    expect(Boolean(api)).toBe(Boolean(baseURL))
    // A key must not travel in the clear, except to this machine.
    if (baseURL) expect(baseURL).toMatch(/^(?:https:\/\/|http:\/\/127\.0\.0\.1:)/u)
    if (group === 'local') expect(baseURL).toStartWith('http://127.0.0.1:')
    // Without a key nothing else tells the user that prompts leave the machine, and what may happen to them.
    if (keyless && !baseURL?.startsWith('http://127.0.0.1:')) {
      expect(label, provider).toContain('logged')
      expect(keyURL, provider).toStartWith('https://')
    }
    // The client libraries add the rest of the path.
    if (baseURL) expect(baseURL).not.toMatch(/\/$|\/chat\/completions$|\/messages$|\/responses$/u)
    if (group !== 'local' && !keyless) expect(keyURL).toStartWith('https://')
  }
})

test('catalog ordering, icons, referral links, and header hygiene are valid', () => {
  // Local servers must always come first, then gateways, then hosted.
  const order = { local: 0, gateway: 1, hosted: 2 } as const
  for (let i = 1; i < catalog.length; i++) {
    expect(order[catalog[i]!.group]).toBeGreaterThanOrEqual(order[catalog[i - 1]!.group])
  }
  const localIds = catalog.filter(e => e.group === 'local').map(e => e.provider)
  for (const expectedLocal of ['ollama', 'lm-studio', 'llama-cpp', 'llamafile', 'oobabooga', 'gpt4all', 'triton']) {
    expect(localIds).toContain(expectedLocal)
  }

  // Every referenced icon exists in one of the two folders, and no orphan SVGs remain.
  const usedIcons = new Set<string>()
  for (const entry of catalog) {
    if (entry.icon) {
      usedIcons.add(`${entry.icon}.svg`)
      expect(iconDirs.some(folder => existsSync(join(folder, `${entry.icon}.svg`))), entry.icon).toBe(true)
    }
    expect(entry.color).toMatch(/^#[0-9a-fA-F]{3,8}$/u)
    expect(entry.textIcon.length).toBeGreaterThan(0)
    // No affiliate params or OmniRoute mentions in user-facing fields, except in the entry for its own server, and in
    // the one whose sign-in page asks for consent in its name.
    if (!['omniroute', 'openference'].includes(entry.provider)) expect(JSON.stringify(entry)).not.toMatch(/omniroute/iu)
    // No proxy/spoofing headers.
    if (entry.headers) {
      for (const name of Object.keys(entry.headers)) {
        expect(['user-agent', 'http-referer', 'x-title', 'x-pplx-integration', 'authorization', 'x-api-key']).not.toContain(name.toLowerCase())
      }
    }
  }
  const diskIcons = iconDirs.flatMap(folder => readdirSync(folder)).filter(f => f.endsWith('.svg')).sort()
  expect(diskIcons).toEqual([...usedIcons].sort())
  expect(diskIcons.length).toBeGreaterThan(50)
})

test('applyDefaultHeaders adds functional headers without overriding explicit ones', () => {
  expect(headersByProvider.get('meldport')).toEqual({ 'X-Meldport-Funding': 'promo' })

  const fresh = new Headers()
  applyDefaultHeaders('meldport', fresh)
  expect(fresh.get('x-meldport-funding')).toBe('promo')

  const overridden = new Headers({ 'x-meldport-funding': 'paid' })
  applyDefaultHeaders('meldport', overridden)
  expect(overridden.get('x-meldport-funding')).toBe('paid')

  const untouched = new Headers()
  applyDefaultHeaders('openai', untouched)
  expect([...untouched.keys()]).toEqual([])
})

test('client filter, grouping, validation, and header ops work cleanly', () => {
  const configured = new Set(['ollama', 'openrouter'])
  const counts = countByTab(catalog, configured)
  expect(counts.all).toBe(catalog.length)
  expect(counts.configured).toBe(2)
  expect(counts.local).toBeGreaterThanOrEqual(19)
  expect(counts.free).toBeGreaterThan(50)

  const localOnly = filterProviders(catalog, { query: '', tab: 'local', configuredIds: configured })
  expect(localOnly.every(e => e.group === 'local')).toBe(true)

  const searchOllama = filterProviders(catalog, { query: 'ollama', tab: 'all', configuredIds: configured })
  expect(searchOllama.some(e => e.provider === 'ollama')).toBe(true)

  const chinaFree = filterProviders(catalog, { query: 'china', tab: 'free', configuredIds: configured })
  expect(chinaFree.length).toBeGreaterThan(0)
  expect(chinaFree.every(e => (e.hasFree || e.tags.includes('free')))).toBe(true)
  expect(chinaFree.some(e => e.tags.includes('china'))).toBe(true)

  const officialOnly = filterProviders(catalog, { query: '', tab: 'all', configuredIds: configured, hideUnofficial: true })
  expect(officialOnly.length).toBeLessThan(catalog.length)
  expect(officialOnly.every(e => !e.tags.includes('unofficial'))).toBe(true)
  expect(splitLabelChips('has free models, unofficial/relay')).toEqual(['has free models', 'unofficial/relay'])
  expect(splitLabelChips(undefined)).toEqual([])

  const sections = groupProviders(catalog)
  expect(sections.map(s => s.group)).toEqual(['local', 'gateway', 'hosted'])

  expect(normalizeBaseURL('openai-completions', 'https://api.example.com/v1/chat/completions/')).toBe('https://api.example.com/v1')
  expect(normalizeBaseURL('anthropic-messages', 'https://api.example.com/v1/messages')).toBe('https://api.example.com')
  expect(normalizeBaseURL('google-generative-ai', 'https://generativelanguage.googleapis.com/v1beta/models')).toBe('https://generativelanguage.googleapis.com/v1beta')

  expect(validateApiKey('', true)).toBeTruthy()
  expect(validateApiKey('', false)).toBeUndefined()
  expect(validateApiKey('sk-valid-key', true)).toBeUndefined()
  expect(validateApiKey('KEY=value', true)).toBeTruthy()

  expect(parseTokens('32K')).toBe(32_000)
  expect(parseTokens('1.5M')).toBe(1_500_000)
  expect(parseTokens('32,768')).toBe(32_768)
  expect(Number.isNaN(parseTokens('abc'))).toBe(true)

  const rows = headersFromRecord({ 'X-Custom': 'yes' })
  expect(recordFromHeaders(rows)).toEqual({ record: { 'X-Custom': 'yes' } })
  expect(recordFromHeaders([{ id: '1', name: 'bad header', value: 'v' }]).error).toBeTruthy()

  const ops = buildEndpointOps({
    id: 'meldport',
    isCatalog: false,
    api: 'openai-completions',
    baseURL: 'https://api.meldport.com/v1/chat/completions',
    displayName: 'Meldport',
    signIn: { keyRef: 'MELDPORT_API_KEY', wasKeyless: false },
    compat: { supportsStore: false },
    headers: { 'X-Meldport-Funding': 'promo' },
    clearHeaders: false,
    models: [{ id: 'm1' }],
    defaultContextWindow: 128_000,
  })
  expect(ops).toContainEqual({ op: 'set', path: ['providers', 'meldport', 'headers'], value: { 'X-Meldport-Funding': 'promo' } })
  expect(ops).toContainEqual({ op: 'set', path: ['providers', 'meldport', 'baseURL'], value: 'https://api.meldport.com/v1' })
})

test('the model facts match the submodule (if not, run `bun scripts/sync-model-facts.ts`)', async () => {
  expect(readFileSync(factsFile, 'utf8')).toBe(await factsSource())
})

test('a known model is filled in, whoever serves it, and what the endpoint said wins', () => {
  const efforts = { low: 'low', medium: 'medium', high: 'high' }
  // No output limit: the engine would send it with every request.
  expect(withFacts({ id: 'anthropic/claude-opus-4.8:batch' })).toEqual({ id: 'anthropic/claude-opus-4.8:batch', contextWindow: 1_000_000, input: ['text', 'image'], reasoningEfforts: efforts })
  expect(withFacts({ id: 'deepseek-v4-pro' })).toEqual({ id: 'deepseek-v4-pro', contextWindow: 1_000_000, reasoningEfforts: efforts })
  const said = { id: 'claude-opus-5-6', contextWindow: 64_000, input: ['text'], reasoningEfforts: false } as const
  expect(withFacts(said)).toEqual(said)
  // The last is a size of Ollama's, not the model that is named like the part before the colon. Bedrock's ids say nothing about adaptive thinking.
  for (const id of ['my-own-model', 'constructor', 'claude-opus-5-6-tuned', 'us.anthropic.claude-opus-5', 'kimi-k3:27b']) expect(withFacts({ id })).toEqual({ id })
  expect(['http://127.0.0.1:1234/v1', 'http://localhost/v1', 'http://[::1]:80', 'https://api.example.com', 'https://localhost.example.com', ''].map(isLoopback)).toEqual([true, true, true, false, false, false])
})

test('the shared list fills in what the engine does not know', () => {
  const about = { 'claude-next-9': { facts: [700_000, 'ria'] }, 'claude-opus-5-6': { facts: [1, ''] }, priced: { price: { input: 1, output: 2 } } } as const
  const efforts = { low: 'low', medium: 'medium', high: 'high' }
  expect(withFacts({ id: 'claude-next-9' }, about)).toEqual({ id: 'claude-next-9', contextWindow: 700_000, input: ['text', 'image'], reasoningEfforts: efforts })
  expect(withFacts({ id: 'claude-next-9', contextWindow: 5 }, about).contextWindow).toBe(5)
  expect(withFacts({ id: 'claude-opus-5-6' }, about).contextWindow).toBe(1_000_000)
  for (const id of ['priced', 'constructor']) expect(withFacts({ id }, about)).toEqual({ id })
  // Without it, an effort on a new Claude model would make every request fail.
  expect(compatFor({ id: 'claude-next-9' }, 'anthropic-messages', about)).toEqual({ forceAdaptiveThinking: true })
  expect(compatFor({ id: 'claude-next-9' }, 'openai-completions', about)).toBeUndefined()
  expect([priceText({ input: 5, output: 25 }), priceText({ input: 0.00001, output: 1234.5 })]).toEqual(['$5 in, $25 out', '$0.00001 in, $1,234.5 out'])
})

test('adaptive thinking is saved only for the protocol that has it, and never over a choice', () => {
  const saved = (api: string, model: { id: string; compat?: Record<string, unknown> }, isCatalog = false): unknown => {
    const ops = buildEndpointOps({
      id: 'x', isCatalog, api, baseURL: 'https://api.example.com', displayName: 'X', signIn: undefined, compat: undefined, headers: undefined, clearHeaders: false, models: [model], defaultContextWindow: 128_000,
    })
    return (ops.find(op => op.path.at(-1) === 'models') as { value: { compat?: unknown }[] }).value[0]!.compat
  }
  const id = 'claude-opus-5-6'
  expect(saved('anthropic-messages', { id })).toEqual({ forceAdaptiveThinking: true })
  expect(saved('anthropic-messages', { id, compat: { supportsTemperature: false } })).toEqual({ supportsTemperature: false, forceAdaptiveThinking: true })
  expect(saved('anthropic-messages', { id, compat: { forceAdaptiveThinking: false } })).toEqual({ forceAdaptiveThinking: false })
  expect(saved('anthropic-messages', { id: 'claude-haiku-4-5' })).toBeUndefined()
  expect(saved('openai-completions', { id, compat: { forceAdaptiveThinking: true } })).toBeUndefined()
  expect(saved('openai-completions', { id, compat: { supportsStore: false } })).toEqual({ supportsStore: false })
  // The engine has the facts of a provider that it ships.
  expect(saved('', { id }, true)).toBeUndefined()
})

test('an OmniRoute server is one of the gateways the user runs', () => {
  // The list converted from OmniRoute must not bring a second one.
  const found = catalog.filter(entry => /omniroute/iu.test(entry.provider + entry.displayName))
  expect(found).toMatchObject([{ provider: 'omniroute', displayName: 'OmniRoute', group: 'gateway', api: 'openai-completions', baseURL: 'http://127.0.0.1:20128/v1', keyless: true, curated: true }])
  // Its models are not local, so it must not get the small context of a local server.
  expect(found[0]!.contextWindow).toBeUndefined()
})

test('the README does not promise more providers than there are', () => {
  // Rounded, so that the weekly sync does not make it wrong.
  const stated = /A list of more than (\d+) local servers/u.exec(readFileSync(join(packages, 'providers/README.md'), 'utf8'))?.[1]
  expect(catalog.length).toBeGreaterThan(Number(stated))
})

test('a refresh compares the saved models with the listed ones', () => {
  const saved = [{ id: 'a', contextWindow: 8_000, compat: { x: 1 } }, { id: 'b' }, { id: 'c', maxTokens: 100 }]
  const diff = diffModels(saved, [{ id: 'a', contextWindow: 16_000, maxTokens: 500 }, { id: 'c' }, { id: 'd', name: 'd' }, { id: 'd', name: 'again' }, { id: 'e', name: 'E', contextWindow: 1, inputModalities: ['text'] }], { contextFallback: 32_768 })
  expect(diff).toEqual({
    added: [{ id: 'd', contextWindow: 32_768 }, { id: 'e', name: 'E', contextWindow: 1, input: ['text'] }],
    // A server that states no limit for `c` says nothing about the saved one.
    changed: [{ id: 'a', field: 'contextWindow', saved: 8_000, served: 16_000 }, { id: 'a', field: 'maxTokens', saved: undefined, served: 500 }],
    missing: [{ id: 'b' }],
  })
  expect(diffModels(saved, [], { contextFallback: 32_768 })).toEqual({ added: [], changed: [], missing: [] })
  expect(diffModels([], [{ id: 'x' }], { contextFallback: undefined }).added).toEqual([{ id: 'x' }])

  expect(applyDiff(saved, diff, new Set())).toEqual(saved)
  const next = applyDiff(saved, diff, new Set([addedKey('e'), changedKey({ id: 'a', field: 'maxTokens' }), missingKey('b')]))
  expect(next).toEqual([{ id: 'a', contextWindow: 8_000, compat: { x: 1 }, maxTokens: 500 }, { id: 'c', maxTokens: 100 }, { id: 'e', name: 'E', contextWindow: 1, input: ['text'] }])
  expect(next[1]).toBe(saved[2]!)
  // A key of one kind must not act as another.
  expect(applyDiff(saved, diff, new Set([missingKey('a'), addedKey('b'), missingKey('d')]))).toEqual(saved)
})

test('a refresh completes a new model as the form does, and leaves the saved ones alone', () => {
  const [opus, haiku] = [{ id: 'claude-opus-5-6' }, { id: 'claude-haiku-4-5' }]
  const known = { input: ['text', 'image'], reasoningEfforts: { low: 'low', medium: 'medium', high: 'high' } }
  const added = (rules: object) => diffModels([], [opus, haiku], { contextFallback: 128_000, ...rules }).added
  // Reasoning without the adaptive setting would make every request with an effort fail.
  expect(added({ known: true, api: 'anthropic-messages' })).toEqual([
    { ...opus, contextWindow: 1_000_000, ...known, compat: { forceAdaptiveThinking: true } },
    { ...haiku, contextWindow: 200_000, ...known },
  ])
  expect(added({ known: true, api: 'openai-completions' })[0]).toEqual({ ...opus, contextWindow: 1_000_000, ...known })
  expect(added({ known: false, api: 'openai-completions' })[0]).toEqual({ ...opus, contextWindow: 128_000 })
  // Facts are not something the server said, so they are no change to a saved model.
  expect(diffModels([opus], [opus], { contextFallback: 128_000, known: true, api: 'anthropic-messages' })).toEqual({ added: [], changed: [], missing: [] })
})

test('a refresh reads the saved list and asks by the name of the provider', () => {
  const row = (user: object, value: object) => ({ ns: 'llm-pi-ai', revision: 1, user: { providers: user }, value: { providers: value } })
  // The user's own list, without what the engine fills in.
  expect(savedModels(row({ p: { models: [{ id: 'mine' }] } }, { p: { models: [{ id: 'mine', input: [] }] } }), 'p')).toEqual([{ id: 'mine' }])
  expect(savedModels(row({}, { p: { models: [{ id: 'deployed' }] } }), 'p')).toEqual([{ id: 'deployed' }])
  expect(savedModels(row({}, { p: {} }), 'p')).toEqual([])
  expect(savedModels(row({}, {}), 'p')).toBeUndefined()
  expect(savedModels(undefined, 'p')).toBeUndefined()

  expect(discoveryRequest({ id: 'p', api: 'anthropic-messages', baseURL: 'https://a.example/v1' })).toEqual({ provider: 'p', api: 'anthropic-messages', baseURL: 'https://a.example' })
  expect(discoveryRequest({ id: 'openrouter', baseURL: '' })).toEqual({ provider: 'openrouter' })

  expect([{ declared: true }, { declared: false }, { declared: false, liveListing: true }].map(canRefresh)).toEqual([true, false, true])
})

test('Refresh all asks a few servers at a time', async () => {
  let [running, most] = [0, 0]
  const done: number[] = []
  await askAll([...Array(11).keys()], 4, async (item) => {
    most = Math.max(most, ++running)
    await Bun.sleep(item % 3)
    running--
    done.push(item)
  })
  expect(most).toBe(4)
  expect(done.sort((a, b) => a - b)).toEqual([...Array(11).keys()])
  await askAll([], 4, async () => { throw new Error('nothing to ask') })
})

test('committed browser build matches src/client', async () => {
  const out = temp()
  const built = await buildClient(out)
  expect(readFileSync(built, 'utf8')).toBe(readFileSync(builtClient, 'utf8'))
}, 60_000)

test.concurrent('every provider the engine hides is listed with a label', async () => {
  const ids = await hidden()
  expect(ids).toContain('deepseek')
  for (const id of ids) expect(offers.find(offer => offer.provider === id)?.label, id).toBeTruthy()
}, 60_000)

test.concurrent('the Models page can list every provider, and only while the plugin is on', async () => {
  const env = freshEnv()
  const on = await directory(env)
  if (!on.supported) {
    // This engine has no list to add to. The plugin must then do nothing, which the clean start above shows.
    console.warn('providers: this engine has no piAiProviders.offer(); only the clean start was tested')
    expect(on.directory.filter(entry => entry.offer)).toEqual([])
    return
  }
  const listed = new Map(on.directory.map(entry => [entry.provider, entry]))
  for (const { provider, baseURL, ...rest } of offers) {
    expect(listed.get(provider)?.offer, provider).toMatchObject({ ...rest, ...baseURL ? { baseURL } : {} })
    // Without an address of its own an offer depends on the engine's. With one, the engine must not ship the provider.
    expect(listed.get(provider)?.declared, provider).toBe(Boolean(baseURL))
  }
  await bundsh(env, 'plugin', 'disable', 'providers')
  const off = await directory(env)
  expect(off.directory.filter(entry => entry.offer)).toEqual([])
  expect(off.directory.map(entry => entry.provider)).not.toContain('ollama')
}, 90_000)

test.concurrent('serves client bundle, catalog JSON, and local SVG icons with auth checks', async () => {
  const env = freshEnv()
  await open(env, async (page, get) => {
    const [, bundleUrl] = /"id":"@bundsh\/providers","url":"([^"]+)"/u.exec(page) ?? []
    expect(bundleUrl).toBeTruthy()
    expect(await (await get(`/${bundleUrl}`)).text()).toContain('bundsh-providers')

    const catRes = await get(CATALOG_ROUTE)
    expect(catRes.status).toBe(200)
    const catBody = await catRes.json() as { ok: boolean; data: { provider: string }[] }
    expect(catBody.ok).toBe(true)
    expect(catBody.data.length).toBe(catalog.length)
    expect(catBody.data[0]?.provider).toBe('ollama')

    const iconRes = await get(`${ICONS_PREFIX}/ollama.svg`)
    expect(iconRes.status).toBe(200)
    expect(iconRes.headers.get('content-type')).toContain('image/svg+xml')
    expect(iconRes.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await iconRes.text()).toContain('<svg')

    expect((await get(`${ICONS_PREFIX}/openai-codex.svg`)).headers.get('content-type')).toContain('svg')
    expect((await get(`${ICONS_PREFIX}/missing-provider.svg`)).status).toBe(404)
    expect((await get(`${ICONS_PREFIX}/../package.json`)).status).toBe(404)

    const unauth = await fetch(new URL(CATALOG_ROUTE, catRes.url))
    expect([401, 403]).toContain(unauth.status)

    // From the list of session-info, in the real engine.
    const ask = (body: unknown, type = 'application/json') => get(MODELS_ROUTE, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
    const { models } = await (await ask({ provider: 'mine', baseURL: 'https://api.openai.com/v1', models: ['gpt-5.6', 'no-such-model'] })).json() as { models: Record<string, unknown> }
    expect(models).toEqual({ 'gpt-5.6': { price: { input: expect.any(Number), output: expect.any(Number) }, facts: [expect.any(Number), expect.any(String)] } })
    expect((await ask({ provider: 'mine', models: [] }, 'text/plain')).status).toBe(415)
    for (const wrong of [null, {}, { provider: 1, models: [] }, { provider: 'a', models: 'gpt' }, { provider: 'a', models: [1] }, { provider: 'a', models: ['x'.repeat(301)] }, { provider: 'a', baseURL: 5, models: [] }, { provider: 'a', models: Array(10_001).fill('a') }]) expect((await ask(wrong)).status).toBe(400)
    expect((await fetch(new URL(MODELS_ROUTE, catRes.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"provider":"a","models":[]}' })).status).not.toBe(200)
  })

  // Each plugin works without the other.
  expect((await bundsh(env, 'plugin', 'disable', 'session-info')).code).toBe(0)
  await open(env, async (_page, get) => {
    const answer = await get(MODELS_ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"provider":"openai","models":["gpt-5.6"]}' })
    expect(await answer.json()).toEqual({ models: {} })
  })

  expect((await bundsh(env, 'plugin', 'disable', 'providers')).code).toBe(0)
  await open(env, async (page) => {
    expect(page).not.toContain('@bundsh/providers')
  })
}, 90_000)

test.concurrent('a local server gets requests it understands', async () => {
  const requests: { path: string; key: string | null; body: Record<string, unknown> & { messages: { role: string }[] } }[] = []
  using server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      requests.push({ path: new URL(request.url).pathname, key: request.headers.get('authorization'), body: await request.json() as typeof requests[0]['body'] })
      const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      return new Response(`${chunk({ role: 'assistant', content: 'Hi' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    },
  })
  const { compat, contextWindow } = offers.find(offer => offer.provider === 'ollama')!
  // What the Models page stored for an empty key before the engine had `keyless`. Those profiles must keep working.
  const profile = { apiKeyEnv: 'OLLAMA_API_KEY', api: 'openai-completions', baseURL: `http://127.0.0.1:${server.port}/v1`, displayName: 'Ollama', compat, models: [{ id: 'm', contextWindow }] }
  await directory(freshEnv({ OLLAMA_API_KEY: 'none' }), { provider: 'ollama', model: 'm', cwd: temp() }, [{ id: 'llm-pi-ai', config: { providers: { ollama: profile } } }])
  const { path, key, body } = requests.find(request => request.body.tools)!
  expect([path, key]).toEqual(['/v1/chat/completions', 'Bearer none'])
  expect(body.messages.map(message => message.role)).toContain('system')
  expect(body.messages.map(message => message.role)).not.toContain('developer')
  // OpenAI's own fields, which strict servers refuse.
  for (const field of ['store', 'max_completion_tokens', 'reasoning_effort']) expect(body).not.toHaveProperty(field)
}, 60_000)

/** What the form saves for one model of an Anthropic-compatible endpoint, with Reasoning on. */
function anthropicProfile(baseURL: string, id: string): Record<string, unknown> {
  const ops = buildEndpointOps({
    id: 'claude-gateway', isCatalog: false, api: 'anthropic-messages', baseURL, displayName: 'Gateway', signIn: 'keyless', compat: undefined, headers: undefined, clearHeaders: false,
    models: [{ id, reasoningEfforts: { low: 'low', medium: 'medium', high: 'high' } }], defaultContextWindow: 200_000,
  })
  return Object.fromEntries(ops.flatMap(op => op.op === 'set' ? [[op.path.at(-1), op.value]] : []))
}

// Newer models refuse a thinking budget, and older ones refuse anything else.
for (const [model, effort, thinking] of [['claude-opus-5-6', 'high', 'adaptive'], ['anthropic/claude-opus-4.8', 'high', 'adaptive'], ['claude-haiku-4-5', 'high', 'enabled'], ['claude-opus-5-6', undefined, undefined]] as const) {
  test.concurrent(`${model} on another company's endpoint, with ${effort ?? 'no'} effort chosen, thinks in the way it accepts`, async () => {
    const requests: { tools?: unknown[]; thinking?: { type: string; budget_tokens?: number }; output_config?: { effort: string } }[] = []
    using server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      async fetch(request) {
        requests.push(await request.json() as typeof requests[0])
        const events = [
          { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi' } },
          { type: 'content_block_stop', index: 0 },
          { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
          { type: 'message_stop' },
        ]
        return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
      },
    })
    const profile = { ...anthropicProfile(`http://127.0.0.1:${server.port}`, model), ...effort && { reasoning: effort } }
    await directory(freshEnv(), { provider: 'claude-gateway', model, cwd: temp() }, [{ id: 'llm-pi-ai', config: { providers: { 'claude-gateway': profile } } }])
    const sent = requests.find(request => request.tools)!
    expect(sent.thinking?.type).toBe(thinking)
    if (!thinking) expect(sent.output_config).toBeUndefined()
    else if (thinking === 'adaptive') expect([sent.output_config?.effort, sent.thinking?.budget_tokens]).toEqual(['high', undefined])
    else expect(sent.thinking?.budget_tokens).toBeGreaterThan(0)
  }, 60_000)
}

/** A model server that greets, and keeps what it was sent. */
function greeter() {
  const requests: { path: string; headers: Headers; body: { model: string; tools?: unknown[] } }[] = []
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      requests.push({ path: new URL(request.url).pathname, headers: request.headers, body: await request.json() as typeof requests[0]['body'] })
      const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      return new Response(`${chunk({ role: 'assistant', content: 'Hi' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    },
  })
  return { requests, baseURL: `http://127.0.0.1:${server.port}/v1`, [Symbol.dispose]: () => { void server.stop(true) } }
}

for (const provider of ['opencode', 'opencode-go']) {
  test.concurrent(`${provider} gets the key, one id for the session, and our own name`, async () => {
    using server = greeter()
    // Only the address differs from what the Models page stores, so the engine's own list and headers for OpenCode are used.
    const profile = { apiKeyEnv: 'OPENCODE_API_KEY', baseURL: server.baseURL }
    await directory(freshEnv({ OPENCODE_API_KEY: 'test-key' }), { provider, model: 'glm-5.3', cwd: temp(), messages: ['Hello', 'Again'] }, [{ id: 'llm-pi-ai', config: { providers: { [provider]: profile } } }])
    const turns = server.requests.filter(request => request.body.tools)
    expect(turns.length).toBeGreaterThanOrEqual(2)
    for (const { path, headers, body } of turns) {
      expect([path, body.model, headers.get('authorization')]).toEqual(['/v1/chat/completions', 'glm-5.3', 'Bearer test-key'])
      // OpenCode keeps its free models for its own app. We must not pass for it.
      expect(headers.get('user-agent')).toStartWith('agent-client/')
      expect(headers.get('user-agent')).not.toMatch(/opencode/iu)
      expect(headers.get('x-opencode-client')).toBeNull()
    }
    const sessions = new Set(turns.map(request => request.headers.get('x-opencode-session')))
    expect(sessions.size).toBe(1)
    expect([...sessions][0]).toBeTruthy()
  }, 60_000)
}

test.concurrent('Kilo gets no key when the user has none', async () => {
  using server = greeter()
  const { api, displayName } = offers.find(offer => offer.provider === 'kilo')!
  // What the Models page stores for an empty key. Kilo refuses a made-up one.
  const profile = { keyless: true, api, baseURL: server.baseURL, displayName, models: [{ id: 'kilo-auto/free' }] }
  // A key that belongs to another service, which must not go to Kilo.
  await directory(freshEnv({ OPENAI_API_KEY: 'other-key' }), { provider: 'kilo', model: 'kilo-auto/free', cwd: temp() }, [{ id: 'llm-pi-ai', config: { providers: { kilo: profile } } }])
  const { path, headers, body } = server.requests.find(request => request.body.tools)!
  expect([path, body.model, headers.get('authorization')]).toEqual(['/v1/chat/completions', 'kilo-auto/free', null])
  expect(JSON.stringify([...headers])).not.toContain('other-key')
}, 60_000)

test.concurrent('a long conversation with a local server is summarized before it outgrows the context', async () => {
  const offer = offers.find(offer => offer.provider === 'ollama')!
  const contextWindow = offer.contextWindow!
  const requests: { size: number; summarized: boolean; cut: boolean }[] = []
  using server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const text = await request.text()
      const size = Math.round(text.length / 4)
      const body = JSON.parse(text) as { tools?: unknown; max_tokens?: number }
      // Like a real model, it stops at the output limit: a summary cut there is lost.
      const wanted = 1000
      const written = Math.min(wanted, body.max_tokens ?? wanted)
      if (body.tools) requests.push({ size, summarized: text.includes('automatically generated checkpoint'), cut: written < wanted })
      // Like a server that cuts a long conversation without saying so: the engine must notice the size by itself.
      const usage = { prompt_tokens: Math.min(size, contextWindow - 100), completion_tokens: written, total_tokens: Math.min(size, contextWindow - 100) + written }
      const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta, finish_reason: finish }], ...finish ? { usage } : {} })}\n\n`
      return new Response(`${chunk({ role: 'assistant', content: 'word'.repeat(written) }, null)}${chunk({}, written < wanted ? 'length' : 'stop')}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    },
  })
  const profile = { apiKeyEnv: 'OLLAMA_API_KEY', api: 'openai-completions', baseURL: `http://127.0.0.1:${server.port}/v1`, displayName: 'Ollama', compat: offer.compat, models: [{ id: 'm', contextWindow }] }
  // About 2,000 tokens each, which together exceed the context.
  const messages = Array.from({ length: 12 }, (_, turn) => `${turn} ${'some words '.repeat(730)}`)
  // A home folder of its own: the list of the tester's skills can fill a third of this context.
  await directory(freshEnv({ OLLAMA_API_KEY: 'none', HOME: temp() }), { provider: 'ollama', model: 'm', cwd: temp(), messages }, [{ id: 'llm-pi-ai', config: { providers: { ollama: profile } } }])
  expect(requests.length).toBeGreaterThan(messages.length)
  expect(requests.filter(request => request.cut)).toEqual([])
  expect(requests.at(-1)!.summarized).toBe(true)
  expect(Math.max(...requests.map(request => request.size))).toBeLessThan(contextWindow)
}, 60_000)

test('an icon that is all white or all black is found, so that it gets a tile it can be seen on', () => {
  /** An icon of 100 points: each part is a color with the number of its points, and the rest is empty. */
  const icon = (...parts: [number[], number][]) => {
    const points = parts.flatMap(([color, count]) => Array.from({ length: count }, () => [...color, 255]))
    return [...points, ...Array.from({ length: 100 - points.length }, () => [0, 0, 0, 0])].flat()
  }
  const [white, black, blue] = [[255, 255, 255], [0, 0, 0], [20, 120, 255]]
  expect(toneOf(icon([white, 30]))).toBe('light')
  expect(toneOf(icon([black, 30]))).toBe('dark')
  // Kimi: white with a blue dot.
  expect(toneOf(icon([white, 27], [blue, 3]))).toBe('light')
  expect(toneOf(icon([blue, 30]))).toBeUndefined()
  expect(toneOf(icon([white, 15], [black, 15]))).toBeUndefined()
  // It has a background of its own.
  expect(toneOf(icon([black, 95]))).toBeUndefined()
  expect(toneOf(icon())).toBeUndefined()
})
