/** Uses the committed browser half of Session info in jsdom, with a stand-in for the engine. */
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'HTMLElement', 'Node', 'fetch']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const slots = new Map<string, Component>()
/** Every request for earlier entries, which the test answers itself. */
const earlier: ((page: object) => void)[] = []
let window: Window & typeof globalThis
/** The command behind the key for the tab, and the tabs that it opened. */
let command: { resolve(context: { target: null }): { status: string; reason?: string; run?(): void } } | undefined
let pane: object | undefined
const opened: string[] = []

const entry = (seq: number) => ({ kind: 'turn-start', seq, time: seq, type: 'turn/start', turn: seq })

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  const fetch = async (address: string | URL): Promise<Response> => {
    const url = new URL(address, 'http://127.0.0.1/')
    if (url.pathname.endsWith('/state')) return Response.json({ seq: 5, state: 'running', network: null })
    if (!url.pathname.endsWith('/entries')) return new Response('{"error":"not in this test"}', { status: 404 })
    if (url.searchParams.has('before')) return Response.json(await new Promise<object>(resolve => { earlier.push(resolve) }))
    return Response.json(url.searchParams.has('after') ? { entries: [], more: false } : { entries: [entry(4), entry(5)], more: true })
  }
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, fetch })
  const { createElement } = requireReact('react')
  const primitives = {
    SegmentedTabs: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (value: string) => void }) =>
      items.map(({ value, label }) => createElement('button', { key: value, onClick: () => { onChange(value) } }, label)),
    Tooltip: ({ children }: { children: unknown }) => children,
    IconRefreshOutlineRegular: () => null,
    IconInfoOutlineRegular: () => null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'session-info/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    effect: () => {},
    inject: (_names: string[], use: (scope: object) => void) => {
      use({
        effect: (add: () => void) => { add() },
        shortcuts: { register: (added: typeof command) => { command = added } },
        sidebarRight: { commandTarget: () => pane, openTabFromTarget: (kind: string) => { opened.push(kind) } },
      })
    },
    slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: Component) => { slots.set(name, component) } },
  })
})
afterAll(() => {
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})

test('the key opens the tab, and says why when no session is open', () => {
  expect(command!.resolve({ target: null })).toEqual({ status: 'blocked', reason: 'Select a session first' })
  pane = {}
  command!.resolve({ target: null }).run!()
  expect(opened).toEqual(['bundsh-session-info'])
})

test('a second click does not load the same earlier entries again while the session goes on', async () => {
  const root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(slots.get('conversation.view')!, { sessionId: 's' }))
  const button = (label: string): HTMLButtonElement | undefined => [...window.document.querySelectorAll('button')].find(one => [one.textContent, one.getAttribute('aria-label')].includes(label))
  const click = async (label: string): Promise<void> => {
    button(label)!.click()
    await Bun.sleep(50)
  }
  await Bun.sleep(50)
  await click('Trace')
  await click('Load earlier entries')
  // It loads what the session added since, and is done before the earlier entries arrive.
  await click('Refresh')
  await click('Load earlier entries')
  expect(earlier).toHaveLength(1)
  earlier[0]!({ entries: [entry(2), entry(3)], more: true })
  await Bun.sleep(50)
  // Once they are there, the button works again.
  await click('Load earlier entries')
  expect(earlier).toHaveLength(2)
  root.unmount()
})
