/** Uses the committed MCP page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let page: Component
let row: Record<string, unknown>
let root: { render(node: unknown): void; unmount(): void }
let state: { available: boolean; revision: string; servers: Record<string, unknown>[]; others: unknown[] }
let asked: [route: string, body: Record<string, any>][]
/** What the next change gets instead of success. */
let refusal: { status: number; error: string } | undefined
/** What bundsh finds in other apps. */
let apps: Record<string, unknown>[]
/** Whether bundsh ended while its page is still open. */
let gone: boolean
/** Whether bundsh has just started, and does not know any sign-in yet. */
let starting: boolean

const local = { id: 'mcp-server-notes', name: 'notes', state: 'on', inherited: false, connection: { state: 'connected', toolCount: 2 }, raw: { serverName: 'notes', transport: 'stdio', command: 'npx', args: ['-y', 'a b'], env: { KEY: '${credential:MCP_NOTES_ENV_KEY}' }, cwd: '/home/ada' } }
const remote = { id: 'mcp-server-web', name: 'web', state: 'on', inherited: false, connection: { state: 'waiting-authorization', reason: 'missing', lastError: 'no grant' }, raw: { serverName: 'web', transport: 'streamable-http', url: 'https://web.example/mcp', headers: {}, oauth: {} } }

async function engine(url: string, init?: RequestInit): Promise<Response> {
  if (gone) throw new TypeError('Failed to fetch')
  const route = url.replace('/api/bundsh-mcp/', '')
  if (route === 'state') return starting ? Response.json({}, { status: 401 }) : Response.json(state)
  expect(new Headers(init?.headers).get('x-bundsh-mcp')).toBe('1')
  const body = JSON.parse(String(init?.body)) as Record<string, any>
  asked.push([route, body])
  if (route === 'found') return Response.json({ apps })
  if (route === 'program') return Response.json({ path: `/usr/bin/${body.command}`, folder: body.cwd || '/home/ada' })
  if (route === 'test') return Response.json({ ok: true, tools: ['read', 'write'], truncated: false })
  if (refusal !== undefined) {
    const { status, error } = refusal
    refusal = undefined
    return Response.json({ error }, { status })
  }
  return Response.json({})
}

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, fetch: engine })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, icon: _icon, ...props }: Record<string, unknown>) => React.createElement('button', props),
    Checkbox: ({ label, checked, onChange }: Record<string, any>) => React.createElement('input', { type: 'checkbox', 'aria-label': label, checked, onChange: () => onChange(!checked) }),
    Input: ({ icon: _icon, ...props }: Record<string, unknown>) => React.createElement('input', props),
    Modal: ({ open, title, children, footer }: Record<string, unknown>) => open ? React.createElement('div', { role: 'dialog', 'aria-label': title }, children, footer) : null,
    SegmentedControl: ({ options, onChange }: Record<string, any>) => React.createElement('div', {}, options.map(({ value, label }: Record<string, string>) => React.createElement('button', { key: value, onClick: () => onChange(value) }, label))),
    SegmentedTabs: ({ items, onChange }: Record<string, any>) => React.createElement('div', { role: 'tablist' }, items.map(({ value, label }: Record<string, string>) => React.createElement('button', { key: value, onClick: () => onChange(value) }, label))),
    StateDot: () => null,
    Switch: ({ checked, onChange, disabled, label }: Record<string, any>) => React.createElement('button', { role: 'switch', 'aria-label': label, 'aria-checked': checked, disabled, onClick: () => onChange(!checked) }),
    IconPlusOutlineRegular: () => null, IconLinkOutlineRegular: () => null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'mcp/lib/client.js'), 'utf8'))(window)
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
beforeEach(() => {
  state = { available: true, revision: 'r1', servers: [], others: [] }
  asked = []
  apps = []
  gone = starting = false
  refusal = undefined
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const show = (): void => { root.render(requireReact('react').createElement(page, { renderFactorySlot: (name: string, { account }: Record<string, string>) => `${name} ${account}` })) }
const text = (): string => window.document.body.textContent ?? ''
async function until<T>(find: () => T | undefined | null | false, wait = 2_000): Promise<T> {
  for (let tries = 0; tries < wait / 10; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 800)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const click = async (label: string): Promise<void> => { (await until(() => all<HTMLButtonElement>('button').find(button => (button.getAttribute('aria-label') ?? button.textContent) === label && !button.disabled))).click() }
/** Types into the field with this label, as React expects it. */
const type = async (label: string, value: string): Promise<void> => {
  const field = await until(() => all<HTMLInputElement>('input, textarea').find(input => input.getAttribute('aria-label') === label || input.labels?.[0]?.textContent === label))
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const sent = (route: string): Record<string, any>[] => asked.filter(([name]) => name === route).map(([, body]) => body)

test('is a row below Skills, and says when there is nothing', async () => {
  expect([row.name, row.order, (row.label as () => string)()]).toEqual(['sidebar.panellist', 3, 'MCP'])
  show()
  await until(() => text().includes('No servers yet.'))
  state = { ...state, available: false }
  await until(() => text().includes('no support for MCP servers'))
}, 10_000)

test('adds a local program only after showing all of what it runs', async () => {
  show()
  await click('Add a server')
  await click('Local program')
  await click('Save')
  await until(() => text().includes('Enter a command.'))
  const command = all<HTMLInputElement>('input[aria-invalid]').find(({ labels }) => labels?.[0]?.textContent === 'Command')!
  expect(command.getAttribute('aria-describedby')!.split(' ').map(id => window.document.getElementById(id)!.textContent)).toContain('Enter a command.')
  await type('Name', ' notes ')
  await type('Command', 'npx')
  await type('Arguments', '-y\n\n@acme/notes server\n')
  await click('Add variable')
  await type('Name of variable 1', 'KEY')
  await type('Value of variable 1', 'hidden')
  // A new value is secret unless the person says otherwise.
  expect(all<HTMLInputElement>('input').find(input => input.getAttribute('aria-label') === 'Value of variable 1')!.type).toBe('password')
  await click('Save')
  await until(() => text().includes('/usr/bin/npx'))
  expect(text()).toContain('npx -y "@acme/notes server"')
  expect(text()).toContain('outside the sandbox')
  expect(text()).not.toContain('hidden')
  expect(sent('save')).toEqual([])

  await click('Cancel')
  await until(() => all('textarea').length > 0)
  expect(sent('save')).toEqual([])
  await click('Save')
  await click('Save and start')
  await until(() => all('[role=dialog]').length === 0)
  expect(sent('save')).toMatchObject([{ revision: 'r1', server: { name: 'notes', transport: 'stdio', command: 'npx', args: ['-y', '@acme/notes server'], env: [{ key: 'KEY', value: 'hidden', secret: true }] } }])
}, 10_000)

test('keeps arguments that its field cannot show, and does not let them be edited there', async () => {
  const args = ['-c', 'cd /srv\nexec server', '--sep', '', ' x ']
  state.servers = [{ ...local, raw: { ...local.raw, args } }]
  show()
  await click('Edit: notes')
  await type('Value of variable 1', 'new')
  expect(all<HTMLTextAreaElement>('textarea')[0]!.disabled).toBe(true)
  expect(text()).toContain('Change them in cordis.patch.yml')
  await click('Save')
  await click('Save and start')
  await until(() => sent('save').length === 1)
  expect(sent('save')[0]!.server.args).toEqual(args)
}, 10_000)

test('edits a server without its secrets, and keeps the form when the servers changed elsewhere', async () => {
  state.servers = [{ ...remote, raw: { ...remote.raw, oauth: undefined, headers: { Authorization: 'Bearer ${credential:MCP_WEB_TOKEN}' } } }]
  show()
  await click('Edit: web')
  await type('Address', 'https://web.example/v2')
  refusal = { status: 409, error: 'The servers changed elsewhere.' }
  state = { ...state, revision: 'r2' }
  await click('Save')
  await until(() => text().includes('The servers changed elsewhere.'))
  await click('Save')
  await until(() => all('[role=dialog]').length === 0)
  expect(sent('save').map(body => [body.revision, body.id, body.server.url, body.server.token, body.server.tokenRef])).toEqual([
    ['r1', 'mcp-server-web', 'https://web.example/v2', '', 'MCP_WEB_TOKEN'], ['r2', 'mcp-server-web', 'https://web.example/v2', '', 'MCP_WEB_TOKEN'],
  ])
}, 10_000)

test('switches, tests and removes', async () => {
  state.servers = [local, remote]
  state.others = [{ name: 'demo-tracker', connection: { state: 'failed', reason: 'load', lastError: 'it broke' } }]
  show()
  await until(() => text().includes('2 tools'))
  expect(text()).toContain('Sign-in needed')
  expect(text()).not.toContain('no grant')
  expect(text()).toContain('connector.account mcp:web')
  expect(text()).not.toContain('connector.account mcp:notes')
  expect(text()).toContain('demo-tracker')
  expect(text()).toContain('it broke')

  await click('Test: notes')
  await until(() => text().includes('It works. Tools: read, write'))
  expect(sent('test')).toEqual([{ name: 'notes' }])

  // Off needs no question. On does, and here the program would run in a folder that nobody chose.
  await click('Use notes')
  await until(() => sent('switch').length === 1)
  state = { ...state, servers: [{ ...local, state: 'off', connection: undefined, raw: { ...local.raw, cwd: undefined } }, remote] }
  await until(() => all('[role=switch]')[0]!.getAttribute('aria-checked') === 'false')
  await click('Use notes')
  await until(() => text().includes('The folder that bundsh is started in'))
  expect(sent('switch')).toHaveLength(1)
  await click('Start')
  await until(() => sent('switch').length === 2)
  expect(sent('switch')).toEqual([{ revision: 'r1', id: 'mcp-server-notes', enabled: false }, { revision: 'r1', id: 'mcp-server-notes', enabled: true }])

  refusal = { status: 400, error: 'It did not work.' }
  await click('Remove: notes')
  await until(() => text().includes('This also deletes the secrets'))
  expect(sent('remove')).toEqual([])
  all<HTMLButtonElement>('[role=dialog] button').find(button => button.textContent === 'Remove')!.click()
  await until(() => text().includes('It did not work.'))
  expect(sent('remove')).toEqual([{ revision: 'r1', id: 'mcp-server-notes' }])
}, 10_000)

test('a server that the form cannot show can be switched, but not edited', async () => {
  state.servers = [{ id: 'x', name: 'computed', state: 'off', inherited: true }]
  show()
  await until(() => text().includes('computed'))
  expect(all('button').map(button => button.textContent)).toEqual(['Your servers', 'From other apps', 'Add a server', ''])
  await click('Use computed')
  await until(() => text().includes('The page cannot show what it runs.'))
}, 10_000)

test('says that bundsh is not running, keeps the page, and goes on when it is back', async () => {
  gone = true
  show()
  await until(() => text().includes('bundsh is not running'))
  expect(text()).not.toContain('Failed to fetch')
  expect(text()).toContain('From other apps')

  gone = false
  starting = true
  await until(() => text().includes('If it has just started, wait a moment.'), 5_000)
  starting = false
  state.servers = [local]
  await until(() => text().includes('2 tools'), 5_000)
  expect(text()).not.toMatch(/bundsh is not running|the sign-in/u)
  // It ends again: what was there stays readable, and nothing can be changed.
  gone = true
  await until(() => text().includes('bundsh is not running'), 5_000)
  expect(text()).toContain('2 tools')
  expect(all<HTMLButtonElement>('button').filter(button => !button.disabled).map(button => button.textContent)).toEqual(['Your servers', 'From other apps'])
  // The other tab, opened meanwhile, fills itself once bundsh is back.
  apps = [{ key: 'cursor', label: 'Cursor', files: ['/c'], problems: [], servers: [{ id: 'j', digest: 'e', name: 'old', disabled: false, blocked: 'It uses SSE.' }] }]
  await click('From other apps')
  gone = false
  await until(() => text().includes('It uses SSE.'), 5_000)
  expect(text()).not.toContain('bundsh is not running')
}, 20_000)

test('copies a server of another app without ever having its secrets', async () => {
  const draft = { name: 'cur-sor', transport: 'streamable-http', url: 'https://cursor.example/mcp?key=abc', headers: [{ key: 'X-Key', value: '', secret: true, ref: 'from-app:header:X-Key' }], command: '', args: [], env: [], cwd: '', auth: 'token', token: '', tokenRef: 'from-app:token', clientId: '', scope: '' }
  apps = [
    { key: 'cursor', label: 'Cursor', files: ['/c'], problems: [], servers: [{ id: 'i', digest: 'd', name: 'cur sor', disabled: true, draft }, { id: 'j', digest: 'e', name: 'old', disabled: false, blocked: 'It uses SSE.' }] },
    { key: 'claude', label: 'Claude Code', files: ['/d'], problems: ['/d has a mistake in it.'], servers: [{ id: 'k', digest: 'f', name: 'web', disabled: false, draft: { ...draft, name: 'web' }, added: 'mine', project: '/work/demo' }] },
    { key: 'gemini', label: 'Gemini', files: ['/e'], problems: [], servers: [] },
  ]
  show()
  await until(() => text().includes('No servers yet.'))
  // Other apps' files are read only once the person opens the tab.
  expect(sent('found')).toEqual([])
  await click('From other apps')
  await until(() => text().includes('It uses SSE.'))
  for (const part of ['Off there', 'Added as mine', 'Only for /work/demo', '/d has a mistake in it.', 'https://cursor.example/mcp']) expect(text()).toContain(part)
  for (const part of ['key=abc', 'Gemini']) expect(text()).not.toContain(part)
  expect(all('button').filter(button => button.textContent === 'Add')).toHaveLength(1)

  await click('Add cur sor from Cursor')
  await until(() => all('[role=dialog]').length > 0)
  expect(all('[role=dialog]')[0]!.getAttribute('aria-label')).toBe('Add a server from Cursor')
  expect(all<HTMLInputElement>('input').filter(input => input.placeholder === 'Copied when you save')).toHaveLength(2)
  await click('Save')
  await until(() => all('[role=dialog]').length === 0)
  expect(sent('save')).toEqual([{ revision: 'r1', server: draft, origin: { app: 'cursor', id: 'i', digest: 'd' } }])
  expect(sent('found')).toHaveLength(2)
}, 10_000)

test('fills the form from pasted JSON, and asks for what is only an example', async () => {
  show()
  await click('Add a server')
  await click('Paste JSON')
  await type('JSON from the documentation of the server', 'npx notes')
  await click('Fill in the form')
  await until(() => text().includes('This is not JSON.'))
  await type('JSON from the documentation of the server', '{"mcpServers":{"web":{"type":"sse","url":"https://web.example"},"notes":{"command":"npx","args":["-y","notes"],"env":{"KEY":"YOUR_KEY"}}}}')
  await click('Fill in the form')
  await click('Use web')
  await until(() => text().includes('web cannot be added. It uses SSE'))
  await click('Use notes')
  await until(() => all<HTMLInputElement>('input').some(input => input.value === 'npx'))
  await click('Save')
  await until(() => text().includes('Enter a value for each new secret.'))
  await type('Value of variable 1', 'real')
  await click('Save')
  await until(() => text().includes('npx -y notes'))
  expect(sent('save')).toEqual([])
  await click('Save and start')
  await until(() => sent('save').length === 1)
  expect(sent('save')[0]!.server).toMatchObject({ name: 'notes', transport: 'stdio', command: 'npx', args: ['-y', 'notes'], env: [{ key: 'KEY', value: 'real', secret: true }] })
  expect(sent('save')[0]!.origin).toBeUndefined()
}, 10_000)
