import { expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { offers } from '../packages/providers/src/offers.ts'
import { bundsh, freshEnv, launch, temp } from './helpers.ts'

interface Entry { provider: string; displayName: string; declared?: boolean; offer?: { group: string; label?: string; baseURL?: string } }
interface Result { supported: boolean; directory: Entry[] }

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
    if (baseURL) expect(baseURL).not.toMatch(/\/$|\/chat\/completions$|\/messages$/u)
    if (group !== 'local' && !keyless) expect(keyURL).toStartWith('https://')
  }
})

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
  await directory(freshEnv({ OLLAMA_API_KEY: 'none' }), { provider: 'ollama', model: 'm', cwd: temp(), messages }, [{ id: 'llm-pi-ai', config: { providers: { ollama: profile } } }])
  expect(requests.length).toBeGreaterThan(messages.length)
  expect(requests.filter(request => request.cut)).toEqual([])
  expect(requests.at(-1)!.summarized).toBe(true)
  expect(Math.max(...requests.map(request => request.size))).toBeLessThan(contextWindow)
}, 60_000)
