/** Uses the committed Kanban page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { Card, Change, Comment, Snapshot } from '../packages/kanban/src/shared.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node', 'localStorage', 'EventSource']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let page: { component: Component; inject: () => object }
let snapshot: Snapshot
let bodies: Record<number, string>
let comments: Comment[]
let changes: Change[]
/** What the engine says instead of making the next change. */
let refusal: string | undefined
let opened: string[]
let copied: string[]

class Stream {
  static readonly CLOSED = 2
  static readonly open = new Set<Stream>()
  readyState = 1
  onmessage?: (event: { data: string }) => void
  onerror?: () => void
  constructor() {
    Stream.open.add(this)
    setTimeout(() => { this.send() })
  }

  send(): void { this.onmessage?.({ data: JSON.stringify(snapshot) }) }
  close(): void { Stream.open.delete(this) }
}

const card = (id: number, more: Partial<Card> = {}): Card => ({
  id, title: `Card ${id}`, status: 'todo', revision: 1, author: { kind: 'user' }, editor: { kind: 'user' }, archived: false, comments: 0, updatedAt: 0, workspace: 'w', body: '', createdAt: 0, ...more,
})

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, localStorage: window.localStorage, EventSource: Stream,
    fetch: async (url: string, init?: { body?: string }) => {
      if (init?.body) {
        if (refusal) return Response.json({ error: refusal }, { status: 409 })
        const change = JSON.parse(init.body) as Change
        changes.push(change)
        return Response.json(change.action === 'mcp-on' ? { token: `token-${changes.length}` } : {})
      }
      const id = Number(new URL(url, 'http://127.0.0.1/').searchParams.get('id'))
      const found = snapshot.cards.find(entry => entry.id === id)
      return Response.json({ card: { ...found, body: bodies[id] ?? '' }, comments, runs: [], history: [], mode: 'workspace-write' })
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    Input: (props: Record<string, unknown>) => React.createElement('input', props),
    Tag: ({ children }: Record<string, unknown>) => React.createElement('span', null, children),
    Modal: ({ title, children, footer }: Record<string, unknown>) => React.createElement('div', { role: 'dialog' }, React.createElement('h2', null, title), children, footer),
    IconChecklistOutlineRegular: () => null,
    writeClipboard: async (text: string) => { copied.push(text); return true },
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'kanban/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    get: () => ({ openSession: (id: string) => { opened.push(id) } }),
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ name, inject }: { name: string; inject: () => object }, component: Component) => { if (name === 'main') page = { component, inject } },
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
  snapshot = { workspaces: [{ id: 'w', title: 'Project', board: true, mcp: false }], cards: [], waiting: [] }
  bodies = {}
  comments = []
  changes = []
  refusal = undefined
  opened = []
  copied = []
  window.localStorage.clear()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const show = () => {
  const sessions = { byId: { s1: { displayTitle: 'Tidy up' } } }
  root.render(requireReact('react').createElement(page.component, { ...page.inject(), useSessions: (select: (state: object) => unknown) => select(sessions) }))
}
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 800)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const text = () => window.document.body.textContent ?? ''
const dialog = () => all('[role=dialog]')[0]?.textContent ?? ''
const press = async (label: string) => {
  (await until(() => all<HTMLButtonElement>('button').findLast(button => !button.disabled && (button.getAttribute('aria-label') ?? button.textContent) === label))).click()
}
const type = async (label: string, value: string) => {
  const field = await until(() => all<HTMLInputElement>('input, textarea').find(input => input.getAttribute('aria-label') === label))
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const drop = async (id: number, column: string) => {
  const event = new window.Event('drop', { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: { getData: () => String(id) } })
  ;(await until(() => all(`section[aria-label="${column}"]`)[0])).dispatchEvent(event)
}

test('creates a board, then a card', async () => {
  snapshot = { ...snapshot, workspaces: [{ id: 'w', title: 'Project', board: false, mcp: false }] }
  show()
  await press('Create a board')
  await until(() => changes.length === 1)
  snapshot = { ...snapshot, workspaces: [{ id: 'w', title: 'Project', board: true, mcp: false }] }
  for (const stream of Stream.open) stream.send()
  await press('New card')
  await type('Title', 'Fix the login')
  await type('Text', 'It fails twice')
  await press('Add')
  await until(() => changes.length === 2 && !dialog())
  expect(changes).toEqual([{ action: 'create-board', workspace: 'w' }, { action: 'create', workspace: 'w', title: 'Fix the login', body: 'It fails twice' }])
})

test('shows the whole text, its author and the mode before a card starts, and sends the revision that was shown', async () => {
  snapshot = { ...snapshot, cards: [card(1, { revision: 7, author: { kind: 'agent', session: 's1' }, editor: { kind: 'agent', session: 's1' }, comments: 1 })] }
  bodies[1] = 'Delete\u202E nothing'
  comments = [{ id: 1, author: { kind: 'agent', session: 's1' }, text: 'a comment to sneak in', at: 0 }]
  show()
  await press('Start Card 1')
  await until(() => dialog().includes('Delete[U+202E] nothing'))
  expect(dialog()).toContain('workspace-write')
  expect(dialog()).toContain('Written by the agent of “Tidy up”')
  expect(dialog()).not.toContain('sneak')
  expect(changes).toEqual([])

  // An agent changes the card while the user reads. The page keeps the text and the revision that it showed, so the engine can refuse.
  snapshot = { ...snapshot, cards: [card(1, { revision: 8 })] }
  bodies[1] = 'Something else'
  for (const stream of Stream.open) stream.send()
  await Bun.sleep(50)
  expect(dialog()).toContain('Delete[U+202E] nothing')
  refusal = 'The card changed.'
  await press('Start session')
  await until(() => dialog().includes('The card changed. Go back to see the card as it is now.'))
  // It must not be possible to press on until it works.
  expect(all<HTMLButtonElement>('button').find(button => button.textContent === 'Start session')!.disabled).toBe(true)

  refusal = undefined
  await press('Back')
  await until(() => dialog().includes('Something else'))
  await press('Start')
  await until(() => dialog().includes('A new session gets this text'))
  await press('Start session')
  await until(() => changes.length === 1)
  expect(changes).toEqual([{ action: 'start', id: 1, revision: 8 }])
})

test('dropping a card moves it, except on Running, which asks first', async () => {
  snapshot = { ...snapshot, cards: [card(1), card(2, { status: 'done' })] }
  show()
  await until(() => text().includes('Card 2'))
  await drop(1, 'Review')
  await until(() => changes.length === 1)
  expect(changes).toEqual([{ action: 'move', id: 1, revision: 1, status: 'review' }])
  // A finished card has to go back to todo first.
  await drop(2, 'Running')
  await Bun.sleep(50)
  expect(dialog()).toBe('')
  await drop(1, 'Running')
  await until(() => dialog().includes('Start this card?'))
  expect(changes).toHaveLength(1)
})

test('says why a card waits, and leads to its session', async () => {
  snapshot = { ...snapshot, waiting: ['s1'], cards: [card(1, { status: 'running', session: 's1' }), card(2, { status: 'blocked', session: 's2', block: { kind: 'needs-input', reason: 'Which color?' } })] }
  show()
  await until(() => text().includes('Needs you') && text().includes('Needs your answer'))
  await press('Card 2')
  await until(() => dialog().includes('Which color?'))
  await press('Open session')
  expect(opened).toEqual(['s2'])
})

test('a card is deleted only after a second click, and a refusal is shown', async () => {
  snapshot = { ...snapshot, cards: [card(1)] }
  show()
  await press('Card 1')
  await press('Delete')
  await until(() => dialog().includes('Delete for good'))
  expect(changes).toEqual([])
  refusal = 'No longer there.'
  await press('Delete for good')
  await until(() => dialog().includes('No longer there.'))
})

test('shows a token for agents outside once, and can replace and revoke it', async () => {
  snapshot = { ...snapshot, mcp: 'http://127.0.0.1:3080/mcp/kanban' }
  show()
  await press('Outside agents')
  await until(() => dialog().includes('They cannot start, finish, archive or delete a card.'))
  expect(changes).toEqual([])
  await press('Turn on')
  await until(() => dialog().includes('token-1'))
  await press('Copy: Claude Code')
  await until(() => copied.length === 1)
  expect(copied).toEqual(['claude mcp add --transport http bundsh-kanban http://127.0.0.1:3080/mcp/kanban --header \'Authorization: Bearer ${BUNDSH_KANBAN_TOKEN}\''])
  await press('Make a new token')
  await until(() => dialog().includes('token-2') && !dialog().includes('token-1'))
  await press('Turn off')
  await until(() => !dialog().includes('token-2') && dialog().includes('Turn on'))
  expect(changes.map(({ action }) => action)).toEqual(['mcp-on', 'mcp-on', 'mcp-off'])
})

test('a token that was made earlier is not shown, and without a local address none can be made', async () => {
  snapshot = { ...snapshot, workspaces: [{ id: 'w', title: 'Project', board: true, mcp: true }] }
  show()
  await press('Outside agents: on')
  await until(() => dialog().includes('The token was shown when it was made') && dialog().includes('This works only while bundsh listens on this computer alone'))
  expect(all<HTMLButtonElement>('button').map(button => button.textContent)).not.toContain('Make a new token')
  await press('Turn off')
  await until(() => changes.length === 1)
})
