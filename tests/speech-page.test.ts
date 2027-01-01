/** Uses the committed Settings > Speech in jsdom, with a stand-in for the engine. Recording and files are in speech-browser.test.ts. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MODELS, type ModelState } from '../packages/speech/src/shared.ts'
import { buildClient } from '../scripts/build-speech.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'EventSource', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const lib = join(packages, 'speech/lib')

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let page: { component: Component; inject: () => object }
let models: Record<string, ModelState>
let language: string
let requests: string[]
let refuse: string | undefined

const remote = {
  $on: () => () => {},
  settings: {
    mutate: async (...args: [string, { op: string; path: string[]; value?: string }[], undefined]) => {
      if (args.length !== 3) throw new Error('mutate() needs three arguments')
      const [ns, [op, ...more]] = args
      expect([ns, more, op!.path]).toEqual(['bundsh-speech', [], ['language']])
      if (refuse !== undefined) return { ok: false, error: { code: 'READ_ONLY', message: refuse } }
      language = op!.op === 'set' ? op!.value! : ''
      return { ok: true }
    },
  },
}

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    // For files of the agent, which speech-browser.test.ts covers.
    EventSource: class { addEventListener(): void {} close(): void {} },
    fetch: async (url: string, init: RequestInit) => {
      const path = url.replace('/bundsh-speech/', '')
      if (init.method === 'POST') {
        expect((init.headers as Record<string, string>)['x-bundsh-speech']).toBe('1')
        requests.push(path)
        const [action, id] = path.split('/') as [string, string]
        models[id] = action === 'download' ? { state: 'missing', received: 12_000_000 } : { state: 'missing' }
      }
      return Response.json({ host: 'models.example', language, models })
    },
  })
  const React = requireReact('react')
  const primitives = { Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }) }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(lib, 'client.js'), 'utf8'))(window)
  const texts: Record<string, Record<string, string>> = {}
  const ctx = {
    remote, conversation: {}, effect: (start: () => unknown) => { start() }, get: () => ({ register: () => () => {} }),
    locale: {
      register: (_ns: string, dicts: Record<string, Record<string, string>>) => { Object.assign(texts, dicts); return () => {} },
      bind: () => (key: string, values: Record<string, unknown> = {}) => texts.en![key]!.replace(/\{(\w+)\}/gu, (_, name: string) => String(values[name])),
      getSnapshot: () => ({ active: 'en' }), subscribe: () => () => {},
    },
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ name, inject }: { name: string; inject: () => object }, component: Component) => { if (name === 'settings.section') page = { component, inject } },
    },
  }
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply(ctx)
})
afterAll(() => {
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})
beforeEach(async () => {
  models = Object.fromEntries(Object.keys(MODELS).map(id => [id, { state: 'missing' }]))
  models['en-ru-uk'] = { state: 'included' }
  models['fr-de'] = { state: 'installed' }
  language = ''
  requests = []
  refuse = undefined
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page.component, page.inject()))
  await until(() => row('ja'))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(5)
  }
  throw new Error(`Never there: ${find}\n${window.document.body.textContent}`)
}
const row = (id: string) => window.document.querySelector<HTMLElement>(`[data-model="${id}"]`)
const button = (id: string) => row(id)?.querySelector('button')
const select = () => window.document.querySelector('select')!
function choose(value: string): void {
  // React listens to the change of the property, not to that of the element.
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(select(), value)
  select().dispatchEvent(new window.Event('change', { bubbles: true }))
}

test('lib is what the build makes of src', async () => {
  const out = mkdtempSync(join(tmpdir(), 'bundsh-speech-'))
  try {
    await buildClient(out)
    expect(readdirSync(lib).sort()).toEqual(readdirSync(out).sort())
    for (const name of readdirSync(out)) expect(readFileSync(join(lib, name), 'utf8') === readFileSync(join(out, name), 'utf8'), name).toBe(true)
  } finally { rmSync(out, { recursive: true, force: true }) }
}, 60_000)

test('each language says whether it is there, and only a click changes that', async () => {
  expect(row('en-ru-uk')!.textContent).toBe('English, Russian, UkrainianIncluded, 33 MB')
  expect(row('fr-de')!.textContent).toBe('French, GermanInstalled, 32 MBRemove')
  expect(window.document.body.textContent).toContain('It comes from models.example, and starts only when you click.')
  expect(button('ja')!.getAttribute('aria-label')).toBe('Download Japanese, 39 MB, from models.example')
  expect(requests).toEqual([])

  button('ja')!.click()
  await until(() => row('ja')!.textContent!.includes('12 of 39 MB'))
  models.ja = { state: 'missing', received: 30_000_000 }
  // The page asks again by itself.
  await until(() => row('ja')!.textContent!.includes('30 of 39 MB'))
  button('ja')!.click()
  await until(() => row('ja')!.textContent === 'Japanese39 MBDownload')
  button('fr-de')!.click()
  await until(() => button('fr-de')!.textContent === 'Download')
  expect(requests).toEqual(['download/ja', 'cancel/ja', 'remove/fr-de'])
})

test('a failed download says why, and can be tried again', async () => {
  button('ja')!.click()
  await until(() => row('ja')!.querySelector('progress'))
  models.ja = { state: 'missing', error: 'The server answered HTTP 503.' }
  expect((await until(() => row('ja')!.querySelector('[role=alert]'))).textContent).toBe('The download failed: The server answered HTTP 503.')
  expect(button('ja')!.textContent).toBe('Download')
})

test('the spoken language is that of the page until the user chooses one', async () => {
  expect(select().selectedOptions[0]!.textContent).toBe('That of the page (English)')
  choose('ja')
  await until(() => window.document.body.textContent!.includes('Japanese is not installed yet. Download it below.'))
  expect(language).toBe('ja')
  choose('')
  await until(() => !window.document.body.textContent!.includes('is not installed yet'))
  expect(language).toBe('')
  refuse = 'The settings are read-only'
  choose('fr')
  await until(() => window.document.body.textContent!.includes('Not saved: The settings are read-only'))
  expect(select().value).toBe('')
})
