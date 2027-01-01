/** Uses the committed Smart routes page and label in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { keyOf, type Route, type RouteStatus } from '../packages/router/src/shared.ts'
import { fallback } from '../packages/router/src/client/locales.ts'
import { explain, explainCacheLost, explainWindows, formatTokens } from '../packages/router/src/view.ts'
import { buildClient } from '../scripts/build-router.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const lib = join(packages, 'router/lib')

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
const slots: Record<string, { component: Component; inject?: () => object }> = {}
let routes: unknown
let revision: number
let refuse: boolean
let status: RouteStatus | null
/** The engine does not answer. */
let down = false
const windows = { [keyOf({ provider: 'a', model: 'small' })]: 32_000, [keyOf({ provider: 'b', model: 'big' })]: 1_000_000 }

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string) => {
      if (down) throw new TypeError('Failed to fetch')
      return Response.json(url.includes('/windows') ? windows : status)
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    Tooltip: ({ label, children }: Record<string, unknown>) => React.createElement('span', { 'data-tip': label }, children),
    Toast: ({ text }: Record<string, unknown>) => React.createElement('div', { role: 'status' }, text),
    IconWarningOutlineRegular: () => null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(lib, 'client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    on: () => () => {}, remote,
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ name, inject }: { name: string; inject?: () => object }, component: Component) => { slots[name] = { component, inject } },
    },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})

const view = () => ({ ns: 'bundsh-router', value: { routes }, revision })
const remote = {
  $on: () => () => {},
  settings: {
    describe: async () => ({ ok: true, value: { writable: true, namespaces: [view()] } }),
    mutate: async (...args: [string, { op: string; path: string[]; value: unknown }[], number | undefined]) => {
      if (args.length !== 3) throw new Error('mutate() needs three arguments')
      const [ns, ops, expected] = args
      if (refuse || expected !== revision) return { ok: false, error: { code: 'CONFLICT', message: 'changed elsewhere' } }
      expect(ns).toBe('bundsh-router')
      expect(ops.map(({ op, path }) => [op, ...path])).toEqual([['set', 'routes']])
      routes = JSON.parse(JSON.stringify(ops[0]!.value))
      revision += 1
      return { ok: true, value: view() }
    },
  },
  models: {
    catalog: async () => ({ ok: true, value: {
      groups: [
        { id: 'a', name: 'Alpha', models: [{ id: 'small', name: 'Small One' }, { id: 'think', name: 'Thinker', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } }] },
        { id: 'b', name: 'Beta', models: [{ id: 'big', name: 'Big One' }] },
        { id: 'bundsh-router', name: 'Smart routes', models: [{ id: 'everyday', name: 'Everyday' }] },
      ],
      failures: [{ id: 'down', name: 'Down', message: 'offline' }],
    } }),
  },
}

beforeEach(() => {
  routes = []
  revision = 1
  refuse = false
  status = null
  down = false
  const container = window.document.body.appendChild(window.document.createElement('div'))
  root = requireReact('react-dom/client').createRoot(container)
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const show = (slot: string, props: object = {}) => {
  const { component, inject } = slots[slot]!
  root.render(requireReact('react').createElement(component, { ...inject?.(), ...props }))
}
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent?.slice(0, 800)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const text = () => window.document.body.textContent ?? ''
const press = async (label: string) => {
  const found = await until(() => all<HTMLButtonElement>('button').find(button => !button.disabled && (button.getAttribute('aria-label') ?? button.textContent) === label))
  found.click()
}
const field = (label: string) => until(() => all<HTMLInputElement>('input').find(input => input.getAttribute('aria-label') === label && !input.disabled))
function type(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const saved = () => routes as Route[]
const pick = async (level: string, query: string) => {
  await press(`Add a model to ${level}`)
  type(await field('Find a model'), query)
  const choice = await until(() => { const found = all<HTMLButtonElement>('ul button'); return found.length === 1 && found[0] })
  choice.click()
}

test('makes a route out of models from two providers', async () => {
  show('settings.section')
  type(await field('Name of the new route'), 'Everyday work');
  (await until(() => all<HTMLButtonElement>('button').find(button => button.textContent === 'Add route' && !button.disabled))).form!.requestSubmit()
  await until(() => saved().length === 1)
  expect(saved()[0]).toEqual({ id: 'everyday-work', name: 'Everyday work', simple: [], normal: [], hard: [] })

  await pick('Simple', 'alpha small')
  await until(() => saved()[0]!.simple.length === 1)
  await pick('Hard', 'big')
  await until(() => saved()[0]!.hard.length === 1)
  await pick('Hard', 'think')
  await until(() => saved()[0]!.hard.length === 2)
  expect(saved()[0]).toMatchObject({ simple: [{ provider: 'a', model: 'small' }], hard: [{ provider: 'b', model: 'big' }, { provider: 'a', model: 'think' }] })
  await until(() => text().includes('Small One holds 32K tokens and Big One 1M'))
  expect(text()).toContain('again at full price')

  await press('Move Thinker up')
  await until(() => saved()[0]!.hard[0]!.model === 'think')
  const effort = await until(() => all<HTMLSelectElement>('select').find(select => !select.disabled))
  effort.value = 'high'
  effort.dispatchEvent(new window.Event('change', { bubbles: true }))
  await until(() => saved()[0]!.hard[0]!.reasoningEffort === 'high')
  await press('Remove Big One')
  await until(() => saved()[0]!.hard.length === 1)
})

test('a new name keeps the id, and a route goes away only after a second press', async () => {
  routes = [{ id: 'everyday', name: 'Everyday', simple: [{ provider: 'a', model: 'small' }] }]
  show('settings.section')
  const name = await field('Name of the route')
  name.focus()
  name.value = 'Work'
  name.blur()
  await until(() => saved()[0]!.name === 'Work')
  expect(saved()[0]!.id).toBe('everyday')
  await press('Remove Work')
  await until(() => text().includes('will need another model'))
  expect(saved()).toHaveLength(1)
  await press('Remove for good')
  await until(() => saved().length === 0)
})

test('marks a model that is gone, but not one whose provider did not answer, and never offers a route', async () => {
  routes = [{ id: 'r', name: 'R', normal: [{ provider: 'a', model: 'gone' }, { provider: 'down', model: 'unknown' }] }]
  show('settings.section')
  await until(() => text().includes('Not available'))
  expect(text().split('Not available')).toHaveLength(2)
  await press('Add a model to Normal')
  await until(() => all('ul button').length === 3)
  expect(all('ul button').map(button => button.textContent).join()).not.toContain('Everyday')
})

test('says when a change was not saved, and shows what is there', async () => {
  routes = [{ id: 'r', name: 'R', normal: [{ provider: 'b', model: 'big' }] }]
  show('settings.section')
  await until(() => text().includes('Big One'))
  refuse = true
  await press('Remove Big One')
  await until(() => text().includes('Not saved: changed elsewhere'))
  expect(text()).toContain('Big One')
})

const routed = (change: Partial<RouteStatus> = {}): RouteStatus => ({ route: 'everyday', provider: 'b', model: 'big', name: 'Big One', level: 'hard', reasons: ['stack trace'], failed: [], ...change })
const label = (provider: string, running = false, sessionId = 's') => ({
  sessionId, useProjection: () => ({ next: { provider, model: 'everyday' }, lastUsed: null }), useSession: (select: (snapshot: object) => unknown) => select({ running }),
})

test('the label says which model answered and why, only in a session on a route', async () => {
  status = routed({ failed: [{ name: 'Small One', why: 'rate limit' }] })
  show('conversation.input.right', label('b'))
  await Bun.sleep(50)
  expect(text()).toBe('')
  show('conversation.input.right', label('bundsh-router'))
  await until(() => text() === 'Big One')
  expect(all('[data-tip]')[0]!.getAttribute('data-tip')).toBe('Hard: stack trace. Small One failed: rate limit')
})

test('warns once about a lost cache, and not about one from before', async () => {
  status = routed({ cacheLost: { id: 1, from: 'Small One', tokens: 84_200 } })
  show('conversation.input.right', label('bundsh-router'))
  await until(() => text() === 'Big One')
  status = routed({ cacheLost: { id: 2, from: 'Small One', tokens: 84_200 } })
  show('conversation.input.right', label('bundsh-router', true))
  const toast = await until(() => all('[role=status]')[0])
  expect(toast.textContent).toBe('Switched from Small One to Big One. About 84K cached tokens had to be sent again at full price.')
  // Another session has its own history, which is not news either.
  show('conversation.input.right', { ...label('bundsh-router', false, 'other'), key: 'other' })
  await until(() => all('[role=status]').length === 0 && text() === 'Big One')
})

test('the label goes on after the engine did not answer once', async () => {
  status = routed()
  show('conversation.input.right', label('bundsh-router', true))
  await until(() => text() === 'Big One')
  down = true
  await Bun.sleep(2_200)
  down = false
  status = routed({ name: 'Small One', model: 'small' })
  await until(() => text() === 'Small One')
}, 10_000)

test('writes numbers and reasons plainly', () => {
  expect([999, 32_000, 999_600, 1_050_000].map(formatTokens)).toEqual(['999', '32K', '1M', '1.1M'])
  expect(explain(routed({ level: 'normal', reasons: [] }), fallback)).toBe('Normal message')
  expect(explainCacheLost(routed(), fallback)).toBeUndefined()
  const route: Route = { id: 'r', name: 'R', simple: [{ provider: 'b', model: 'big' }], normal: [], hard: [] }
  expect(explainWindows(route, windows, ({ model }) => model, fallback)).toBeUndefined()
})

test('lib/ matches the source', async () => {
  const out = mkdtempSync(join(tmpdir(), 'bundsh-router-'))
  try {
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) throw new Error(`lib/${name} is out of date. Run: bun scripts/build-router.ts`)
    }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}, 60_000)
