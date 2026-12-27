/** Uses the committed Skills page in jsdom, from the engine's own tests. A stand-in for the engine answers when a test lets it. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { packages } from './helpers.ts'

type Component = () => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const zone = process.env.TZ

let window: Window & typeof globalThis
let page: Component
let root: { render(node: unknown): void; unmount(): void }
let plugins: { id: string; enabled: boolean; approved: boolean }[]
let needsApproval: boolean
/** What the engine says about an install that worked. */
let installed: { approved: boolean; upToDate?: boolean }
/** Ends the request that the page waits for, like a server that is connected or an install that failed. */
let answer: (error?: string) => void

const evening = '2026-12-27T01:23:45.000Z'
const slow = ['/marketplace/plugin-install', '/marketplace/plugin-toggle']

async function engine(url: string): Promise<Response> {
  const path = new URL(url).pathname.replace('/api/bundsh-skills-manager', '')
  const ok = (data: unknown) => Response.json({ ok: true, data })
  if (slow.includes(path)) {
    const error = await new Promise<string | undefined>((resolve) => { answer = resolve })
    return error ? Response.json({ ok: false, error }, { status: 400 }) : ok({ skills: [], ...installed })
  }
  if (path === '/entry-location') return ok({ location: 'both' })
  if (path === '/trash') return ok({ items: [{ id: 't', name: 'old', description: '', rootLabel: 'Bundsh skills', originalPath: '/x', deletedAt: evening }] })
  if (path === '/state') return ok({ scope: 'global', roots: [], skills: [], workspaces: [], trashCount: 1 })
  if (path === '/marketplace/plugin-preview') return ok({ id: 'demo@local', commit: 'c'.repeat(40), digest: 'd', needsApproval, alreadyApproved: !needsApproval, programs: ['MCP server slow runs: x'], leftOut: [], skills: ['one'] })
  if (path === '/marketplace') return ok({
    available: true, skills: [],
    catalogs: [{ name: 'local', source: '/catalog', updated: evening, plugins: ['demo@local', 'other@local'].map(id => ({ id, description: '', installed: plugins.some(plugin => plugin.id === id) })) }],
    plugins: plugins.map(plugin => ({ ...plugin, commit: 'c'.repeat(40), skills: [], programs: ['MCP server slow runs: x'], servers: [{ name: 'slow', state: 'connected' }] })),
  })
  throw new Error(`The page asked for ${path}`)
}

beforeAll(() => {
  // Where the evening of the 26th is already the 27th in UTC.
  process.env.TZ = 'America/Chicago'
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, fetch: engine })
  const React = requireReact('react')
  const tabs = (entries: 'items' | 'options') => ({ onChange, ...props }: Record<string, any>) => React.createElement('div', {},
    props[entries].map(({ value, label }: Record<string, string>) => React.createElement('button', { key: value, onClick: () => onChange(value) }, label)))
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', props),
    Modal: ({ open, children, footer }: Record<string, unknown>) => open === false ? null : React.createElement('div', { role: 'dialog' }, children, footer),
    Switch: ({ checked, onChange, disabled }: Record<string, any>) => React.createElement('button', { role: 'switch', disabled, onClick: () => onChange(!checked) }),
    Tag: ({ children }: Record<string, unknown>) => React.createElement('span', { className: 'tag' }, children),
    SegmentedTabs: tabs('items'), SegmentedControl: tabs('options'),
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'skills-manager/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    effect: () => {}, locale: { register: () => {}, bind: () => (key: string) => key },
    slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: Component) => { if (name === 'main') page = component } },
  })
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

beforeEach(() => {
  plugins = []
  needsApproval = true
  installed = { approved: true }
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 200; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent?.slice(0, 600)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const click = async (text: string): Promise<void> => { (await until(() => all<HTMLButtonElement>('button').find(element => element.textContent === text && !element.disabled))).click() }
const notice = (text: string) => until(() => all('.bsm-banner').find(element => element.textContent?.startsWith(text)))
/** Answer the question about a plugin's programs, once the page behind it has loaded again: until then its buttons are off. */
async function decide(text: string): Promise<void> {
  await until(() => all('[role=dialog]')[0] && all<HTMLButtonElement>('.bsm-row button').every(element => !element.disabled))
  await click(text)
}
/** What the buttons beside a plugin say. */
const buttons = (id: string) => all('.bsm-row').filter(row => row.querySelector('.bsm-skill-name')?.textContent === id).flatMap(row => [...row.querySelectorAll('button:not([role])')].map(element => element.textContent))

test('an install says what it waits for, at the top and on the button', async () => {
  await click('Marketplace')
  await click('Install')
  await decide('Allow everything')
  const waiting = await notice('Installing demo@local and starting its programs…')
  // Not green: nothing has worked yet.
  expect(waiting.className).not.toContain('bsm-banner-ok')
  expect(buttons('demo@local')).toEqual(['Installing…'])
  expect(buttons('other@local')).toEqual(['Install'])
  plugins = [{ id: 'demo@local', enabled: true, approved: true }]
  answer()
  expect((await notice('Installed demo@local.')).className).toContain('bsm-banner-ok')
  await until(() => buttons('demo@local').join() === 'Upgrade,Uninstall,Upgrade')
})

test('an install without programs does not promise to start any', async () => {
  await click('Marketplace')
  await click('Install')
  await decide('Skills & commands only')
  await notice('Installing demo@local…')
  installed = { approved: false }
  answer()
  await notice('Installed demo@local (skills & commands only).')
})

test('an error takes the place of the message', async () => {
  await click('Marketplace')
  await click('Install')
  await decide('Allow everything')
  await notice('Installing demo@local')
  answer('The disk is full')
  expect((await notice('The disk is full')).className).toContain('bsm-banner-err')
  await until(() => buttons('demo@local').join() === 'Install')
})

test('an upgrade that needs no approval, and turning a plugin on, say it too', async () => {
  plugins = [{ id: 'demo@local', enabled: false, approved: true }]
  needsApproval = false
  await click('Marketplace')
  await click('Upgrade')
  await notice('Upgrading demo@local and starting its programs…')
  expect(buttons('demo@local')).toEqual(['Upgrading…', 'Uninstall', 'Upgrading…'])
  answer()
  await notice('Upgraded demo@local.');
  (await until(() => all<HTMLButtonElement>('button[role=switch]').find(element => !element.disabled))).click()
  await notice('Enabling demo@local and starting its programs…')
  answer()
  await notice('demo@local enabled.')
})

test('an answer about a plugin that did not change says what became of its programs', async () => {
  plugins = [{ id: 'demo@local', enabled: true, approved: false }]
  await click('Marketplace')
  for (const [choice, approved, result] of [
    ['Skills & commands only', false, 'demo@local is already up to date. Its programs are blocked.'],
    ['Allow everything', true, 'demo@local is already up to date. Its programs are now allowed.'],
  ] as const) {
    await click('Upgrade')
    await decide(choice)
    await notice('Upgrading demo@local')
    installed = { approved, upToDate: true }
    answer()
    await notice(result)
  }
})

test('the page goes by what the engine did, not by what was asked for', async () => {
  plugins = [{ id: 'demo@local', enabled: true, approved: false }]
  await click('Marketplace')
  await click('Upgrade')
  await decide('Allow everything')
  await notice('Upgrading demo@local')
  installed = { approved: false }
  answer()
  await notice('Upgraded demo@local (skills & commands only).')
})

test('dates are those of the user, not of UTC', async () => {
  await click('Marketplace')
  await until(() => all('.bsm-group-path').some(element => element.textContent === '/catalog · updated 2026-12-26'))
  await click('Trash (1)')
  await until(() => all('.tag').some(element => element.textContent === '2026-12-26'))
})
