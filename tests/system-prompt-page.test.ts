/** Uses the committed System prompt page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildClient } from '../scripts/build-system-prompt.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown
type Op = { op: string; path: string[]; value?: unknown }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const lib = join(packages, 'system-prompt/lib')
const STANDARD = 'You are the default.\n\nOn {{model}}.'

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let page: { component: Component; inject: () => object }
let value: { text?: string }
let revision: number
let writable: boolean
let ops: Op[]
let listeners: Set<() => void>
/** The engine announces a change before it answers the one who made it. */
let early = false

const view = () => ({ ns: 'bundsh-system-prompt', value, revision })
const remote = {
  $on: (_event: string, listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
  settings: {
    describe: async () => ({ ok: true, value: { writable, namespaces: [view()] } }),
    mutate: async (...args: [string, Op[], number | undefined]) => {
      if (args.length !== 3) throw new Error('mutate() needs three arguments')
      const [ns, [op, ...more], expected] = args
      expect([ns, more, op!.path]).toEqual(['bundsh-system-prompt', [], ['text']])
      if (expected !== revision) return { ok: false, error: { code: 'CONFLICT', message: 'changed elsewhere' } }
      ops.push(op!)
      value = op!.op === 'set' ? { text: op!.value as string } : {}
      revision += 1
      const saved = { ok: true, value: view() }
      if (early) {
        for (const listener of listeners) listener()
        await Bun.sleep(30)
      }
      return saved
    },
  },
}

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async () => Response.json({ text: STANDARD }),
  })
  const React = requireReact('react')
  const primitives = { Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }) }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(lib, 'client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    on: () => () => {}, remote,
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ inject }: { inject: () => object }, component: Component) => { page = { component, inject } },
    },
  })
})
afterAll(() => {
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})
beforeEach(() => {
  value = {}
  revision = 1
  writable = true
  early = false
  ops = []
  listeners = new Set()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent?.slice(0, 800)}`)
}
const show = (): Promise<HTMLTextAreaElement> => {
  root.render(requireReact('react').createElement(page.component, page.inject()))
  return until(() => window.document.querySelector('textarea'))
}
const text = (): string => window.document.body.textContent ?? ''
const state = (): string => window.document.querySelector('[role=status]')?.textContent ?? ''
const button = (label: string) => [...window.document.querySelectorAll('button')].find(({ textContent }) => textContent === label)
const press = async (label: string): Promise<void> => { (await until(() => { const found = button(label); return found?.disabled === false && found })).click() }
function type(field: HTMLTextAreaElement, next: string): void {
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, next)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}

test('shows the default, and saves only what was changed', async () => {
  const field = await show()
  expect(field.value).toBe(STANDARD)
  expect(state()).toBe('Default')
  expect(button('Save')!.disabled).toBe(true)
  expect(button('Reset to default')!.disabled).toBe(true)
  type(field, 'You are Ada.')
  await until(() => state() === 'Not saved')
  expect(ops).toEqual([])
  await press('Save')
  await until(() => state() === 'Customized')
  expect(ops).toEqual([{ op: 'set', path: ['text'], value: 'You are Ada.' }])
  expect(window.document.querySelector('details pre')!.textContent).toBe(STANDARD)
})

test('puts the date where the cursor is', async () => {
  value = { text: 'Today is X.' }
  const field = await show()
  field.setSelectionRange(9, 10)
  await press('Insert date')
  await until(() => field.value === 'Today is {{date}}.' && state() === 'Not saved')
  expect([field.selectionStart, field.selectionEnd]).toEqual([17, 17])
  await press('Undo changes')
  await until(() => field.value === 'Today is X.')
  expect(ops).toEqual([])
})

test('goes back to the default only after a second press, and stores no copy of it', async () => {
  value = { text: 'Mine' }
  const field = await show()
  await press('Reset to default')
  await press('Keep it')
  expect(ops).toEqual([])
  await press('Reset to default')
  await press('Delete my text')
  await until(() => state() === 'Default')
  expect(field.value).toBe(STANDARD)
  expect(ops).toEqual([{ op: 'unset', path: ['text'] }])

  type(field, 'Mine')
  await press('Save')
  await until(() => state() === 'Customized')
  type(field, `${STANDARD}\n`)
  await press('Save')
  await until(() => state() === 'Default')
  expect(ops.at(-1)).toEqual({ op: 'unset', path: ['text'] })
})

test('a save is done also when the page hears of the change before the answer', async () => {
  early = true
  const field = await show()
  type(field, 'You are Ada.')
  await press('Save')
  await until(() => state() === 'Customized')
  // Nothing is left in the field that would hide a later change.
  await Bun.sleep(60)
  value = { text: 'Newer' }
  revision += 1
  for (const listener of listeners) listener()
  await until(() => field.value === 'Newer')
})

test('keeps what was typed when the settings change elsewhere', async () => {
  const field = await show()
  type(field, 'My draft')
  await until(() => state() === 'Not saved')
  value = { text: 'From another tab' }
  revision = 7
  await press('Save')
  await until(() => text().includes('Not saved: changed elsewhere'))
  expect(field.value).toBe('My draft')
  await press('Save')
  await until(() => state() === 'Customized')
  expect(value).toEqual({ text: 'My draft' })

  // Without a draft, the field follows.
  value = { text: 'Newer' }
  for (const listener of listeners) listener()
  await until(() => field.value === 'Newer')
})

test('an empty text can be saved, and a read-only profile cannot be changed', async () => {
  value = { text: 'Mine' }
  const field = await show()
  type(field, '')
  await until(() => text().includes('starts with the instructions of the tools'))
  await press('Save')
  await until(() => value.text === '')
  await until(() => state() === 'Customized')

  writable = false
  for (const listener of listeners) listener()
  await until(() => text().includes('read-only here'))
  expect(field.readOnly).toBe(true)
  for (const label of ['Save', 'Insert date', 'Reset to default']) expect(button(label)!.disabled).toBe(true)
})

test('lib/ matches the source', async () => {
  const out = mkdtempSync(join(tmpdir(), 'bundsh-system-prompt-'))
  try {
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) throw new Error(`lib/${name} is out of date. Run: bun scripts/build-system-prompt.ts`)
    }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}, 60_000)
