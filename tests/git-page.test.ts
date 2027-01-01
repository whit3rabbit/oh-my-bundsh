/** Uses the built unified Settings > Git page (`packages/git/lib/client.js`) in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { ProgramsResponse, State } from '../packages/git/src/shared.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown
type Op = { op: 'set'; path: string[]; value: unknown } | { op: 'unset'; path: string[] }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let Page: Component
let pageInject: () => Record<string, unknown>
let forgeHostSettings: { open(): void } | undefined
let navOpened: { section: string }[]
let settingsDoc: { worktrees: boolean; forge: boolean; githubHosts?: string[]; gitlabHosts?: string[]; giteaHosts?: string[] }
let settingsRev: number
let mutations: { ns: string; ops: Op[]; rev: number | undefined }[]
let programsAnswer: ProgramsResponse
let state: State
let sent: [route: string, body: Record<string, unknown>][]
let refuse: string | undefined
let copied: string[]
/** Answers instead of the stand-in, also later. */
let hook: ((route: string, body?: Record<string, unknown>) => Promise<Response> | undefined) | undefined

const key = { name: 'work', type: 'ssh-ed25519', fingerprint: 'SHA256:abc', comment: 'ada', publicKey: 'ssh-ed25519 AAAA ada' }

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string, init?: RequestInit) => {
      const route = url.replace('/api/bundsh-git/', '')
      if (route === 'programs') return Response.json(programsAnswer)
      const special = hook?.(route, init?.body === undefined ? undefined : JSON.parse(init.body as string))
      if (special !== undefined) return special
      if (init?.body === undefined) return Response.json(state)
      const body = JSON.parse(init.body as string) as Record<string, unknown>
      sent.push([route, body])
      if (refuse !== undefined) return Response.json({ error: refuse }, { status: 400 })
      if (route === 'token') return Response.json({ message: 'gh is signed in.' })
      if (route === 'hosts') return Response.json({ hosts: body.hosts, sshFile: state.sshFile, sshRevision: 'r2', sshError: null })
      if (route === 'config') state = { ...state, own: { ...state.own, ...body.changes as object }, effective: { ...state.effective, ...body.changes as object } }
      return Response.json(state)
    },
  })
  const React = requireReact('react')
  const primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }),
    writeClipboard: async (text: string) => { copied.push(text); return true },
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'git/lib/client.js'), 'utf8'))(window)

  const remote = {
    $on: () => () => {},
    settings: {
      describe: async () => ({ ok: true, value: { writable: true, namespaces: [{ ns: 'bundsh-git', value: settingsDoc, revision: settingsRev }] } }),
      mutate: async (ns: string, ops: Op[], rev: number | undefined) => {
        mutations.push({ ns, ops, rev })
        const next: Record<string, unknown> = { ...settingsDoc }
        for (const op of ops) {
          const field = op.path[0]!
          if (op.op === 'unset') delete next[field]
          else next[field] = op.value
        }
        settingsDoc = next as typeof settingsDoc
        settingsRev += 1
        return { ok: true, value: { ns, value: settingsDoc, revision: settingsRev } }
      },
    },
  }
  const fakeCtx = {
    remote,
    on: () => () => {},
    get: (name: string) => name === 'settingsNavigation' ? { open: (target: { section: string }) => { navOpened.push(target) } } : undefined,
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: (slot: { inject?: () => Record<string, unknown> }, component: Component) => {
        Page = component
        pageInject = slot.inject ?? (() => ({}))
      },
    },
    inject: (deps: string[], fn: (scope: unknown) => void) => {
      if (deps.includes('settingsNavigation')) {
        fn({
          effect: (run: () => () => void) => { run() },
          reflect: {
            provide: (service: string, value: { open(): void }) => {
              if (service === 'forgeHostSettings') forgeHostSettings = value
              return () => {}
            },
          },
        })
      }
    },
  }
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply(fakeCtx)
})

afterAll(() => {
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})

beforeEach(() => {
  state = {
    git: true, ssh: true, gh: true, glab: false, store: null, file: '/home/ada/.gitconfig', own: { 'user.name': 'Ada' }, effective: { 'user.name': 'Ada' },
    repositories: [{ path: '/code/demo', label: 'demo' }], keys: [key], hosts: [], sshFile: '/home/ada/.ssh/config', sshRevision: 'r1', sshError: null,
  }
  settingsDoc = { worktrees: true, forge: false }
  settingsRev = 1
  mutations = []
  navOpened = []
  programsAnswer = { git: true, node: true, gh: true, glab: false, gt: false, authSummary: [] }
  sent = []
  copied = []
  refuse = undefined
  hook = undefined
  Object.assign(window, { isSecureContext: true })
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})

afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const text = (): string => window.document.body.textContent ?? ''
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 1500)}`)
}
const field = (label: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null => {
  const id = [...window.document.querySelectorAll('label')].find(({ textContent }) => textContent === label)?.htmlFor
  if (id !== undefined && id !== '') return window.document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
  return ([...window.document.querySelectorAll('[aria-label]')].find(el => el.getAttribute('aria-label') === label) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined) ?? null
}
const button = (label: string) => [...window.document.querySelectorAll('button')].find(({ textContent }) => textContent === label)
const press = async (label: string): Promise<void> => { (await until(() => { const found = button(label); return found?.disabled === false && found })).click() }
const openTab = async (label: string): Promise<void> => {
  const tab = await until(() => [...window.document.querySelectorAll('[role="tab"]')].find(el => el.textContent === label) as HTMLButtonElement | undefined)
  tab.click()
  await until(() => tab.getAttribute('aria-selected') === 'true')
}
async function enter(label: string, value: string): Promise<void> {
  const found = await until(() => field(label))
  const type = found.tagName === 'SELECT' ? window.HTMLSelectElement : found.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement : window.HTMLInputElement
  Object.getOwnPropertyDescriptor(type.prototype, 'value')!.set!.call(found, value)
  found.dispatchEvent(new window.Event(found.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  await Bun.sleep(5)
}
const show = async (): Promise<void> => {
  root.render(requireReact('react').createElement(Page, pageInject()))
  await until(() => field('Name'))
}
const valueOf = (label: string): string => field(label)!.value

test('shows each change before it saves only that', async () => {
  await show()
  expect(text()).toContain('Git does not know who you are')
  expect(button('Save')!.disabled).toBe(true)
  await enter('Email', 'ada')
  expect(text()).toContain('not an email address')
  expect(field('Email')!.getAttribute('aria-invalid')).toBe('true')
  expect(window.document.getElementById(field('Email')!.getAttribute('aria-describedby')!)!.textContent).toContain('not an email address')
  expect(button('Save')!.disabled).toBe(true)
  await enter('Email', 'ada@example.com')
  expect(field('Email')!.hasAttribute('aria-invalid')).toBe(false)
  await enter('Name', 'Ada L')
  await enter('Sign commits', 'key:work')
  for (const line of ['user.name: Ada → Ada L', 'user.email: ada@example.com', 'gpg.format: ssh', 'user.signingkey: ~/.ssh/work.pub', 'commit.gpgsign: true']) expect(text()).toContain(line)
  expect(sent).toEqual([])
  await press('Save')
  await until(() => !text().includes('Save writes this'))
  expect(sent).toEqual([['config', {
    file: '/home/ada/.gitconfig', seen: { 'user.name': 'Ada' },
    changes: { 'user.name': 'Ada L', 'user.email': 'ada@example.com', 'gpg.format': 'ssh', 'user.signingkey': '~/.ssh/work.pub', 'commit.gpgsign': 'true' },
  }]])
})

test('keeps what was typed when the file changed elsewhere, and Undo changes clears the error', async () => {
  await show()
  await enter('Name', 'Ada L')
  refuse = 'changed elsewhere'
  state = { ...state, own: { 'user.name': 'Eve' } }
  await press('Save')
  await until(() => text().includes('user.name: Eve → Ada L'))
  expect(window.document.querySelector('[role=alert]')?.textContent).toBe('changed elsewhere')
  await press('Undo changes')
  await until(() => window.document.querySelector('[role=alert]') === null)
  expect(valueOf('Name')).toBe('Eve')
})

test('SSH tab writes hosts only after showing them, and copies only the public key', async () => {
  await show()
  await openTab('SSH')
  await press('Copy public key')
  await until(() => copied.length > 0)
  expect(copied).toEqual([key.publicKey])
  await press('Add host')
  await enter('SSH host', '*')
  expect(button('Save hosts')!.disabled).toBe(true)
  await enter('SSH host', 'https://GitHub.com/')
  expect(text()).toContain('Host github.com\n  IdentityFile ~/.ssh/work')
  await press('Save hosts')
  await until(() => text().includes('Saved.'))
  expect(sent).toEqual([['hosts', { hosts: [{ host: 'github.com', key: 'work' }], revision: 'r1' }]])
})

test('Accounts & tokens tab forgets a token once sent, and omits (@) when user is undefined', async () => {
  state = { ...state, knownHosts: [{ kind: 'github', host: 'github.com', source: 'pat' }] }
  await show()
  await openTab('Accounts & tokens')
  for (const answer of ['gh did not take the token', undefined]) {
    refuse = answer
    await enter('Token', 'test-token-0123456789')
    await press('Sign in')
    await until(() => text().includes(answer ?? 'gh is signed in.'))
    expect(field('Token')!.value).toBe('')
  }
  expect(sent[1]).toEqual(['token', { kind: 'github', host: 'github.com', username: '', token: 'test-token-0123456789', git: true, mode: 'cli' }])
  // Regression: undefined patUser/envUser must not render "(@)".
  hook = route => route === 'auth/status'
    ? Promise.resolve(Response.json({ kind: 'github', host: 'github.com', cliInstalled: true, cliSignedIn: false, patSaved: true, patValid: true, envVar: 'GH_TOKEN', envAllowed: true, envValid: true }))
    : undefined
  await press('Check status')
  await until(() => text().includes('PAT: valid'))
  expect(text()).not.toContain('(@)')

  await enter('Kind', 'gitlab')
  expect(text()).toContain('glab is not installed')
  expect((field('Token') as HTMLInputElement).disabled).toBe(true)
  await enter('Kind', 'other')
  expect(text()).toContain('Git has no credential store here')
})

test('takes no token over a connection that others can read', async () => {
  Object.assign(window, { isSecureContext: false })
  await show()
  await openTab('Accounts & tokens')
  expect(field('Token')).toBeNull()
  expect(text()).toContain('without encryption')
})

/** An answer that comes when the test says so. */
function later(): { answer: Promise<Response>; give(body: object): Promise<void> } {
  let resolve!: (response: Response) => void
  const answer = new Promise<Response>((done) => { resolve = done })
  return { answer, give: async (body) => { resolve(Response.json(body)); await Bun.sleep(40) } }
}

test('a sign-in that ends late changes neither what was typed nor the chosen repository', async () => {
  await show()
  await openTab('Accounts & tokens')
  const token = later()
  hook = route => route === 'token' ? token.answer : undefined
  await enter('Token', 'test-token-0123456789')
  await press('Sign in')
  await openTab('General')
  await enter('Applies to', '/code/demo')
  await until(() => valueOf('Applies to') === '/code/demo' && !(field('Name') as HTMLInputElement).disabled)
  await enter('Name', 'Typed meanwhile')
  await token.give({ message: 'gh is signed in.' })
  await Bun.sleep(20)
  expect([valueOf('Name'), valueOf('Applies to')]).toEqual(['Typed meanwhile', '/code/demo'])
})

test('hosts can be saved again after the file changed elsewhere', async () => {
  await show()
  await openTab('SSH')
  state = { ...state, sshRevision: 'r9' }
  const revisions: unknown[] = []
  hook = (route, body) => {
    if (route !== 'hosts') return undefined
    revisions.push(body!.revision)
    return Promise.resolve(body!.revision === 'r9' ? Response.json({ hosts: body!.hosts, sshFile: state.sshFile, sshRevision: 'r10', sshError: null }) : Response.json({ error: 'changed elsewhere' }, { status: 400 }))
  }
  await press('Add host')
  await enter('SSH host', 'github.com')
  await press('Save hosts')
  await until(() => text().includes('changed elsewhere'))
  expect(valueOf('SSH host')).toBe('github.com')
  await press('Save hosts')
  await until(() => text().includes('Saved.'))
  expect(revisions).toEqual(['r1', 'r9'])
})

test('nothing can be typed or chosen while another repository loads', async () => {
  await show()
  const loaded = later()
  hook = route => route.includes('?folder=') ? loaded.answer : undefined
  await enter('Applies to', '/code/demo')
  expect([field('Name'), field('Applies to')].map(found => (found as HTMLInputElement).disabled)).toEqual([true, true])
  await loaded.give({ ...state, own: {} })
  expect([valueOf('Name'), valueOf('Applies to'), (field('Name') as HTMLInputElement).disabled]).toEqual(['', '/code/demo', false])
})

test('a repository that merges says so to Git, also when the user stops elsewhere', async () => {
  await show()
  await enter('Applies to', '/code/demo')
  await until(() => valueOf('Applies to') === '/code/demo' && !(field('Name') as HTMLInputElement).disabled)
  await enter('When you pull', 'merge')
  await press('Save')
  await until(() => sent.length > 0)
  expect(sent[0]![1].changes).toEqual({ 'pull.rebase': 'false', 'pull.ff': 'true' })
})

test('shows a value that it does not offer, and what is wrong with the file of SSH', async () => {
  state = { ...state, own: { 'fetch.prune': 'yes' }, effective: { 'fetch.prune': 'yes' }, sshError: 'The line is missing' }
  await show()
  expect((field('Branches deleted on the server') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Forget them on fetch')
  await openTab('SSH')
  expect(text()).toContain('The line is missing')
  expect(button('Add host')).toBeUndefined()

  state = { ...state, own: { 'fetch.prune': 'sometimes' }, effective: { 'fetch.prune': 'sometimes' } }
  root.unmount()
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  await show()
  expect((field('Branches deleted on the server') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Set up elsewhere')
})

test('reverting signing from SSH key to off/unset does not write orphaned gpg.format or user.signingkey', async () => {
  await show()
  await enter('Sign commits', 'key:work')
  expect(text()).toContain('gpg.format: ssh')
  await enter('Sign commits', 'off')
  expect(text()).not.toContain('gpg.format: ssh')
  expect(text()).not.toContain('user.signingkey')
  expect(text()).toContain('commit.gpgsign: false')
})

test('supports folder profiles, external SSH hosts, env token opt-in, and Gitea PAT mode', async () => {
  state = {
    ...state,
    gt: false,
    sshAgent: true,
    userConfigFile: '/home/ada/.gitconfig',
    envTokens: [{ kind: 'github', envVar: 'GH_TOKEN', present: true, allowed: false, host: 'github.com' }, { kind: 'gitea', envVar: 'GITEA_TOKEN', present: true, allowed: false }],
    profilesFolder: '/home/ada/.bundsh/git-profiles',
    knownHosts: [{ kind: 'github', host: 'github.com', source: 'forge' }],
    externalHosts: [{ host: 'corp', hostName: 'git.corp.example', shadowed: false }],
    profiles: [],
  }
  const asked: [string, unknown][] = []
  hook = (route, body) => {
    asked.push([route, body])
    if (route === 'profile/save') return Promise.resolve(Response.json({ profiles: [{ id: body!.id, label: body!.label, directory: body!.directory, file: '/home/ada/.bundsh/git-profiles/work.gitconfig', active: true, values: body!.values }] }))
    if (route === 'auth/env') return Promise.resolve(Response.json(body!.action === 'import' ? { message: 'Imported.' } : { envTokens: [{ kind: 'github', envVar: 'GH_TOKEN', present: true, allowed: body!.allowed, host: 'github.com' }] }))
    if (route === 'auth/status') return Promise.resolve(Response.json({ kind: 'github', host: 'github.com', cliInstalled: true, cliSignedIn: true, cliUser: 'ada', patSaved: false, envAllowed: false }))
    return undefined
  }
  await show()
  await press('Add profile')
  await enter('Profile label', 'Work')
  await enter('Applies to folder', '~/work')
  await enter('Profile Git email', 'ada@corp.example')
  expect(text()).toContain('[includeIf "gitdir:~/work/"]')
  await press('Save profile')
  await until(() => text().includes('Saved profile "Work"'))
  expect(asked.at(-1)).toEqual(['profile/save', { id: 'work', label: 'Work', directory: '~/work/', values: { 'user.email': 'ada@corp.example' }, create: true }])
  await press('Add profile')
  await enter('Profile label', 'Work')
  await enter('Applies to folder', '~/more')
  await enter('Profile Git email', 'ada@more.example')
  expect(text()).toContain('/home/ada/.bundsh/git-profiles/work-2.gitconfig')
  await press('Cancel')

  await openTab('SSH')
  expect(text()).toContain('ssh-agent running')
  expect(text()).toContain('Other hosts in ~/.ssh/config')

  await openTab('Accounts & tokens')
  expect(text()).toContain('Goes only to github.com.')
  expect(text()).toContain('Set GITEA_CLI_HOST to that host')
  await press('Allow env token')
  await until(() => text().includes('Allowed'))
  await press('Import for github.com')
  await until(() => text().includes('Imported.'))
  expect(asked.at(-1)![1]).toMatchObject({ action: 'import', mode: 'cli', git: false })

  await enter('Kind', 'gitea')
  await enter('Store token in', 'pat')
  expect((field('Token') as HTMLInputElement).disabled).toBe(false)
  await press('Check status')
  await until(() => text().includes('CLI: signed in as @ada'))
})

test('GitHub, GitLab & Gitea tab toggles forge live, saves hosts, and links to tokens tab', async () => {
  programsAnswer = { git: true, node: true, gh: true, glab: false, gt: false, authSummary: [{ kind: 'github', host: 'github.com', hasPat: true, login: 'ada', envAllowed: false }] }
  await show()
  await openTab('GitHub, GitLab & Gitea')
  await until(() => {
    const el = field('Enable GitHub, GitLab & Gitea') as HTMLInputElement | null
    return el !== null && !el.disabled
  })
  expect(text()).toContain('glab is not installed')
  expect(text()).toContain('gt is not installed')
  expect(text()).toContain('Saved PAT (@ada)')

  const toggle = field('Enable GitHub, GitLab & Gitea') as HTMLInputElement
  expect(toggle.checked).toBe(false)
  toggle.click()
  await until(() => mutations.some(m => m.ops[0]?.path[0] === 'forge'))
  expect(mutations[0]).toEqual({ ns: 'bundsh-git', ops: [{ op: 'set', path: ['forge'], value: true }], rev: 1 })
  await until(() => text().includes('GitHub, GitLab & Gitea is enabled.'))

  await enter('GitHub Enterprise hosts', 'bad host!')
  await press('Save hosts')
  await until(() => text().includes('is not a host name'))
  await enter('GitHub Enterprise hosts', 'git.corp.example')
  await press('Undo changes')
  await until(() => valueOf('GitHub Enterprise hosts') === '')

  await enter('GitHub Enterprise hosts', 'git.corp.example')
  await press('Save hosts')
  await until(() => mutations.length === 2)
  expect(mutations[1]?.ops).toEqual([
    { op: 'set', path: ['githubHosts'], value: ['git.corp.example'] },
    { op: 'unset', path: ['gitlabHosts'] },
    { op: 'unset', path: ['giteaHosts'] },
  ])

  await press('Manage tokens, SSH keys & Git profiles')
  await until(() => window.document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'Accounts & tokens')
})

test('Worktrees tab shows git/node status badges and toggles worktrees live', async () => {
  programsAnswer = { git: true, node: false, gh: true, glab: false, gt: false, authSummary: [] }
  await show()
  await openTab('Worktrees')
  await until(() => text().includes('retainOnArchive: true'))
  expect(text()).toContain('Found')
  expect(text()).toContain('Not found')

  await until(() => {
    const el = field('Enable Git worktrees') as HTMLInputElement | null
    return el !== null && !el.disabled
  })
  const toggle = field('Enable Git worktrees') as HTMLInputElement
  expect(toggle.checked).toBe(true)
  toggle.click()
  await until(() => mutations.length === 1)
  expect(mutations[0]).toEqual({ ns: 'bundsh-git', ops: [{ op: 'set', path: ['worktrees'], value: false }], rev: 1 })
  await until(() => text().includes('Worktrees: Off'))
})

test('forgeHostSettings.open() navigates to Settings > Git and selects the GitHub, GitLab & Gitea tab', async () => {
  expect(forgeHostSettings).toBeDefined()
  forgeHostSettings!.open()
  expect(navOpened).toEqual([{ section: 'bundsh-git' }])
  root.render(requireReact('react').createElement(Page, pageInject()))
  await until(() => window.document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'GitHub, GitLab & Gitea')
})

test('a host saved for GitHub, GitLab & Gitea is offered under Accounts & tokens at once', async () => {
  await show()
  await enter('Email', 'ada@example.com')
  await openTab('GitHub, GitLab & Gitea')
  await enter('GitHub Enterprise hosts', 'git.corp.example')
  state = { ...state, knownHosts: [{ kind: 'github', host: 'git.corp.example', source: 'forge' }] }
  await press('Save hosts')
  await until(() => mutations.length === 1)
  await openTab('Accounts & tokens')
  await until(() => text().includes('git.corp.example'))
  // What was typed elsewhere on the page stays.
  await openTab('General')
  expect(valueOf('Email')).toBe('ada@example.com')
})

test('a token that was forgotten is not shown as configured any more', async () => {
  state = { ...state, knownHosts: [{ kind: 'github', host: 'github.com', source: 'pat', login: 'ada' }] }
  programsAnswer = { ...programsAnswer, authSummary: [{ kind: 'github', host: 'github.com', hasPat: true, login: 'ada', envAllowed: false }] }
  hook = route => route === 'auth/pat' ? Promise.resolve(Response.json({ message: 'Removed saved PAT for github.com.', knownHosts: [] })) : undefined
  await show()
  await openTab('GitHub, GitLab & Gitea')
  await until(() => text().includes('Saved PAT (@ada)'))
  await openTab('Accounts & tokens')
  programsAnswer = { ...programsAnswer, authSummary: [] }
  await press('Forget PAT')
  await until(() => text().includes('Removed saved PAT'))
  await openTab('GitHub, GitLab & Gitea')
  await until(() => !text().includes('Configured bundsh auth'))
})

test('every tab that needs the settings of Git says why they could not be read', async () => {
  hook = route => route === 'state' ? Promise.resolve(Response.json({ error: 'The file cannot be read.' }, { status: 500 })) : undefined
  root.render(requireReact('react').createElement(Page, pageInject()))
  for (const tab of ['General', 'SSH', 'Accounts & tokens']) {
    await openTab(tab)
    await until(() => window.document.querySelector('[role="alert"]')?.textContent === 'The file cannot be read.')
  }
})

test('a tab names its panel only while that is there, also before the settings of Git are read', async () => {
  const named = () => [...window.document.querySelectorAll('[role="tab"][aria-controls]')].map(tab => window.document.getElementById(tab.getAttribute('aria-controls')!)?.getAttribute('aria-labelledby') === tab.id)
  const reading = Promise.withResolvers<Response>()
  hook = route => route === 'state' ? reading.promise : undefined
  root.render(requireReact('react').createElement(Page, pageInject()))
  await openTab('General')
  expect(named()).toEqual([])
  reading.resolve(Response.json(state))
  await until(() => field('Name'))
  for (const [tab, panels] of [['General', 3], ['Worktrees', 4]] as const) {
    await openTab(tab)
    await until(() => named().length === panels)
    expect(named()).not.toContain(false)
  }
})

test('the arrow keys go through the tabs, which are one Tab stop', async () => {
  await show()
  await openTab('General')
  const key = (name: string) => { const tab = window.document.activeElement!; tab.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true })) }
  const now = () => [...window.document.querySelectorAll('[role="tab"][tabindex="0"]')].map(tab => `${tab.textContent} ${tab.getAttribute('aria-selected')}`)
  ;(window.document.querySelector('[role="tab"]') as HTMLElement).focus()
  for (const [name, title] of [['ArrowLeft', 'Worktrees'], ['ArrowRight', 'General'], ['ArrowRight', 'SSH'], ['End', 'Worktrees'], ['Home', 'General']] as const) {
    key(name)
    await until(() => now()[0] === `${title} true`)
    expect(now()).toHaveLength(1)
    expect(window.document.activeElement!.textContent).toBe(title)
  }
})

test('a look at another tab keeps the SSH hosts that were typed', async () => {
  await show()
  await openTab('SSH')
  await press('Add host')
  await enter('SSH host', 'git.example.com')
  await openTab('General')
  await openTab('SSH')
  await until(() => valueOf('SSH host') === 'git.example.com')
})
