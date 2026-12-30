/** Uses the committed Inbox page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, type Change, type Item, type Snapshot, type Source } from '../packages/inbox/src/shared.ts'
import { packages } from './helpers.ts'

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let Page: unknown
let snapshot: Snapshot
let changes: Change[]
let looks: boolean[]
let refusal: string | undefined

const item = (id: string, more: Partial<Item> = {}): Item => ({
  id, reason: 'mention', number: 12, request: false, title: `Title ${id}`, open: true, url: 'https://github.com/team/demo/issues/12', author: { login: 'ann', bot: false }, text: 'Hi @helper', at: '2026-12-29T10:00:00.000Z', edited: false, done: false, card: null, ...more,
})
const source = (more: Partial<Source> = {}): Source => ({ key: 'github.com/team/demo', repository: { forge: 'github', host: 'github.com', owner: 'team', name: 'demo' }, account: 'helper', items: [], truncated: false, checkedAt: 1, error: null, ...more })

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string, init: { body: string; headers: Record<string, string> }) => {
      if (init.headers[CLIENT_MARKER_HEADER] !== '1') return Response.json({ error: 'no marker' }, { status: 403 })
      const body = JSON.parse(init.body)
      if (url !== CHANGE_ROUTE) { looks.push(body.again); return Response.json(snapshot) }
      if (refusal) return Response.json({ error: refusal }, { status: 400 })
      changes.push(body)
      return Response.json(body.action === 'card' ? { card: 7 } : {})
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    Input: (props: Record<string, unknown>) => React.createElement('input', props),
    Tag: ({ children }: Record<string, unknown>) => React.createElement('span', null, children),
    IconMailReadOutlineRegular: () => null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'inbox/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: unknown) => { if (name === 'main') Page = component } },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})
beforeEach(() => {
  snapshot = { available: true, boards: null, sources: [] }
  changes = []
  looks = []
  refusal = undefined
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const show = () => { root.render(requireReact('react').createElement(Page)) }
const text = () => window.document.body.textContent ?? ''
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 800)}`)
}
const press = async (label: string) => { (await until(() => all<HTMLButtonElement>('button').find(button => !button.disabled && (button.getAttribute('aria-label') ?? button.textContent) === label))).click() }
const type = async (label: string, value: string) => {
  const field = await until(() => all<HTMLInputElement>('input').find(input => input.getAttribute('aria-label') === label))
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}

test('adds a repository, shows a refusal, and keeps what was typed then', async () => {
  show()
  await type('Address of the repository', 'https://github.com/team/demo')
  await type('Account to look for', 'helper')
  refusal = 'That is not the address of a repository.'
  await press('Add')
  await until(() => text().includes(refusal!))
  expect(all<HTMLInputElement>('input')[0]!.value).toBe('https://github.com/team/demo')
  refusal = undefined
  snapshot = { available: true, boards: null, sources: [source()] }
  await press('Add')
  await until(() => text().includes('github.com/team/demo'))
  expect(changes).toEqual([{ action: 'add', address: 'https://github.com/team/demo', account: 'helper' }])
  await until(() => text().includes('Nothing waits for you'))
  expect(text()).not.toContain('not the address')
})

test('shows the newest first, as text, and hides what is done', async () => {
  snapshot = { available: true, boards: null, sources: [
    source({ items: [item('comment:1', { text: '<b>bold</b>', edited: true }), item('comment:2', { done: true, title: 'Old one' })] }),
    source({ key: 'gitlab.com/a/b', repository: { forge: 'gitlab', host: 'gitlab.com', owner: 'a', name: 'b' }, items: [item('request:5', { number: 5, request: true, reason: 'assigned', title: '', at: '2026-12-30T10:00:00.000Z', author: { login: 'ci', bot: true }, open: false })] }),
  ] }
  show()
  await until(() => text().includes('Title comment:1'))
  const rows = () => all('main > ul > li').map(row => row.textContent ?? '')
  expect(rows()).toHaveLength(2)
  expect(rows()[0]).toMatch(/^Assigneda\/b !5.*ci \(bot\).*closed/u)
  expect(rows()[1]).toContain('<b>bold</b>')
  expect(rows()[1]).toContain('edited')
  expect(all<HTMLAnchorElement>('a').map(({ target, rel }) => [target, rel])).toEqual([['_blank', 'noopener noreferrer'], ['_blank', 'noopener noreferrer']])
  await press('Show done (1)')
  await press('Put back: Old one')
  await until(() => changes.length === 1)
  await press('Done: Title comment:1')
  await until(() => changes.length === 2)
  expect(changes).toEqual([{ action: 'done', key: 'github.com/team/demo', id: 'comment:2', done: false }, { action: 'done', key: 'github.com/team/demo', id: 'comment:1', done: true }])
  await press('Check now')
  await until(() => looks.includes(true))
})

test('makes a card on a board that the user can see, and never guesses one', async () => {
  const boards = [{ id: 'w1', title: 'Website' }, { id: 'w2', title: 'Notes' }]
  snapshot = { available: true, boards, sources: [source({ items: [item('comment:1'), item('comment:2', { card: 3 })] })] }
  show()
  await until(() => text().includes('card #3'))
  // Not again while there is a card.
  expect(all('button').filter(button => button.textContent === 'Make a card')).toHaveLength(1)
  await press('Make a card: Title comment:1')
  const board = await until(() => all<HTMLSelectElement>('select')[0])
  expect(board.value).toBe('')
  expect(all<HTMLButtonElement>('button').find(button => button.textContent === 'Add to To do')!.disabled).toBe(true)
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(board), 'value')!.set!.call(board, 'w2')
  board.dispatchEvent(new window.Event('change', { bubbles: true }))
  expect(changes).toEqual([])
  await press('Add to To do')
  await until(() => text().includes('Card #7 is in To do on the board of Notes.'))
  expect(changes).toEqual([{ action: 'card', key: 'github.com/team/demo', id: 'comment:1', board: 'w2' }])
})

test('chooses the board with the name of the repository, and says when there is none', async () => {
  snapshot = { available: true, boards: [{ id: 'w1', title: 'Website' }, { id: 'w2', title: 'Demo' }], sources: [source({ items: [item('comment:1')] })] }
  show()
  await press('Make a card: Title comment:1')
  expect((await until(() => all<HTMLSelectElement>('select')[0])).value).toBe('w2')
  snapshot = { ...snapshot, boards: [] }
  await press('Check now')
  await until(() => text().includes('first create a board under Kanban'))
  expect(all('button').some(button => button.textContent === 'Make a card')).toBe(false)
})

test('asks before it removes a repository, and says why a check failed', async () => {
  snapshot = { available: true, boards: null, sources: [source({ error: 'You are not signed in.', truncated: true })] }
  show()
  await until(() => text().includes('You are not signed in.'))
  expect(text()).toContain('some of it was not read')
  expect(text()).toContain('Could not read team/demo.')
  expect(text()).not.toContain('Nothing waits for you')
  await press('Remove team/demo')
  await press('Keep')
  await press('Remove team/demo')
  expect(changes).toEqual([])
  await press('Remove, and forget what is done')
  await until(() => changes.length === 1)
  expect(changes).toEqual([{ action: 'remove', key: 'github.com/team/demo' }])
})

test('without the forge plugin it says how to turn it on', async () => {
  snapshot = { available: false, boards: null, sources: [source()] }
  show()
  await until(() => text().includes('bundsh plugin enable forge'))
  expect(all('form')).toEqual([])
})
