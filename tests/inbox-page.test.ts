/** Uses the committed Inbox page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, RUNS_ROUTE, SEND_ROUTE, type Change, type Item, type Letter, type Run, type RunChange, type RunsView, type SendChange, type Snapshot, type Source } from '../packages/inbox/src/shared.ts'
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
let refusalRetryable: boolean | undefined
let view: RunsView
let asked: RunChange[]
let opened: string[]
let sent: SendChange[]
let letter: Letter

const item = (id: string, more: Partial<Item> = {}): Item => ({
  id, reason: 'mention', number: 12, request: false, title: `Title ${id}`, open: true, url: 'https://github.com/team/demo/issues/12', author: { login: 'ann', bot: false }, text: 'Hi @helper', at: '2026-12-29T10:00:00.000Z', edited: false, done: false, card: null, ...more,
})
const run = (more: Partial<Run> = {}): Run => ({ id: 1, what: 'issue #12 of team/demo', writer: 'ann on github.com', session: 's1', branch: 'dsh-1', startedAt: Date.now(), endedAt: null, status: 'running', reason: null, tokens: 1234, refused: 0, repository: 'github.com/team/demo', files: 0, reply: null, draft: null, ...more })
const source = (more: Partial<Source> = {}): Source => ({ key: 'github.com/team/demo', repository: { forge: 'github', host: 'github.com', owner: 'team', name: 'demo' }, account: 'helper', bot: false, items: [], truncated: false, checkedAt: 1, error: null, ...more })

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string, init: { body: string; headers: Record<string, string> }) => {
      if (init.headers[CLIENT_MARKER_HEADER] !== '1') return Response.json({ error: 'no marker' }, { status: 403 })
      const body = JSON.parse(init.body)
      if (url === RUNS_ROUTE) {
        if (body.action === 'view') return Response.json(view)
        if (refusal) return Response.json({ error: refusal }, { status: 400 })
        asked.push(body)
        if (body.action === 'prepare') return Response.json({ prepared: 'p1', text: 'The whole <b>text</b>', writer: 'ann on github.com' })
        if (body.action === 'start') view = { ...view, runs: [run()] }
        return Response.json(view)
      }
      if (url === SEND_ROUTE) {
        if (refusal) return Response.json({ error: refusal, ...refusalRetryable === false && { retryable: false } }, { status: 400 })
        sent.push(body)
        return Response.json(body.action === 'send' ? { url: 'https://github.com/x' } : body.run === undefined ? {} : letter)
      }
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
    Modal: ({ title, children, footer }: Record<string, unknown>) => React.createElement('div', { role: 'dialog' }, React.createElement('h2', null, title), children, footer),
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
  asked = []
  opened = []
  sent = []
  view = { available: false, workspaces: [], limits: { runs: 10, minutes: 30, tokens: 5_000_000 }, used: { runs: 0, tokens: 0 }, runs: [] }
  looks = []
  refusal = undefined
  Object.assign(window, { isSecureContext: true })
  refusalRetryable = undefined
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const show = () => { root.render(requireReact('react').createElement(Page, { openSession: (id: string) => { opened.push(id) } })) }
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
const choose = (field: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('change', { bubbles: true }))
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
  refusalRetryable = undefined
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
  choose(board, 'w2')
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

test('starts a run only after the whole text was shown and a workspace was chosen, and can stop it', async () => {
  snapshot = { available: true, boards: null, sources: [source({ items: [item('comment:1')] })] }
  view = { ...view, available: true, workspaces: [{ id: 'w1', title: 'Website', folder: '/code/website' }, { id: 'w2', title: 'Notes', folder: '/code/notes' }] }
  show()
  await press('Run: Title comment:1')
  await until(() => text().includes('The whole <b>text</b>'))
  expect(text()).toContain('Text by ann on github.com is in this message.')
  expect(text()).toContain('In a browser, opening its session loads the images')
  const workspace = all<HTMLSelectElement>('select')[0]!
  expect(workspace.value).toBe('')
  expect(all<HTMLButtonElement>('button').find(button => button.textContent === 'Start run')!.disabled).toBe(true)
  choose(workspace, 'w2')
  refusal = 'Another run works now. Wait for it, or stop it.'
  await press('Start run')
  await until(() => text().includes(refusal!))
  refusal = undefined
  refusalRetryable = undefined
  await press('Start run')
  await until(() => !all('[role=dialog]').length && text().includes('1,234 tokens'))
  await press('Open session: issue #12 of team/demo')
  await press('Stop: issue #12 of team/demo')
  await until(() => asked.length === 3)
  expect(asked).toEqual([{ action: 'prepare', key: 'github.com/team/demo', id: 'comment:1' }, { action: 'start', prepared: 'p1', workspace: 'w2' }, { action: 'stop', run: 1 }])
  expect(opened).toEqual(['s1'])
})

test('shows how runs ended, and changes the limits only to numbers that are allowed', async () => {
  snapshot = { available: true, boards: null, sources: [source({ items: [item('comment:1')] })] }
  view = { ...view, runs: [run({ id: 2, status: 'limit', reason: 'It worked for 30 minutes.', endedAt: Date.now(), refused: 2 }), run({ status: 'failed', reason: 'No worktree.', branch: null, endedAt: Date.now() })] }
  show()
  await until(() => text().includes('2 calls refused'))
  expect(text()).toContain('bundsh plugin enable project-picker')
  expect(text()).toContain('In a browser, opening the session of a run loads the images')
  expect(all('button').filter(button => /^(?:Run|Stop|Open session)/u.test(button.textContent ?? '')).map(button => button.textContent)).toEqual(['Open session'])
  await press('Change limits')
  await type('Runs in 24 hours', '0')
  expect(all<HTMLButtonElement>('button').find(button => button.textContent === 'Save')!.disabled).toBe(true)
  await type('Runs in 24 hours', '3')
  await press('Save')
  await until(() => asked.length === 1)
  expect(asked).toEqual([{ action: 'limits', limits: { runs: 3, minutes: 30, tokens: 5_000_000 } }])
})

const write = async (label: string, value: string) => {
  const field = await until(() => all<HTMLTextAreaElement>('textarea').find(area => area.getAttribute('aria-label') === label))
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}

test('a token is typed hidden, checked, and can be replaced or removed', async () => {
  snapshot = { ...snapshot, sources: [source()] }
  show()
  await press('Add token: team/demo')
  await until(() => text().includes('as plain text that only you can read'))
  expect(all<HTMLInputElement>('input').find(input => input.getAttribute('aria-label') === 'Token of @helper')!.type).toBe('password')
  await type('Token of @helper', 'secret-1')
  refusal = 'That token belongs to @other, not to @helper.'
  await press('Check and save')
  await until(() => text().includes('belongs to @other'))
  // Secret input is cleared after a failed submit, so re-enter before retrying.
  expect(all<HTMLInputElement>('input').find(input => input.getAttribute('aria-label') === 'Token of @helper')!.value).toBe('')
  await type('Token of @helper', 'secret-1')
  refusal = undefined
  refusalRetryable = undefined
  snapshot = { ...snapshot, sources: [source({ bot: true })] }
  await press('Check and save')
  await until(() => text().includes('Can answer as @helper, when you click.'))
  expect(all<HTMLInputElement>('input').some(({ value }) => value.includes('secret'))).toBe(false)
  snapshot = { ...snapshot, sources: [source()] }
  await press('Remove token: team/demo')
  await until(() => text().includes('there is no token of @helper'))
  expect(sent).toEqual([{ action: 'token', key: 'github.com/team/demo', token: 'secret-1' }, { action: 'forget', key: 'github.com/team/demo' }])
})

test('a draft shows every change, warns, and is sent only by its own button, with the text as the user left it', async () => {
  const over = { endedAt: Date.now(), status: 'done', files: 1 } as const
  snapshot = { ...snapshot, sources: [source({ bot: true })] }
  view = { ...view, available: true, runs: [run({ ...over })] }
  letter = {
    prepared: 'p9', kind: 'draft', account: 'helper', what: 'issue #12 of team/demo', host: 'github.com', title: 'Work on issue #12', text: 'I did it', again: true,
    draft: { branch: 'bundsh/inbox-1-x', target: 'main', ahead: 2, files: [{ path: 'src/a.ts', isNew: false, diff: '@@ -1 +1 @@\n-<i>old</i>\n+new' }, { path: 'b.ts', isNew: true, diff: '+b' }] },
  }
  show()
  await press('Open a draft: issue #12 of team/demo')
  await until(() => text().includes('src/a.ts'))
  for (const part of ['The agent wrote this after it read text by ann on github.com', 'with its secrets', '@dependabot merge', 'no answer came', '2 commits that main does not have', '-<i>old</i>', 'b.ts (new)', 'bundsh/inbox-1-x']) expect(text()).toContain(part)
  expect(sent).toEqual([{ action: 'draft', run: 1 }])
  // The changes come before the fields, and their number before the changes: nobody should miss them.
  expect(text()).toContain('It changes 2 files. Every changed line is shown here: src/a.ts, b.ts.')
  expect(text().indexOf('+new')).toBeLessThan(text().indexOf('Title, also of the commit'))
  await type('Title of the draft', '')
  expect(all<HTMLButtonElement>('button').find(({ textContent }) => textContent === 'Send as @helper')!.disabled).toBe(true)
  await type('Title of the draft', 'Better')
  await write('Description of the draft', 'Because')
  refusal = 'The host refused.'
  await press('Send as @helper')
  await until(() => text().includes('The host refused.'))
  refusal = undefined
  refusalRetryable = undefined
  view = { ...view, runs: [run({ ...over, draft: 'https://github.com/team/demo/pull/2', reply: 'unknown' })] }
  await press('Send as @helper')
  await until(() => text().includes('Answer: it is not clear whether it arrived'))
  expect(sent.at(-1)).toEqual({ action: 'send', prepared: 'p9', title: 'Better', text: 'Because' })
  expect(all('[role=dialog]')).toEqual([])
  expect(all<HTMLAnchorElement>('a').find(({ textContent }) => textContent === 'Draft sent')!.href).toBe('https://github.com/team/demo/pull/2')
  // One draft for a run, but an answer that may be lost can be tried again.
  const labels = all('button').map(button => button.getAttribute('aria-label'))
  expect([labels.includes('Open a draft: issue #12 of team/demo'), labels.includes('Answer: issue #12 of team/demo')]).toEqual([false, true])
})

test('disables Send after a non-retryable failure and does not link non-http item URLs', async () => {
  snapshot = { ...snapshot, sources: [source({ bot: true, items: [item('comment:1', { url: 'javascript:alert(1)' })] })] }
  view = { ...view, available: true, runs: [run({ endedAt: Date.now(), status: 'done', files: 0 })] }
  letter = { prepared: 'p10', kind: 'reply', account: 'helper', what: 'issue #12 of team/demo', host: 'github.com', title: '', text: 'Hi', again: false, draft: null }
  show()
  await until(() => text().includes('Title comment:1'))
  expect(all<HTMLAnchorElement>('a').some(a => a.textContent === 'Title comment:1')).toBe(false)
  await press('Answer: issue #12 of team/demo')
  await until(() => text().includes('Comment on issue #12 of team/demo'))
  refusal = 'Open it again.'
  refusalRetryable = false
  await press('Send as @helper')
  await until(() => text().includes('Open it again.'))
  expect(all<HTMLButtonElement>('button').find(({ textContent }) => textContent === 'Send as @helper')!.disabled).toBe(true)
})

test('nothing can be sent while a run works, without a token, or without changed files', async () => {
  const buttons = () => all('button').map(button => button.getAttribute('aria-label') ?? '').filter(label => /^(?:Answer|Open a draft):/u.test(label))
  const done = { endedAt: 1, status: 'done' } as const
  snapshot = { ...snapshot, sources: [source({ bot: true })] }
  view = { ...view, available: true, runs: [run({ id: 3, files: 2, what: 'working' }), run({ id: 2, ...done, what: 'no files' }), run({ id: 1, ...done, files: 2, what: 'other', repository: 'github.com/team/gone' }), run({ id: 4, ...done, files: 1, what: 'sent', reply: 'sent', draft: 'branch bundsh/x' })] }
  show()
  await until(() => text().includes('Draft not opened, but its branch bundsh/x is on the host'))
  await until(() => buttons().length > 0)
  expect(buttons()).toEqual(['Answer: no files'])
})

test('bot token form refuses insecure contexts and clears the secret after a failed submit', async () => {
  snapshot = { ...snapshot, sources: [source({ bot: false })] }
  Object.assign(window, { isSecureContext: false })
  show()
  await press('Add token: team/demo')
  await until(() => text().includes('without encryption'))
  expect(all<HTMLInputElement>('input[type="password"]')).toEqual([])
  await press('Close')

  Object.assign(window, { isSecureContext: true })
  await press('Add token: team/demo')
  await type('Token of @helper', 'secret-bot-token-12345')
  refusal = 'bad token'
  await press('Check and save')
  await until(() => text().includes('bad token'))
  const field = all<HTMLInputElement>('input[aria-label="Token of @helper"]')[0]!
  expect(field.value).toBe('')
})
