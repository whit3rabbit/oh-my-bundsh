/** Uses the committed SSL proxy page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { HeldRequest, ProxyEvent, State } from '../packages/ssl-proxy/src/shared.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node', 'EventSource']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let page: Component
let row: Record<string, unknown>
let root: { render(node: unknown): void; unmount(): void }
let asked: [route: string, body: Record<string, any>][]
let refusal: string | undefined
let stream: { onmessage?: (message: { data: string }) => void; onerror?: () => void; readyState: number }

const off: State = { saved: false, autoStart: false, wantedPort: 0, untouched: [], retired: [], intercept: false, interceptHosts: [], held: [] }
const ca = { saved: false, name: 'BunDSH Local Inspection CA (1)', fingerprint256: 'AA:BB', spkiSha256: 'hash=', notAfter: '2027-01-01T00:00:00.000Z', certPath: '/ca.pem', bundlePath: '/all.pem' }
const on: State = { ...off, port: 8443, ca, login: { user: 'bundsh', password: 'pw' }, env: { HTTPS_PROXY: 'http://bundsh:pw@127.0.0.1:8443', CURL_CA_BUNDLE: '/all.pem' } }
const event = (change: Partial<ProxyEvent> = {}): ProxyEvent => ({ id: 1, at: 1, protocol: 'https', method: 'GET', host: 'a.example', port: 443, state: 'done', status: 200, sent: 0, received: 5, ...change })
const held: HeldRequest = { id: 7, at: 1, protocol: 'https', host: 'a.example', port: 443, method: 'POST', url: 'https://a.example/x', path: '/x', headers: [['Authorization', '[masked-1]'], ['X-One', '1']], body: 'hello', bytes: 5 }
const say = (message: { reset?: true; events?: ProxyEvent[]; state?: State }): void => { stream.onmessage!({ data: JSON.stringify({ events: [], state: off, ...message }) }) }

async function engine(url: string, init?: RequestInit): Promise<Response> {
  const route = url.replace('/api/bundsh-ssl-proxy/', '')
  if (init?.method !== 'POST') return route.startsWith('held') ? Response.json(held) : Response.json({ method: 'GET', url: 'https://a.example/?key=[masked]', requestHeaders: [['Accept', '*/*']], received: { text: '{"a":1}', bytes: 7 } })
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')
  asked.push([route, JSON.parse(String(init.body)) as Record<string, any>])
  if (refusal === undefined) return Response.json({})
  const error = refusal
  refusal = undefined
  return Response.json({ error }, { status: 400 })
}

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  const EventSource = class {
    static CLOSED = 2
    readyState = 1
    constructor() { stream = this }
    close(): void {}
  }
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, fetch: engine, EventSource })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    Input: (props: Record<string, unknown>) => React.createElement('input', props),
    Tag: ({ children }: Record<string, unknown>) => React.createElement('span', {}, children),
    Modal: ({ open, title, description, footer }: Record<string, unknown>) => open ? React.createElement('div', { role: 'dialog', 'aria-label': title }, description, footer) : null,
    SegmentedControl: ({ options, onChange }: Record<string, any>) => React.createElement('div', {}, options.map(({ value, label }: Record<string, string>) => React.createElement('button', { key: value, onClick: () => onChange(value) }, label))),
    Switch: ({ checked, onChange, disabled, label }: Record<string, any>) => React.createElement('button', { role: 'switch', 'aria-label': label, 'aria-checked': checked, disabled, onClick: () => onChange(!checked) }),
    IconEyeOutlineRegular: () => null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'ssl-proxy/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: (options: Record<string, unknown>, component: Component) => { if (options.name === 'main') page = component; else row = options },
    },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})
beforeEach(async () => {
  asked = []
  refusal = undefined
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  stream = { readyState: 0 }
  root.render(requireReact('react').createElement(page))
  await until(() => stream.onmessage)
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const text = (): string => window.document.body.textContent ?? ''
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 200; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 800)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const click = async (label: string): Promise<void> => { (await until(() => all<HTMLButtonElement>('button').find(button => (button.getAttribute('aria-label') ?? button.textContent) === label && !button.disabled))).click() }
const type = async (label: string, value: string): Promise<void> => {
  const field = await until(() => all<HTMLInputElement>('input, textarea').find(input => input.getAttribute('aria-label') === label))
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}

test('is a row on the left, and shows what went through', async () => {
  expect([row.name, (row.label as () => string)()]).toEqual(['sidebar.panellist', 'SSL proxy'])
  say({ reset: true })
  await until(() => text().includes('The proxy is off.'))
  say({ events: [event(), event({ id: 2, host: 'b.example', state: 'failed', error: 'ECONNRESET', refused: true })], state: on })
  await until(() => text().includes('certificate refused'))
  await click('Do not decrypt this host')
  await until(() => asked.length === 1)
  expect(asked[0]).toEqual(['change', { addUntouched: ['b.example'] }])
  await click('Only failed')
  await until(() => !text().includes('a.example'))
  await click('All outcomes')
  await click('a.example')
  await until(() => text().includes('https://a.example/?key=[masked]') && text().includes('"a": 1'))
  stream.onerror!()
  await until(() => text().includes('Trying again'))
})

test('sends only what was changed in a request that waits, and says what is wrong', async () => {
  const { path: _path, headers: _headers, body: _body, bytes: _bytes, ...summary } = held
  say({ reset: true, state: { ...on, intercept: true, held: [summary] } })
  await click('Intercept (1)')
  await type('Content', 'bye')
  refusal = 'This cannot be sent.'
  await click('Forward')
  await until(() => text().includes('This cannot be sent.'))
  // What the user typed is still there.
  await type('Value of X-One', '2')
  await click('Forward')
  await until(() => asked.length === 2)
  expect(asked).toEqual([
    ['decide', { id: 7, action: 'forward', body: 'bye' }],
    ['decide', { id: 7, action: 'forward', body: 'bye', headers: [['Authorization', '[masked-1]'], ['X-One', '2']] }],
  ])
  await click('Drop')
  await until(() => asked.length === 3)
  expect(asked[2]).toEqual(['decide', { id: 7, action: 'drop' }])
})

test('asks before the key is saved, and offers to trust only a saved certificate', async () => {
  say({ reset: true, state: on })
  await click('Setup')
  await until(() => text().includes("export HTTPS_PROXY='http://bundsh:pw@127.0.0.1:8443'"))
  expect(text()).not.toContain('add-trusted-cert')
  await click('Keep the key after a restart')
  await until(() => all('[role=dialog]')[0]?.textContent?.includes('read-only'))
  expect(asked).toEqual([])
  await click('Cancel')
  await click('Keep the key after a restart')
  await click('Save')
  await until(() => asked.length === 1)
  expect(asked[0]).toEqual(['change', { saved: true }])
  say({ state: { ...on, saved: true, ca: { ...ca, saved: true }, retired: ['Old one'] } })
  await until(() => text().includes('add-trusted-cert') && text().includes("-c 'Old one'"))
  await click('Proxy')
  await until(() => asked.length === 2)
  expect(asked[1]).toEqual(['change', { on: false }])
})
