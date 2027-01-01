/** Uses the committed Providers page in jsdom, from the engine's own tests: a person fills in the form, and a stand-in for the engine keeps the settings. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { catalog } from '../packages/providers/src/catalog.ts'
import { packages } from './helpers.ts'

interface Op { op: 'set' | 'unset'; path: string[]; value?: unknown }
type Component = (props: Record<string, unknown>) => unknown
interface Profile { apiKeyEnv?: string; keyless?: boolean; baseURL: string; models: { id: string; contextWindow?: number; maxTokens?: number; compat?: unknown }[] }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let page: Component
let root: { render(node: unknown): void; unmount(): void }
let settings: Record<string, Record<string, any>>
let keys: Record<string, string>
let refuse: string | undefined
/** What a server lists that is not in `served`. */
let listing: object[]
/** Counts the writes of each namespace, as the engine does. */
let revisions: Record<string, number>
/** What the shared list says about models, or an error when it cannot be reached. */
let about: Record<string, object> | Error
/** What the page asked the host about the shared list. */
let lists: { route: string; body: Record<string, unknown> }[]
/** What each server lists. An error is a server that fails. */
let served: Record<string, object[] | Error>
let asked: Record<string, unknown>[]
/** The sign-in routes: who is signed in, the attempt on the way, and what the page asked for. */
let signIns: { status: Record<string, object>; attempt: Record<string, unknown> | undefined; calls: { route: string; body: Record<string, unknown> }[]; fail: boolean }
/** The engine answers after this. */
let answer: Promise<void>

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (route: string, init?: { body?: string }) => {
      if (route.endsWith('/catalog')) return Response.json({ ok: true, data: catalog })
      if (route.includes('/oauth/')) return signInRoute(route.split('/oauth/')[1]!, init?.body)
      const body = JSON.parse(init!.body!) as Record<string, unknown>
      lists.push({ route: route.replace('/api/bundsh-providers/', ''), body })
      if (about instanceof Error) throw about
      return Response.json({ models: about })
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', props),
    Modal: ({ children, footer }: Record<string, unknown>) => React.createElement('div', { role: 'dialog' }, children, footer),
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'providers/lib/client.js'), 'utf8'))(window)
  const client = load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name))
  client.apply({
    effect: () => {}, on: () => () => {}, remote: engine(), configForms: { describe: () => forms },
    locale: { register: () => {}, bind: () => (key: string) => key },
    slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: Component) => { if (name === 'settings.section') page = component } },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})

beforeEach(async () => {
  settings = { 'llm-pi-ai': { providers: {} }, 'agent-default-model': {} }
  keys = {}
  refuse = undefined
  listing = [{ id: 'model-a', contextWindow: 65_536 }, { id: 'model-b', contextWindow: 65_536 }]
  revisions = {}
  served = {}
  asked = []
  about = {}
  lists = []
  signIns = { status: {}, attempt: undefined, calls: [], fail: false }
  answer = Promise.resolve()
  const container = window.document.body.appendChild(window.document.createElement('div'))
  root = requireReact('react-dom/client').createRoot(container)
  root.render(requireReact('react').createElement(page))
  await until(() => card('Ollama'))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const view = () => ({ writable: true, namespaces: Object.entries(structuredClone(settings)).map(([ns, value]) => ({ ns, value, user: value, base: {}, revision: revisions[ns] ?? 0 })) })
const forms = { ensure: () => answer, getSnapshot: () => ({ view: view() }), acceptView: () => {} }

/** Refuses a call that leaves an argument out, like the engine's own client. */
function engine() {
  const ok = <T>(value: T) => ({ ok: true, value })
  const call = <A extends unknown[], T>(count: number, run: (...args: A) => T) => async (...args: A) => {
    if (args.length !== count) throw new Error(`expected ${count} argument(s), got ${args.length}`)
    return run(...args)
  }
  return {
    $on: () => () => {},
    llm: {
      listConfigurableProviders: call(0, () => ok(catalog.map(({ provider, displayName, shipped }) => ({
        provider, displayName, settingsNs: 'llm-pi-ai', declared: !shipped, ...provider === 'openrouter' ? { liveListing: true } : {},
      })))),
      discoverModels: call(2, (_ns: string, request: Record<string, unknown>) => {
        asked.push(request)
        const list = served[String(request.provider)] ?? listing
        return list instanceof Error ? { ok: false, error: { message: list.message } } : ok(list)
      }),
    },
    models: { catalog: call(0, () => ok({ default: { provider: '', model: '' }, groups: [] })) },
    credentials: {
      describe: call(1, (refs: string[]) => ok(Object.fromEntries(refs.map(ref => [ref, { configured: ref in keys, writable: true }])))),
      set: call(2, (ref: string, value: string) => { keys[ref] = value; return ok(undefined) }),
      unset: call(1, (ref: string) => { delete keys[ref]; return ok(undefined) }),
    },
    settings: {
      mutate: call(3, (ns: string, ops: Op[], revision: number | undefined) => {
        if (refuse === ns) return { ok: false, error: { message: 'The file is read-only' } }
        if (revision !== undefined && revision !== (revisions[ns] ?? 0)) return { ok: false, error: { code: 'settings/conflict', message: 'conflict' } }
        revisions[ns] = (revisions[ns] ?? 0) + 1
        for (const { op, path, value } of ops) {
          let target = settings[ns] as Record<string, any>
          for (const key of path.slice(0, -1)) target = target[key] ??= {}
          if (op === 'set') target[path.at(-1)!] = value
          else delete target[path.at(-1)!]
        }
        for (const [id, profile] of Object.entries(settings['llm-pi-ai']!.providers as Record<string, Profile>)) {
          if (profile.keyless && profile.apiKeyEnv) return { ok: false, error: { message: `provider "${id}" sets both keyless and apiKeyEnv` } }
        }
        return ok(view())
      }),
    },
  }
}

function signInRoute(route: string, text?: string): Response {
  if (route.startsWith('attempt')) {
    if (signIns.fail) throw new TypeError('connection lost')
    return signIns.attempt ? Response.json({ attempt: signIns.attempt }) : Response.json({}, { status: 404 })
  }
  const body = JSON.parse(text!) as Record<string, unknown>
  if (route === 'status') return Response.json({ status: signIns.status })
  signIns.calls.push({ route, body })
  if (route === 'start') signIns.attempt = { id: 'a', notices: [{ message: 'Open it.', url: 'https://example.com/', code: 'ABC' }], outcome: 'running' }
  if (route === 'cancel') signIns.attempt = { ...signIns.attempt, outcome: 'cancelled' }
  if (route === 'signout') delete signIns.status[String(body.provider)]
  return Response.json({ attemptId: 'a' })
}

async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 200; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent?.slice(0, 600)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const card = (name: string) => all('.bpv-card').find(element => element.querySelector('.bpv-card-name')?.textContent === name)
const button = (text: string, within = '') => until(() => all<HTMLButtonElement>(`${within} button`).find(element => element.textContent === text && !element.disabled))
const errors = () => all('.bpv-banner-err').map(element => element.textContent)
const saved = () => until(() => all('.bpv-banner-ok')[0] ?? (errors().length > 0 && Promise.reject(new Error(errors().join()))))
const ollama = (): Profile => settings['llm-pi-ai']!.providers.ollama

function type(input: HTMLInputElement, text: string): void {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, text)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}
async function choose(model: string): Promise<void> {
  const row = await until(() => all('.bpv-model-row').find(element => element.textContent === model))
  row.querySelector('input')!.click()
  await Bun.sleep(20)
}
async function openOllama(): Promise<void> {
  card('Ollama')!.click();
  (await button('Fetch models')).click()
  await until(() => all('.bpv-model-row').length === 2)
}

test('no provider can be opened before the page knows which ones are set up', async () => {
  const { promise, resolve } = Promise.withResolvers<void>()
  answer = promise
  root.unmount()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page))
  await until(() => window.document.body.textContent?.includes('Loading provider catalog'))
  // The catalog is there after this, and the settings are not.
  await Bun.sleep(100)
  expect(all('.bpv-card')).toEqual([])
  resolve()
  await until(() => card('Ollama'))
})

test('the first provider is saved together with its default model', async () => {
  await openOllama()
  await choose('model-a');
  (await button('Save')).click()
  await saved()
  expect(ollama().models).toEqual([{ id: 'model-a', contextWindow: 65_536 }])
  expect(settings['agent-default-model']).toEqual({ provider: 'ollama', model: 'model-a' })
})

test('a model that was chosen and dropped again does not become the default', async () => {
  await openOllama()
  for (const model of ['model-a', 'model-a', 'model-b']) await choose(model);
  (await button('Save')).click()
  await saved()
  expect(ollama().models.map(({ id }) => id)).toEqual(['model-b'])
  expect(settings['agent-default-model']).toEqual({ provider: 'ollama', model: 'model-b' })
})

test('Enter in a number field saves the number that is in it', async () => {
  await openOllama()
  await choose('model-a')
  const [context, output] = all<HTMLInputElement>('.bpv-model-num')
  type(context!, '8K')
  type(output!, '2K')
  // What a browser does on Enter. The field keeps the focus.
  all<HTMLFormElement>('form')[0]!.requestSubmit()
  await saved()
  expect(ollama().models).toEqual([{ id: 'model-a', contextWindow: 8_000, maxTokens: 2_000 }])
})

test('says when the provider was saved but the default model was not', async () => {
  refuse = 'agent-default-model'
  await openOllama()
  await choose('model-a');
  (await button('Save')).click()
  await until(() => errors().length > 0)
  expect(errors().join()).toBe('Ollama was saved, but the default model was not changed: The file is read-only')
  expect(ollama().models).toHaveLength(1)
})

test('a provider without a key is saved as such, and can get a key later', async () => {
  await openOllama()
  await choose('model-a');
  (await button('Save')).click()
  await saved()
  // Not a made-up key, which hosted services refuse.
  expect(keys).toEqual({})
  expect([ollama().keyless, ollama().apiKeyEnv]).toEqual([true, undefined])
  await until(() => card('Ollama')?.textContent?.includes('Configured') && all('.bpv-banner-ok').length > 0)
  card('Ollama')!.click()
  type(await until(() => all<HTMLInputElement>('#bpv-key')[0]), 'secret-key');
  (await button('Save')).click()
  await until(() => keys.OLLAMA_API_KEY && (ollama().apiKeyEnv ?? (errors().length > 0 && Promise.reject(new Error(errors().join())))))
  expect(keys).toEqual({ OLLAMA_API_KEY: 'secret-key' })
  expect([ollama().keyless, ollama().apiKeyEnv]).toEqual([false, 'OLLAMA_API_KEY'])
})

test('a new provider uses a key that is already stored for it', async () => {
  keys.OLLAMA_API_KEY = 'stored-key'
  await openOllama()
  await choose('model-a');
  (await button('Save')).click()
  await saved()
  expect(keys).toEqual({ OLLAMA_API_KEY: 'stored-key' })
  expect([ollama().keyless, ollama().apiKeyEnv]).toEqual([undefined, 'OLLAMA_API_KEY'])
})

test('removing a provider removes its settings and its key', async () => {
  await openOllama()
  type(all<HTMLInputElement>('#bpv-key')[0]!, 'secret-key')
  await choose('model-a');
  (await button('Save')).click()
  await saved()
  expect(Object.keys(keys)).toEqual(['OLLAMA_API_KEY'])
  await until(() => card('Ollama')?.textContent?.includes('Configured'))
  card('Ollama')!.click();
  (await button('Remove')).click();
  (await button('Remove', '[role=dialog]')).click()
  await until(() => card('Ollama') ?? (errors().length > 0 && Promise.reject(new Error(errors().join()))))
  expect(ollama()).toBeUndefined()
  expect(keys).toEqual({})
})

test('only an offer of free models is marked as free', async () => {
  const chips = async (query: string, name: string): Promise<Record<string, string>> => {
    type(all<HTMLInputElement>('.bpv-search')[0]!, query);
    (await until(() => card(name))).click()
    const row = await until(() => all('.bpv-chip-row')[0])
    const found = Object.fromEntries([...row.children].map(chip => [chip.textContent, chip.className.replace('bpv-badge', '').trim()]));
    (await button('Cancel')).click()
    await until(() => all('.bpv-search')[0])
    return found
  }
  expect(await chips('opencode', 'OpenCode Zen')).toEqual({ 'paid models only': '', 'free ones need the OpenCode app': 'bpv-badge-warn' })
  expect(await chips('kilo', 'Kilo Gateway')).toEqual({ 'free models without a key': 'bpv-badge-free', 'prompts may be logged': 'bpv-badge-warn' })
})

const efforts = { low: 'low', medium: 'medium', high: 'high' }

test('models that are known are filled in for a hosted provider, fetched or typed', async () => {
  keys.UMANS_API_KEY = 'stored-key'
  listing = [{ id: 'claude-opus-5-6' }, { id: 'claude-sonnet-5-6', contextWindow: 200_000 }, { id: 'their-own' }]
  type(all<HTMLInputElement>('.bpv-search')[0]!, 'umans');
  (await until(() => card('Umans AI'))).click()
  type(await until(() => all<HTMLInputElement>('#bpv-key')[0]), 'secret-key');
  (await button('Fetch models')).click()
  await until(() => all('.bpv-model-row').length === 3)
  for (const { id } of listing as { id: string }[]) await choose(id)
  type(await until(() => all<HTMLInputElement>('input[placeholder*="odel ID"]')[0]), 'claude-haiku-4-5');
  (await button('Add')).click()
  await until(() => all('.bpv-model-row').length === 4);
  (await button('Save')).click()
  await saved()
  const known = { input: ['text', 'image'], reasoningEfforts: efforts }
  expect(settings['llm-pi-ai']!.providers.umans.models).toEqual([
    { id: 'claude-opus-5-6', contextWindow: 1_000_000, ...known, compat: { forceAdaptiveThinking: true } },
    { id: 'claude-sonnet-5-6', contextWindow: 200_000, ...known, compat: { forceAdaptiveThinking: true } },
    { id: 'their-own', contextWindow: 128_000 },
    { id: 'claude-haiku-4-5', contextWindow: 200_000, ...known },
  ])
})

test('a local server is not said to serve all that the model supports', async () => {
  listing = [{ id: 'qwen3.8-27b' }, { id: 'model-b' }]
  await openOllama()
  await choose('qwen3.8-27b');
  (await button('Save')).click()
  await saved()
  expect(ollama().models).toEqual([{ id: 'qwen3.8-27b', contextWindow: 32_768 }])
})

test('only the form of a local server says to raise its context, and how for Ollama', async () => {
  const hint = () => all('.bpv-hint').map(element => element.textContent ?? '').find(text => text.includes('at least 32K'))
  const back = async () => {
    (await until(() => all('button').find(element => element.textContent?.includes('Back to Providers')))).click()
    await until(() => card('Ollama'))
  }
  card('Ollama')!.click()
  expect(await until(hint)).toContain('OLLAMA_CONTEXT_LENGTH=32768 ollama serve')
  await back()
  card('LM Studio')!.click()
  expect(await until(hint)).not.toContain('Ollama')
  await back()
  card('OpenRouter')!.click()
  await until(() => all('#bpv-key')[0])
  expect(hint()).toBeUndefined()
})

/** Saves providers behind the page's back, then shows the page anew on its Configured tab. */
async function configured(providers: Record<string, object>): Promise<void> {
  settings['llm-pi-ai']!.providers = providers
  root.unmount()
  window.document.body.replaceChildren()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page));
  (await until(() => all('.bpv-tab').find(tab => tab.textContent === `Configured${Object.keys(providers).length}`))).click()
  await until(() => all('.bpv-card').length === Object.keys(providers).length)
}
const rows = (group: string) => all(`[role=group][aria-label^="${group}"] label`).map(row => row.textContent)
async function tick(text: string): Promise<void> {
  (await until(() => all('[role=group] label').find(row => row.textContent === text))).querySelector('input')!.click()
  await Bun.sleep(20)
}
const refreshView = () => until(() => all('.bpv-detail-title').find(title => title.textContent === 'Refresh models'))

/** One model of each kind, with fields that only a person can have added. */
const edited = () => ({
  api: 'openai-completions', baseURL: 'http://127.0.0.1:11434/v1', keyless: true, displayName: 'My Ollama', headers: { 'X-Mine': 'yes' }, compat: { supportsStore: false },
  models: [
    { id: 'typed', name: 'Mine', contextWindow: 8_000, maxTokens: 2_000, reasoningEfforts: { high: 'max' } },
    { id: 'gone', contextWindow: 32_768 },
    { id: 'same', contextWindow: 32_768, input: ['text', 'image'] },
  ],
})
const listed = [{ id: 'typed', contextWindow: 64_000, maxTokens: 4_000 }, { id: 'same' }, { id: 'fresh', name: 'Fresh' }, { id: 'other', contextWindow: 16_000 }]

test('Refresh shows new, changed and missing models, and saves only what is ticked', async () => {
  await configured({ ollama: edited() })
  served.ollama = listed
  await Bun.sleep(50)
  // Nothing without a click.
  expect(asked).toEqual([]);
  (await button('Refresh')).click()
  await refreshView()
  // The key stays with the engine.
  expect(asked).toEqual([{ provider: 'ollama', baseURL: 'http://127.0.0.1:11434/v1', api: 'openai-completions' }])
  expect(rows('New')).toEqual(['Fresh (fresh)', 'other'])
  expect(rows('Changed limits')).toEqual(['typed: context 8K → 64K', 'typed: max output 2K → 4K'])
  expect(rows('Missing')).toEqual(['gone'])
  expect(all<HTMLInputElement>('[role=group] input').some(input => input.checked)).toBe(false)
  expect(all<HTMLButtonElement>('button').find(element => element.textContent === 'Save')!.disabled).toBe(true)
  for (const row of ['Fresh (fresh)', 'typed: max output 2K → 4K']) await tick(row);
  (await button('Save')).click()
  await saved()
  const before = edited()
  expect(ollama() as object).toEqual({
    ...before,
    models: [{ ...before.models[0]!, maxTokens: 4_000 }, before.models[1]!, before.models[2]!, { id: 'fresh', name: 'Fresh', contextWindow: 32_768 }],
  })
})

test('Refresh completes a new model as the form does', async () => {
  await configured({ umans: { api: 'anthropic-messages', baseURL: 'https://api.code.umans.ai', apiKeyEnv: 'UMANS_API_KEY', models: [{ id: 'old' }] } })
  served.umans = [{ id: 'old' }, { id: 'claude-opus-5-6' }];
  (await button('Refresh')).click()
  await refreshView()
  await tick('claude-opus-5-6');
  (await button('Save')).click()
  await saved()
  expect(settings['llm-pi-ai']!.providers.umans.models).toEqual([
    { id: 'old' },
    { id: 'claude-opus-5-6', contextWindow: 1_000_000, input: ['text', 'image'], reasoningEfforts: efforts, compat: { forceAdaptiveThinking: true } },
  ])
})

test('Refresh removes a missing model only when it is ticked, and never the last one', async () => {
  await configured({ ollama: { ...edited(), models: [{ id: 'gone' }, { id: 'also-gone' }] } })
  served.ollama = [{ id: 'fresh' }];
  (await button('Refresh')).click()
  await refreshView()
  for (const row of ['gone', 'also-gone']) await tick(row);
  (await button('Save')).click()
  await until(() => errors().length > 0)
  expect(errors()).toEqual(['Keep at least one model of My Ollama, or remove the provider instead.'])
  expect(ollama().models).toHaveLength(2)
  await tick('gone');
  (await button('Save')).click()
  await saved()
  expect(ollama().models).toEqual([{ id: 'gone' }])
})

test('Refresh changes nothing after an empty reply', async () => {
  await configured({ ollama: edited() })
  served.ollama = [];
  (await button('Refresh')).click()
  await refreshView()
  expect(window.document.body.textContent).toContain('The server listed no models. Nothing changes.')
  expect(all('[role=group]')).toEqual([])
  expect(ollama()).toEqual(edited())
})

test('Refresh does not overwrite settings that changed while its result was on the page', async () => {
  await configured({ ollama: edited() })
  served.ollama = listed;
  (await button('Refresh')).click()
  await refreshView()
  await tick('gone')
  ollama().models.push({ id: 'added-elsewhere' })
  revisions['llm-pi-ai'] = 1
  // The second try must fail too: what changed was still not compared.
  for (let tries = 0; tries < 2; tries++) {
    (await button('Save')).click()
    await Bun.sleep(50)
    expect(errors()).toEqual(['Settings changed elsewhere. Go back and refresh again to retry.'])
  }
  expect(ollama().models.map(({ id }) => id)).toEqual(['typed', 'gone', 'same', 'added-elsewhere']);
  (await button('Cancel')).click();
  (await button('Refresh')).click()
  await refreshView()
  await tick('gone');
  (await button('Save')).click()
  await saved()
  expect(ollama().models.map(({ id }) => id)).toEqual(['typed', 'same', 'added-elsewhere'])
})

test('Refresh all asks every server it can, and one that fails does not stop the others', async () => {
  const profile = (port: number) => ({ api: 'openai-completions', baseURL: `http://127.0.0.1:${port}/v1`, keyless: true, models: [{ id: 'old' }] })
  // The engine ships the models of Groq, and those of OpenRouter too, but OpenRouter is asked all the same.
  await configured({ ollama: profile(1), vllm: profile(2), litellm: profile(3), groq: { apiKeyEnv: 'GROQ_API_KEY' }, openrouter: { apiKeyEnv: 'OPENROUTER_API_KEY' } })
  expect(all('.bpv-cell').find(cell => cell.contains(card('Groq')!))!.querySelector('.bpv-cell-foot')!.textContent).toBe('Updated with the engine')
  Object.assign(served, { ollama: [{ id: 'old' }, { id: 'new-a' }], vllm: new Error('could not reach vllm'), litellm: [{ id: 'old' }, { id: 'new-b' }], openrouter: [{ id: 'free' }] });
  (await button('Refresh all (4)')).click()
  await refreshView()
  expect(asked.map(({ provider }) => provider).sort()).toEqual(['litellm', 'ollama', 'openrouter', 'vllm'])
  expect(asked.find(({ provider }) => provider === 'openrouter')).toEqual({ provider: 'openrouter' })
  expect(errors()).toEqual(['could not reach vllm'])
  for (const row of ['new-a', 'new-b']) await tick(row);
  (await button('Save')).click()
  // Not saved(), which the failed server's message would stop.
  await until(() => all('.bpv-banner-ok')[0])
  const { providers } = settings['llm-pi-ai']! as { providers: Record<string, Profile> }
  expect(providers.ollama!.models).toEqual([{ id: 'old' }, { id: 'new-a', contextWindow: 32_768 }])
  expect(providers.litellm!.models).toEqual([{ id: 'old' }, { id: 'new-b', contextWindow: 128_000 }])
  expect(providers.vllm).toEqual(profile(2))
  expect(providers.openrouter).toEqual({ apiKeyEnv: 'OPENROUTER_API_KEY' } as unknown as Profile)
})

const newClaude = { price: { input: 5, output: 25 }, facts: [700_000, 'ria'] }

test('prices are beside the models, and the list fills in a model that the engine does not know', async () => {
  about = { 'claude-next-9': newClaude, 'claude-opus-5-6': { price: { input: 0.125, output: 0 }, facts: [1, ''] }, typed: { facts: [9_000, ''] } }
  keys.UMANS_API_KEY = 'stored-key'
  listing = [{ id: 'claude-next-9' }, { id: 'claude-opus-5-6' }, { id: 'constructor' }]
  type(all<HTMLInputElement>('.bpv-search')[0]!, 'umans');
  (await until(() => card('Umans AI'))).click()
  type(await until(() => all<HTMLInputElement>('#bpv-key')[0]), 'secret-key');
  (await button('Fetch models')).click()
  await until(() => all('.bpv-model-row').length === 3)
  // Only what is known is shown. A price of nothing would say that the model is free.
  expect(all('.bpv-model-row').map(row => row.querySelector('.bpv-model-price')?.textContent)).toEqual(['$5 in, $25 out', '$0.125 in, $0 out', undefined])
  expect(lists).toEqual([{ route: 'models', body: { provider: 'umans', baseURL: 'https://api.code.umans.ai', models: ['claude-next-9', 'claude-opus-5-6', 'constructor'] } }])
  for (const id of ['claude-next-9', 'claude-opus-5-6']) (await until(() => all('.bpv-model-row').find(row => row.querySelector('.bpv-model-id')?.textContent === id))).querySelector('input')!.click()
  type(await until(() => all<HTMLInputElement>('input[placeholder*="odel ID"]')[0]), 'typed');
  (await button('Add')).click()
  await until(() => all('.bpv-model-row').length === 4);
  (await button('Save')).click()
  await saved()
  const known = { input: ['text', 'image'], reasoningEfforts: efforts, compat: { forceAdaptiveThinking: true } }
  expect(settings['llm-pi-ai']!.providers.umans.models).toEqual([
    { id: 'claude-next-9', contextWindow: 700_000, ...known },
    // What the engine knows comes before the list.
    { id: 'claude-opus-5-6', contextWindow: 1_000_000, ...known },
    { id: 'typed', contextWindow: 9_000 },
  ])
})

test('a local server gets nothing from the list but a price of the user', async () => {
  about = { 'model-a': { price: { input: 1, output: 2 }, facts: [700_000, 'ri'] } }
  listing = [{ id: 'model-a' }, { id: 'model-b' }]
  await openOllama()
  expect(all('.bpv-model-price').map(price => price.textContent)).toEqual(['$1 in, $2 out'])
  all('.bpv-model-row')[0]!.querySelector('input')!.click();
  (await button('Save')).click()
  await saved()
  expect(ollama().models).toEqual([{ id: 'model-a', contextWindow: 32_768 }])
})

test('Refresh asks for a newer list, but not for a server on this machine', async () => {
  const [remote, local] = [
    { api: 'anthropic-messages', baseURL: 'https://api.code.umans.ai', apiKeyEnv: 'UMANS_API_KEY', models: [{ id: 'old' }] },
    { api: 'openai-completions', baseURL: 'http://127.0.0.1:1/v1', keyless: true, models: [{ id: 'old' }] },
  ]
  // Ollama on another computer at home is no reason to go online either.
  await configured({ litellm: local, ollama: { ...local, baseURL: 'http://192.168.1.5:11434/v1' } });
  (await button('Refresh all (2)')).click()
  await refreshView()
  expect(lists.map(({ route }) => route)).toEqual(['models', 'models'])

  about = { 'claude-next-9': newClaude }
  lists = []
  served.umans = [{ id: 'old' }, { id: 'claude-next-9' }]
  await configured({ umans: remote });
  (await button('Refresh')).click()
  await refreshView()
  // The newer list first, or the page would show the old one.
  expect(lists.map(({ route }) => route)).toEqual(['models/refresh', 'models'])
  expect(rows('New')).toEqual(['claude-next-9$5 in, $25 out'])
  await tick('claude-next-9$5 in, $25 out');
  (await button('Save')).click()
  await saved()
  expect(settings['llm-pi-ai']!.providers.umans.models[1]).toEqual({ id: 'claude-next-9', contextWindow: 700_000, input: ['text', 'image'], reasoningEfforts: efforts, compat: { forceAdaptiveThinking: true } })
})

test('Refresh works without the list', async () => {
  about = new Error('no session-info')
  await configured({ umans: { api: 'anthropic-messages', baseURL: 'https://api.code.umans.ai', apiKeyEnv: 'UMANS_API_KEY', models: [{ id: 'old' }] } })
  served.umans = [{ id: 'old' }, { id: 'claude-next-9' }];
  (await button('Refresh')).click()
  await refreshView()
  expect(errors()).toEqual([])
  expect(rows('New')).toEqual(['claude-next-9'])
})

const KILO = 'Kilo Code (subscription)'
const profileOf = (id: string): Profile & { baseURL: string } => settings['llm-pi-ai']!.providers[id]
/** Long groups show only their first entries, so this searches. */
async function openCard(name: string): Promise<void> {
  type(await until(() => all<HTMLInputElement>('input[type=search], .bpv-search input, input.bpv-search')[0]), name);
  (await until(() => card(name))).click()
}
const accept = async () => { (await until(() => all<HTMLInputElement>('.bpv-tos-accept input')[0])).click() }
const called = () => signIns.calls.map(({ route }) => route)

test('a sign-in starts only after its warning is accepted, and its models are then saved without a key', async () => {
  await openCard(KILO)
  const start = await until(() => all<HTMLButtonElement>('button').find(({ textContent }) => textContent === 'Start sign-in'))
  expect(start.disabled).toBe(true)
  // Neither a key nor another address can be given: the sign-in would not go there.
  expect(all('#bpv-key')).toEqual([])
  expect(all<HTMLInputElement>('#bpv-url')[0]!.disabled).toBe(true)
  // Kilo has no way to check a token that is pasted.
  expect(window.document.body.textContent).not.toContain('Use a saved credential')
  await accept();
  (await button('Start sign-in')).click()
  await until(() => all('.bpv-oauth-code').find(({ textContent }) => textContent === 'ABC'))
  signIns.status = { kilocode: { signedIn: true, account: 'ada@example.com' } }
  // One lost poll is not the end of it.
  signIns.fail = true
  await Bun.sleep(1_600)
  signIns.fail = false
  signIns.attempt = { ...signIns.attempt, outcome: 'authorized' }
  await until(() => window.document.body.textContent?.includes('Signed in as ada@example.com'));
  (await button('Save')).click()
  await until(() => all('.bpv-card').length > 0)
  const { models, ...profile } = profileOf('kilocode')
  expect(profile).toMatchObject({ baseURL: 'https://api.kilo.ai/api/openrouter' })
  expect([profile.keyless, profile.apiKeyEnv]).toEqual([undefined, undefined])
  expect(models.map(({ id }) => id)).toContain('anthropic/claude-opus-5')
  for (const { id, contextWindow } of models) expect(contextWindow, id).toBeGreaterThan(0)
  // A fetch would carry no sign-in.
  expect(all('button').some(({ textContent }) => textContent?.startsWith('Refresh all'))).toBe(false)
  expect(asked).toEqual([])
}, 15_000)

test('a sign-in that failed can be tried again, and leaving the form ends one', async () => {
  await openCard(KILO)
  await accept();
  (await button('Start sign-in')).click()
  await until(() => all('.bpv-oauth-code')[0])
  signIns.attempt = { ...signIns.attempt, outcome: 'failed', error: 'Kilo said no.' }
  await until(() => errors().includes('Kilo said no.'));
  (await button('Start sign-in')).click()
  await until(() => all('.bpv-oauth-code')[0]);
  (await button('Cancel sign-in')).click()
  await until(() => window.document.body.textContent?.includes('The sign-in was cancelled.'));
  (await button('Start sign-in')).click()
  await until(() => all('.bpv-oauth-code')[0])
  expect(called()).toEqual(['start', 'start', 'cancel', 'start']);
  (await until(() => all<HTMLButtonElement>('.bpv-back-btn')[0])).click()
  await until(() => called().length === 5)
  expect(called().at(-1)).toBe('cancel')
}, 15_000)

test('a saved credential needs the same yes, and removing the provider signs out', async () => {
  await openCard('Mistral Vibe (subscription)');
  (await until(() => all<HTMLButtonElement>('.bpv-oauth-import button')[0])).click()
  const field = await until(() => all<HTMLInputElement>('.bpv-oauth-import input')[0])
  type(field, 'a-token')
  await Bun.sleep(50)
  expect(all<HTMLButtonElement>('.bpv-oauth-import button').find(({ textContent }) => textContent === 'Use it')!.disabled).toBe(true)
  await accept()
  signIns.status = { 'mistral-vibe': { signedIn: true } };
  (await button('Use it')).click()
  await until(() => called().includes('import'));
  (await button('Save')).click()
  await saved()
  await until(() => card('Mistral Vibe (subscription)')?.textContent?.includes('Configured'))
  card('Mistral Vibe (subscription)')!.click();
  (await button('Remove')).click();
  (await button('Remove', '[role=dialog]')).click()
  await until(() => called().includes('signout'))
  expect(profileOf('mistral-vibe')).toBeUndefined()
})

test('a provider with both ways keeps its key field, and needs no key once signed in', async () => {
  const name = catalog.find(({ provider }) => provider === 'xai')!.displayName
  card(name)!.click()
  type(await until(() => all<HTMLInputElement>('#bpv-key')[0]), 'xai-key');
  (await button('Save')).click()
  await saved()
  expect(keys).toEqual({ XAI_API_KEY: 'xai-key' })
  settings['llm-pi-ai']!.providers = {}
  keys = {}
  signIns.status = { xai: { signedIn: true } }
  root.unmount()
  window.document.body.replaceChildren()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page));
  (await until(() => card(name))).click()
  await until(() => all('.bpv-badge-ok').find(({ textContent }) => textContent === 'Signed in'));
  (await button('Save')).click()
  await saved()
  // `keyless` would make the engine ignore its own sign-in.
  expect([profileOf('xai').keyless, profileOf('xai').apiKeyEnv]).toEqual([undefined, undefined])
})

test('a provider of the user does not become a subscription by its name', async () => {
  (await button('+ Custom provider')).click()
  type(await until(() => all<HTMLInputElement>('#bpv-url')[0]), 'https://example.com/v1')
  type(all<HTMLInputElement>('#bpv-name')[0]!, 'Cline')
  const manual = await until(() => all<HTMLInputElement>('.bpv-model-add input')[0])
  type(manual, 'm');
  (await button('Add')).click()
  await until(() => all('.bpv-model-row').length === 1);
  (await button('Save')).click()
  await saved()
  expect(Object.keys(settings['llm-pi-ai']!.providers)).toEqual(['cline-2'])
})

test('Escape closes the form only while nothing would be lost, and every field has a name', async () => {
  const escape = (): boolean => all('.bpv-detail')[0]!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  card('Ollama')!.click()
  await until(() => all('.bpv-detail').length > 0)
  escape()
  // The keyboard goes on from the card.
  await until(() => card('Ollama') && window.document.activeElement === card('Ollama'))

  await openOllama()
  await choose('model-a')
  const unnamed = all<HTMLInputElement>('.bpv-detail :is(input, select, textarea)')
    .filter(field => !field.labels?.length && !field.getAttribute('aria-label') && !field.getAttribute('aria-labelledby'))
  expect(unnamed.map(field => field.outerHTML)).toEqual([])
  type(await until(() => all<HTMLInputElement>('#bpv-key')[0]), 'typed-key')
  // The engine's Settings dialog closes, and the form with it, unless the key is marked as used.
  expect(escape()).toBe(false)
  await Bun.sleep(30)
  expect(all<HTMLInputElement>('#bpv-key')[0]?.value).toBe('typed-key')
})
