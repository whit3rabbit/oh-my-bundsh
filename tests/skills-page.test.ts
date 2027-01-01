/** Uses the committed Skills page in jsdom, from the engine's own tests. A stand-in for the engine answers when a test lets it. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fallback } from '../packages/skills-manager/src/client/locales.ts'
import { serverState, sourceName } from '../packages/skills-manager/src/client/text.ts'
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
let plugins: { id: string; enabled: boolean; approved: boolean; leftOut?: string[] }[]
let needsApproval: boolean
/** What the engine says about an install that worked. */
let installed: { approved: boolean; upToDate?: boolean; leftOut?: string[] }
/** Plugins of a new catalog that are not supported. */
let skipped: { name: string; reason: string }[]
let roots: unknown[]
let skills: unknown[]
let workspaces: unknown[]
let stateProblem: unknown
/** What the engine answers about `npx skills`. Text is an error. */
let npx: Record<string, unknown>
let asked: [path: string, body: Record<string, unknown>][]
/** Ends the request that the page waits for, like a server that is connected or an install that failed. */
let answer: (error?: string) => void

const evening = '2026-12-27T01:23:45.000Z'
const slow = ['/marketplace/plugin-install', '/marketplace/plugin-toggle']

/** Whether bundsh ended while its page is still open. */
let gone = false
/** Whether bundsh has just started, and does not know any sign-in yet. */
let starting = false

async function engine(url: string, init?: RequestInit): Promise<Response> {
  if (gone) throw new TypeError('Failed to fetch')
  if (starting) return Response.json({}, { status: 401 })
  const path = new URL(url).pathname.replace('/api/bundsh-skills-manager', '')
  const ok = (data: unknown) => Response.json({ ok: true, data })
  if (slow.includes(path)) {
    const error = await new Promise<string | undefined>((resolve) => { answer = resolve })
    return error ? Response.json({ ok: false, error }, { status: 400 }) : ok({ skills: [], leftOut: [], ...installed })
  }
  if (path === '/entry-location') return ok({ location: 'both' })
  if (path === '/trash') return ok({ items: [{ id: 't', name: 'old', description: '', rootKey: 'dsh', rootLabel: 'Bundsh skills', originalPath: '/x', deletedAt: evening }] })
  if (path === '/state') return ok({ scope: 'global', roots, skills, workspaces, ...workspaces.length > 0 && { workspace: '/work/demo' }, trashCount: 1, stateProblem })
  if (path.startsWith('/npx/')) {
    asked.push([path, JSON.parse(String(init?.body))])
    const reply = npx[path]
    if (typeof reply === 'string') return Response.json({ ok: false, error: reply }, { status: 400 })
    return ok(reply)
  }
  if (path === '/marketplace/catalog-add') return ok({ name: 'more', count: 2, skipped })
  if (path === '/marketplace/plugin-preview') return ok({ id: 'demo@local', commit: 'c'.repeat(40), digest: 'd', needsApproval, alreadyApproved: !needsApproval, programs: ['MCP server slow runs: x'], leftOut: [], skills: ['one'] })
  if (path === '/marketplace') return ok({
    available: true, skills: [],
    catalogs: [{ name: 'local', source: '/catalog', updated: evening, plugins: ['demo@local', 'other@local'].map(id => ({ id, description: '', installed: plugins.some(plugin => plugin.id === id) })) }],
    plugins: plugins.map(plugin => ({ leftOut: [], ...plugin, commit: 'c'.repeat(40), skills: [], programs: ['MCP server slow runs: x'], servers: [{ name: 'slow', state: 'connected' }] })),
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
    effect: () => {}, locale: { register: () => {}, bind: () => fallback },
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
  skipped = []
  roots = []
  skills = []
  workspaces = []
  stateProblem = undefined
  npx = { '/npx/list': { skills: [] } }
  asked = []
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
const type = (input: HTMLInputElement, text: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, text)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}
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

test('a new catalog names the plugins that it skipped', async () => {
  await click('Marketplace')
  const source = await until(() => all<HTMLInputElement>('input[placeholder^="owner/repo"]')[0])
  type(source, 'me/more')
  await click('Add catalog')
  expect((await notice('Added catalog "more"')).querySelector('span')?.textContent).toBe('Added catalog "more" (2 plugins).')
  skipped = [{ name: 'from-npm', reason: 'npm is not supported' }, { name: 'odd', reason: 'no source' }]
  type(source, 'me/more')
  await click('Add catalog')
  await notice('Added catalog "more" (2 plugins). Not supported: from-npm (npm is not supported), odd (no source).')
})

test('what bundsh does not load of a plugin is said after the install, and stays in the list', async () => {
  const leftOut = ['agents: not supported', '2 links left out']
  const said = 'Not loaded: agents: not supported; 2 links left out'
  await click('Marketplace')
  await click('Install')
  await decide('Allow everything')
  await notice('Installing demo@local')
  plugins = [{ id: 'demo@local', enabled: true, approved: true, leftOut }]
  installed = { approved: true, leftOut }
  answer()
  await notice(`Installed demo@local. ${said}`)
  const inList = () => all('.bsm-row').some(row => row.textContent?.includes('programs allowed') && row.textContent.includes(said))
  await until(inList)
  needsApproval = false
  await click('Upgrade')
  await notice('Upgrading demo@local')
  answer()
  await notice(`Upgraded demo@local. ${said}`)
  plugins = [{ id: 'demo@local', enabled: true, approved: true }]
  await click('Refresh')
  await until(() => !inList())
})

test('knows the English names and states that the engine\'s half sends', () => {
  const discovery = readFileSync(join(packages, 'skills-manager/src/discovery.ts'), 'utf8')
  for (const name of ['Bundsh skills', 'Shared Agent', 'Marketplace plugins', 'Project Agent', 'Project DSH']) {
    expect(discovery).toContain(`label: '${name}'`)
    expect(sourceName(fallback, name)).toBe(name)
    expect(sourceName(key => key, name)).not.toBe(name)
  }
  expect(sourceName(key => key, 'Claude Code')).toBe('Claude Code')
  for (const state of ['connected', 'not started', 'stopped', 'waiting-credentials', 'another']) expect(serverState(fallback, state)).toBe(state)
})

test('says that bundsh is not running, not that a fetch failed', async () => {
  await until(() => document.body.textContent?.includes('Global'))
  gone = true
  try {
    await click('Refresh')
    await notice('bundsh is not running')
    gone = false
    starting = true
    await click('Refresh')
    await notice('bundsh does not accept the sign-in')
  } finally { gone = starting = false }
  expect(document.body.textContent).not.toContain('Failed to fetch')
}, 10_000)

test('dates are those of the user, not of UTC', async () => {
  await click('Marketplace')
  await until(() => all('.bsm-group-path').some(element => element.textContent === '/catalog · updated 2026-12-26'))
  await click('Trash (1)')
  await until(() => all('.tag').some(element => element.textContent === '2026-12-26'))
})

test('a damaged settings file is named on the page, with what it means and what to do, until it is repaired', async () => {
  const file = '/home/.bundsh/skills-manager/state.json'
  stateProblem = { file, reason: 'Unexpected token', lastKnown: false }
  await click('Trash (1)')
  const unknown = await notice(`${file} cannot be read`)
  for (const part of ['Unexpected token', 'every source is off', 'Repair the file, or delete it']) expect(unknown.textContent).toContain(part)
  expect(unknown.querySelector('button')).toBeNull()
  stateProblem = { file, reason: 'Unexpected token', lastKnown: true }
  await click('Refresh')
  await until(() => unknown.textContent?.includes('still in use'))
  stateProblem = undefined
  await click('Refresh')
  await until(() => all('.bsm-banner').length === 0)
})

/** The shared folder with a skill from `npx skills` and one written by hand, and Claude Code, which links to the first. */
function shared(): void {
  const root = { scope: 'global', rank: 1, writable: false, external: true, enabled: true, exists: true }
  roots = [
    { ...root, key: 'agents', label: 'Shared Agent', path: '/home/.agents/skills', count: 2, linked: 0 },
    { ...root, key: 'claude', label: 'Claude Code', path: '/home/.claude/skills', count: 0, linked: 1 },
    { ...root, key: 'crush', label: 'Crush', path: '/home/.config/crush/skills', count: 0, linked: 0 },
  ]
  skills = ['added', 'by-hand'].map(name => ({
    id: name, name, description: '', path: `/home/.agents/skills/${name}/SKILL.md`, folder: `/home/.agents/skills/${name}`, rootKey: 'agents', rootLabel: 'Shared Agent',
    scope: 'global', kind: 'bundle', status: 'enabled', enabled: true, sourceEnabled: true, writable: false, external: true,
    invocation: { modelInvocable: true, userInvocable: true }, descriptionTokens: 1, ...name === 'added' ? { linkedFrom: ['claude'] } : {},
  }))
  npx['/npx/list'] = { skills: [{ name: 'added', source: 'owner/repo', edited: true, path: '/home/.agents/skills/added', folders: ['/home/.agents/skills/added', '/home/.claude/skills/added'], apps: ['Claude Code'] }] }
}
const refresh = async (): Promise<void> => {
  await click('Trash (1)')
  await click('Global')
}
const row = (name: string) => until(() => all('.bsm-row').find(element => element.querySelector('.bsm-skill-name')?.textContent === name))

test('each app has its icon, and a shared skill shows the apps that link to it', async () => {
  shared()
  await refresh()
  const icon = await until(() => all('.bsm-group-head [data-source=claude]')[0])
  expect(icon.tagName.toLowerCase()).toBe('svg')
  // No picture of Crush is free to use, so it has its initial.
  expect(all('.bsm-group-head [data-source=crush]')[0]?.textContent).toBe('C')
  expect((await row('added')).querySelector('[data-source=claude]')).not.toBeNull()
  expect((await row('by-hand')).querySelector('[data-source=claude]')).toBeNull()
})

test('only a skill of npx skills can be removed, after a question that says what is lost', async () => {
  shared()
  await refresh()
  await until(() => buttons('added').includes('Remove'))
  expect(buttons('by-hand')).not.toContain('Remove')
  const questions: string[] = []
  let yes = false
  window.confirm = (text) => { questions.push(text!); return yes }
  await click('Remove')
  expect(asked.some(([path]) => path === '/npx/remove')).toBe(false)
  for (const part of ['owner/repo', 'These apps lose it too: Claude Code.', 'Your changes are lost.', 'not moved to Trash']) expect(questions[0]).toContain(part)
  yes = true
  npx['/npx/remove'] = { removed: 'added', apps: ['Claude Code'] }
  npx['/npx/list'] = { skills: [] }
  await click('Remove')
  await notice('Removed "added".')
  expect(asked.find(([path]) => path === '/npx/remove')?.[1]).toEqual({ scope: 'global', name: 'added' })
  await until(() => !buttons('added').includes('Remove'))
})

test('skills are added from a source, for the apps that the user ticks', async () => {
  npx['/npx/preview'] = {
    available: [{ name: 'one', description: '' }, { name: 'two', description: '' }], unusable: ['Bad Name'],
    apps: [{ id: 'cursor', name: 'Cursor', shared: true }, { id: 'claude-code', name: 'Claude Code', shared: false }],
  }
  npx['/npx/add'] = 'The disk is full'
  await refresh()
  await click('Add skills')
  const source = await until(() => all<HTMLInputElement>('#bsm-npx-source')[0])
  type(source, ' owner/repo ')
  await click('Fetch skills')
  const boxes = await until(() => all<HTMLInputElement>('[role=dialog] input[type=checkbox]').length === 3 && all<HTMLInputElement>('[role=dialog] input[type=checkbox]'))
  expect(boxes.map(box => box.checked)).toEqual([false, false, false])
  const text = all('[role=dialog]')[0]!.textContent
  expect(text).toContain('Bad Name')
  expect(text).toContain('and so do Cursor')
  boxes[1]!.click()
  boxes[2]!.click()
  await click('Install (1)')
  await notice('The disk is full')
  npx['/npx/add'] = { installed: ['two'], failed: [{ name: 'two', error: 'Claude Code: no access' }] }
  await click('Install (1)')
  expect((await notice('Installed two from owner/repo. Not everything worked. two: Claude Code: no access')).className).toContain('bsm-banner-err')
  expect(asked.findLast(([path]) => path === '/npx/add')?.[1]).toEqual({ scope: 'global', source: 'owner/repo', skills: ['two'], apps: ['claude-code'] })
  expect(all('[role=dialog]')).toHaveLength(0)
})

test('the page works when npx skills cannot be asked', async () => {
  shared()
  npx['/npx/list'] = 'No runner'
  await refresh()
  await row('added')
  expect(buttons('added')).not.toContain('Remove')
  expect(all('.bsm-banner-err')).toHaveLength(0)
})

test('on the Project tab, skills are listed, added and removed in that project only', async () => {
  shared()
  await click('Project')
  await until(() => window.document.body.textContent?.includes('No registered workspaces found.'))
  // No project, so there is nowhere to add to.
  expect(all('button').some(element => element.textContent === 'Add skills')).toBe(false)
  expect(asked.some(([, body]) => body.scope === 'project')).toBe(false)

  workspaces = [{ path: '/work/demo', label: 'demo' }]
  const place = { scope: 'project', workspace: '/work/demo' }
  await click('Refresh')
  await until(() => buttons('added').includes('Remove'))
  expect(asked.at(-1)).toEqual(['/npx/list', place])
  window.confirm = () => true
  npx['/npx/remove'] = { removed: 'added', apps: [] }
  await click('Remove')
  await notice('Removed "added".')
  expect(asked.find(([path]) => path === '/npx/remove')?.[1]).toEqual({ ...place, name: 'added' })
  await click('Add skills')
  await until(() => all('#bsm-npx-source')[0])
})
