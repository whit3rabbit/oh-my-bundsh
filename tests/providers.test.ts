import { expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { offers } from '../packages/providers/src/offers.ts'
import { bundsh, freshEnv, launch, temp } from './helpers.ts'

interface Entry { provider: string; displayName: string; declared?: boolean; offer?: { group: string; label?: string; baseURL?: string } }
interface Result { supported: boolean; directory: Entry[] }

/** Start the Web UI with the fixture that reads the provider directory. */
async function directory(env = freshEnv(), ask?: { provider: string; model: string; cwd: string }, rows: object[] = []): Promise<Result> {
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
  for (const { provider, api, baseURL, keyURL, keyless, group } of offers) {
    expect(provider).toMatch(/^[a-z][a-z0-9-]*$/u)
    expect(Boolean(api)).toBe(Boolean(baseURL))
    // A key must not travel in the clear, except to this machine.
    if (baseURL) expect(baseURL).toMatch(/^(?:https:\/\/|http:\/\/127\.0\.0\.1:)/u)
    if (group === 'local') expect(baseURL).toStartWith('http://127.0.0.1:')
    if (keyless) expect(baseURL).toStartWith('http://127.0.0.1:')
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
  // What the Models page stores for this offer when the key is left empty.
  const profile = { apiKeyEnv: 'OLLAMA_API_KEY', api: 'openai-completions', baseURL: `http://127.0.0.1:${server.port}/v1`, displayName: 'Ollama', compat, models: [{ id: 'm', contextWindow }] }
  await directory(freshEnv({ OLLAMA_API_KEY: 'none' }), { provider: 'ollama', model: 'm', cwd: temp() }, [{ id: 'llm-pi-ai', config: { providers: { ollama: profile } } }])
  const { path, key, body } = requests.find(request => request.body.tools)!
  expect([path, key]).toEqual(['/v1/chat/completions', 'Bearer none'])
  expect(body.messages.map(message => message.role)).toContain('system')
  expect(body.messages.map(message => message.role)).not.toContain('developer')
  // OpenAI's own fields, which strict servers refuse.
  for (const field of ['store', 'max_completion_tokens', 'reasoning_effort']) expect(body).not.toHaveProperty(field)
}, 60_000)
