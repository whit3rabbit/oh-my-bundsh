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
let listing: object[]

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async () => Response.json({ ok: true, data: catalog }),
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
  const container = window.document.body.appendChild(window.document.createElement('div'))
  root = requireReact('react-dom/client').createRoot(container)
  root.render(requireReact('react').createElement(page))
  await until(() => card('Ollama'))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const view = () => ({ writable: true, namespaces: Object.entries(settings).map(([ns, value]) => ({ ns, value, user: value, base: {}, revision: 1 })) })
const forms = { ensure: async () => {}, getSnapshot: () => ({ view: view() }), acceptView: () => {} }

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
      listConfigurableProviders: call(0, () => ok(catalog.map(({ provider, displayName, shipped }) => ({ provider, displayName, settingsNs: 'llm-pi-ai', declared: !shipped })))),
      discoverModels: call(2, () => ok(listing)),
    },
    models: { catalog: call(0, () => ok({ default: { provider: '', model: '' }, groups: [] })) },
    credentials: {
      describe: call(1, (refs: string[]) => ok(Object.fromEntries(refs.map(ref => [ref, { configured: ref in keys, writable: true }])))),
      set: call(2, (ref: string, value: string) => { keys[ref] = value; return ok(undefined) }),
      unset: call(1, (ref: string) => { delete keys[ref]; return ok(undefined) }),
    },
    settings: {
      mutate: call(3, (ns: string, ops: Op[], _revision: number | undefined) => {
        if (refuse === ns) return { ok: false, error: { message: 'The file is read-only' } }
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
