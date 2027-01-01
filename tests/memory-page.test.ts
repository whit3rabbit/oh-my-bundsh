/** Uses the committed Memory page and the row below an answer in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { GLOBAL, NOTES_ROUTE, SESSION_ROUTE, type Change, type Note, type Project } from '../packages/memory/src/shared.ts'
import { zh, type Key } from '../packages/memory/src/client/locales.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown
interface Part { component: Component; inject: (session: string) => object }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
const parts: Record<string, Part> = {}
let notes: Note[]
let projects: Project[] | undefined
let off: boolean
let background: boolean
let due: number | undefined
let changes: Change[]
let refusal: { status: number; message: string } | undefined
let asked: string[]
let session = 0

const PROJECT = 'app-123'
const note = (name: string, more: Partial<Note> = {}): Note => ({
  key: GLOBAL, name, description: `About ${name}`, type: 'feedback', text: '', created: '2026-12-01T10:00:00.000Z', updated: '2026-12-01T10:00:00.000Z', by: 'agent', version: `v-${name}`, ...more,
})

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string, init?: { body?: string }) => {
      asked.push(url)
      if (init?.body !== undefined) {
        if (refusal) return Response.json({ error: refusal.message }, { status: refusal.status })
        const change = JSON.parse(init.body) as Change
        changes.push(change)
        if (change.action === 'delete') notes = notes.filter(({ name }) => name !== change.name)
        if (change.action === 'clear') notes = notes.filter(({ key }) => key !== change.key)
        if (change.action === 'edit') notes = notes.map(one => one.name === change.name ? { ...one, description: change.description, text: change.text, version: 'next' } : one)
        if (change.action === 'add') notes = [...notes, note('added', { key: change.key, description: change.description, by: 'user' })]
        if (change.action === 'background') background = change.on
        if (change.action === 'project') off = !change.on
        return Response.json({})
      }
      if (url.startsWith(SESSION_ROUTE)) return Response.json({ notes, ...due !== undefined && { due } })
      expect(url).toStartWith(NOTES_ROUTE)
      const key = new URL(url, 'http://127.0.0.1/').searchParams.get('key')
      const of = (wanted: string | null): Note[] => notes.filter(one => one.key === wanted)
      return Response.json({
        folder: '/home/me/.bundsh/memory', background, projects: projects ?? [{ key: PROJECT, path: '/work/app', notes: of(PROJECT).length, off }], global: of(GLOBAL).length, notes: of(key),
        broken: key === GLOBAL ? [] : [{ file: '/x/bad.md', problem: 'It is too large.' }],
      })
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    Switch: ({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) =>
      React.createElement('button', { type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled, onClick: () => { onChange(!checked) } }),
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'memory/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ name, inject }: { name: string } & Pick<Part, 'inject'>, component: Component) => { parts[name] = { component, inject } },
    },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})
beforeEach(() => {
  notes = []
  projects = undefined
  off = false
  background = true
  due = undefined
  changes = []
  asked = []
  refusal = undefined
  session += 1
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
  throw new Error(`Not on the page, which says: ${text().slice(0, 800)}`)
}
const text = (): string => window.document.body.textContent ?? ''
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const nameOf = (element: HTMLElement): string => element.getAttribute('aria-label') ?? element.textContent ?? ''
const button = (name: string) => all<HTMLButtonElement>('button').find(element => nameOf(element) === name && !element.disabled)
const press = async (name: string): Promise<void> => { (await until(() => button(name))).click() }
function type(field: HTMLElement, next: string): void {
  const kind = { INPUT: window.HTMLInputElement, TEXTAREA: window.HTMLTextAreaElement, SELECT: window.HTMLSelectElement }[field.tagName] as typeof HTMLInputElement
  Object.getOwnPropertyDescriptor(kind.prototype, 'value')!.set!.call(field, next)
  field.dispatchEvent(new window.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
const submit = (): void => { all('form')[0]!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })) }
const show = (extra: Record<string, unknown> = {}): void => {
  const { component, inject } = parts['settings.section'] as Part
  root.render(requireReact('react').createElement(component, { ...inject(''), ...extra }))
}
/** One row for each turn of the session. */
const chat = (...turns: { turn: number; end?: number }[]): void => {
  const { component, inject } = parts['conversation.chat.turnTail'] as Part
  const React = requireReact('react')
  root.render(React.createElement('div', null, turns.map(turn => React.createElement(component, { key: turn.turn, turn, ...inject(`s${session}`) }))))
}
const requests = (): number => asked.filter(url => url.startsWith(SESSION_ROUTE)).length

test('shows the notes of one scope, and edits exactly the version that it showed', async () => {
  notes = [note('one', { text: 'More\u202E' }), note('two', { key: PROJECT })]
  show()
  await until(() => text().includes('About one'))
  expect(text()).not.toContain('About two')
  // A character that would reverse the line is spelled out.
  expect(text()).toContain('More[U+202E]')
  await press('Edit: About one')
  const field = await until(() => all<HTMLInputElement>('form input')[0])
  expect(field.value).toBe('About one')
  type(field, 'Changed')
  submit()
  await until(() => text().includes('Changed') && all('form').length === 0)
  expect(changes).toEqual([{ action: 'edit', key: GLOBAL, name: 'one', version: 'v-one', description: 'Changed', type: 'feedback', text: 'More\u202E' }])

  type(all('select')[0]!, PROJECT)
  await until(() => text().includes('About two'))
  expect(text()).not.toContain('Changed')
  expect(text()).toContain('/x/bad.md')
})

test('a note that was not saved stays in the form', async () => {
  show()
  await press('Add note')
  type(await until(() => all('form input')[0]), 'New')
  refusal = { status: 403, message: 'This contains a key' }
  submit()
  await until(() => text().includes('Not saved: This contains a key'))
  expect(all<HTMLInputElement>('form input')[0]!.value).toBe('New')
  refusal = undefined
  await until(() => button('Save'))
  submit()
  await until(() => text().includes('The note was added.'))
  expect(changes).toEqual([{ action: 'add', key: GLOBAL, description: 'New', type: 'feedback', text: '' }])
})

test('deletes one or all only after a second click', async () => {
  notes = [note('one'), note('two'), note('three', { key: PROJECT })]
  show()
  await press('Delete: About one')
  await press('Keep')
  await press('Delete: About one')
  expect(changes).toEqual([])
  await press('Delete note: About one')
  await until(() => !button('Edit: About one'))
  expect(changes).toEqual([{ action: 'delete', key: GLOBAL, name: 'one', version: 'v-one' }])
  await until(() => all('[role=status]')[0]!.textContent === 'Deleted from memory: About one')
  await press('Delete all')
  await until(() => text().includes('Delete the only note here?'))
  expect(button('Delete note')).toBeDefined()
  expect(button('Delete them')).toBeUndefined()
  expect(changes).toHaveLength(1)
  await press('Delete note')
  await until(() => text().includes('There are no notes here yet.'))
  expect(changes[1]).toEqual({ action: 'clear', key: GLOBAL })
  expect(notes).toHaveLength(1)
})

test('has a switch for the second look and for each project', async () => {
  show()
  await press('Look for notes after a session goes quiet')
  await until(() => changes.length === 1)
  expect(button('Use memory in this project')).toBeUndefined()
  type(all('select')[0]!, PROJECT)
  await press('Use memory in this project')
  await until(() => changes.length === 2)
  expect(changes).toEqual([{ action: 'background', on: false }, { action: 'project', key: PROJECT, on: false }])
  await until(() => all('[role=switch]').every(element => element.getAttribute('aria-checked') === 'false'))
})

test('finds a note by any of its words', async () => {
  notes = ['a', 'b', 'c', 'd', 'e', 'f'].map(name => note(name, { text: name === 'f' ? 'Needle' : '' }))
  show()
  type(await until(() => all('input[type=search]')[0]), 'needle')
  await until(() => all('li').length === 1)
  expect(text()).toContain('About f')
})

test('a turn shows what it saved, and one request serves all of them', async () => {
  notes = [note('one', { turn: 1 }), note('two', { turn: 2, key: PROJECT, by: 'background' })]
  chat({ turn: 1, end: 5 }, { turn: 2, end: 9 }, { turn: 3 })
  await until(() => button('Saved to memory: About two · This project'))
  expect(button('Saved to memory: About one · All projects')).toBeDefined()
  expect(requests()).toBe(1)
  // They were there before the user came, so nothing is announced.
  expect(all('[role=status]').map(element => element.textContent)).toEqual(['', ''])
  notes = [...notes, note('three', { turn: 3, updated: new Date(Date.now() + 1_000).toISOString() })]
  chat({ turn: 1, end: 5 }, { turn: 2, end: 9 }, { turn: 3, end: 12 })
  await until(() => button('Saved to memory: About three · All projects'))
  expect(all('[role=status]').map(element => element.textContent)).toEqual(['', '', 'Saved to memory: About three · All projects'])
})

test('deletes it from the chat, and the keyboard goes to what says so', async () => {
  notes = [note('one', { turn: 1 })]
  chat({ turn: 1, end: 5 })
  await press('Saved to memory: About one · All projects')
  await press('Delete: About one')
  await press('Delete note: About one')
  await until(() => !button('Saved to memory: About one · All projects'))
  expect(changes).toEqual([{ action: 'delete', key: GLOBAL, name: 'one', version: 'v-one' }])
  expect(window.document.activeElement?.textContent).toBe('Deleted from memory: About one')
})

test('asks again only while a second look is due', async () => {
  chat({ turn: 1, end: 5 })
  await until(() => requests() === 1)
  await Bun.sleep(100)
  expect(requests()).toBe(1)
  root.unmount()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  session += 1
  due = -2_950
  chat({ turn: 1, end: 5 })
  await until(() => requests() > 2)
  due = undefined
  notes = [note('late', { turn: 1, by: 'background' })]
  await until(() => button('Saved to memory: About late · All projects'))
  const done = requests()
  await Bun.sleep(200)
  expect(requests()).toBe(done)
})

test('keeps emoji variation selectors after emojis, but still spells out stray ones', async () => {
  notes = [note('emoji', { by: 'user', description: 'Heart ❤\uFE0F', text: 'a\uFE0Fb c\u202Ed' })]
  show()
  await until(() => text().includes('Heart ❤\uFE0F'))
  expect(text()).not.toContain('❤[U+FE0F]')
  expect(text()).toContain('a[U+FE0F]b')
  expect(text()).toContain('c[U+202E]d')
})

test('submits the note version that was opened even if the note reloads while editing', async () => {
  notes = [note('one', { version: 'v-one' })]
  show()
  await press('Edit: About one')
  const field = await until(() => all<HTMLInputElement>('form input')[0])
  notes = [note('one', { description: 'Remote change', version: 'v-two' })]
  window.document.dispatchEvent(new window.Event('visibilitychange'))
  await Bun.sleep(50)
  type(field, 'Local edit')
  submit()
  await until(() => changes.length === 1)
  expect(changes[0]).toEqual({ action: 'edit', key: GLOBAL, name: 'one', version: 'v-one', description: 'Local edit', type: 'feedback', text: '' })
})

test('disambiguates duplicate project basenames in the selector', async () => {
  projects = [
    { key: 'app-1', path: '/work/a/app', notes: 0, off: false },
    { key: 'app-2', path: '/work/b/app', notes: 0, off: false },
  ]
  show()
  await until(() => all('select option').length === 3)
  expect(all('select option').slice(1).map(option => option.textContent)).toEqual(['a/app (0)', 'b/app (0)'])
})

test('translates server errors and unreadable file reasons', async () => {
  const zhT = (key: Key, params: Record<string, string | number> = {}): string =>
    zh[key].replace(/\{(\w+)\}/gu, (whole, name: string) => Object.hasOwn(params, name) ? String(params[name]) : whole)
  notes = [note('two', { key: PROJECT })]
  show({ t: zhT })
  await until(() => all('select option').length === 2)
  type(all('select')[0]!, PROJECT)
  await until(() => text().includes('文件过大。'))
  await press(zh.add)
  type(await until(() => all<HTMLInputElement>('form input')[0]), 'New')
  refusal = { status: 403, message: 'This contains a key or token, and every later session would send it to its model. Save where it is kept instead.' }
  submit()
  await until(() => text().includes('未保存：这里包含密钥或令牌'))
})
