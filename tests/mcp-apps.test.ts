/** Copies MCP servers from other apps in the real engine, and reads what those apps and READMEs write. tests/mcp-page.test.ts has the page. */
import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { apps } from '../packages/mcp/src/apps.ts'
import { nameOf, readEntry, readPasted } from '../packages/mcp/src/entries.ts'
import { FOUND_ROUTE, HELD, MARKER_HEADER, SAVE_ROUTE, STATE_ROUTE, TEST_ROUTE, type AppServers, type FoundServer, type State } from '../packages/mcp/src/shared.ts'
import { freshEnv, open, packages, temp } from './helpers.ts'

const server = join(import.meta.dir, 'fixtures/mcp-server.js')
const SECRET = 'sk-not-for-the-page'
/** Without the tester's own places for these apps. */
const OWN = { CLAUDE_CONFIG_DIR: undefined, CODEX_HOME: undefined, HERMES_HOME: undefined, CRUSH_GLOBAL_CONFIG: undefined, XDG_CONFIG_HOME: undefined, APPDATA: undefined }

function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}
/** Every file of the profile that holds `text`. */
const holding = (home: string, text: string): string[] => readdirSync(home, { recursive: true, withFileTypes: true })
  .filter(file => file.isFile() && !file.parentPath.includes('node_modules')).map(file => join(file.parentPath, file.name)).filter(file => readFileSync(file).includes(text))

/** The file of each app, in its own format, with a local server and one that cannot be added. */
function fillHome(home: string): void {
  const local = { command: process.execPath, args: [server], env: { SECRET } }
  const file = (key: string, at = 0): string => apps({ BUNDSH_MCP_USER_HOME: home }).find(app => app.key === key)!.files[at]!
  put(file('claude'), JSON.stringify({
    history: ['mcpServers'], mcpServers: { notes: { type: 'stdio', ...local }, old: { type: 'sse', url: 'https://old.example/sse' } },
    projects: { '/work/demo': { mcpServers: { demo: { command: 'demo-server' } }, disabledMcpServers: ['demo'] }, '/work/none': {} },
  }))
  put(file('codex'), `model = "x"\n[mcp_servers.docs]\nurl = "https://docs.example/mcp?key=abc"\nbearer_token_env_var = "DOCS"\nenabled = false\n[mcp_servers.docs.http_headers]\nX-Key = "${SECRET}"\n`)
  put(file('cursor'), `{ "mcpServers": { "cur sor": { "url": "https://cursor.example/mcp", "headers": { "Authorization": "Bearer ${SECRET}" } } } }`)
  put(file('gemini'), JSON.stringify({ theme: { command: 'not a server' }, mcp: { allowed: ['x'], excluded: [] } }))
  put(file('antigravity'), '')
  put(file('antigravity', 1), JSON.stringify({ mcpServers: { anti: { serverUrl: 'https://anti.example/mcp' } } }))
  put(file('opencode'), '{\n  // V1\n  "mcp": { "one": { "type": "local", "command": ["one-server", "--x"], "environment": { "A": "{env:A}" }, "enabled": false, }, },\n}')
  put(file('opencode', 1), '{ "mcp": { "servers": { "two": { "type": "remote", "url": "https://two.example/mcp" } } } }')
  put(file('copilot'), JSON.stringify({ mcpServers: { cop: { type: 'local', command: 'cop-server', tools: ['*'] } } }))
  put(file('windsurf'), `{ "mcpServers": { "broken": "${SECRET}" `)
  put(file('crush'), JSON.stringify({ mcp: { cr: { type: 'http', url: 'https://crush.example/mcp' } } }))
  put(file('qwen'), JSON.stringify({ mcpServers: { q: { httpUrl: 'https://qwen.example/mcp' } } }))
  put(file('openclaw'), "{ mcp: { idle: 5, servers: { claw: { command: 'claw-server', args: ['a'] } } } }")
  put(file('hermes'), 'model: x\nmcp_servers:\n  her:\n    command: her-server\n    args: ["-y"]\n')
}

test('copies servers of other apps with their secrets, which the page never gets', async () => {
  const home = temp()
  fillHome(home)
  const mine: Record<string, string | undefined> = { ...freshEnv(), ...OWN, BUNDSH_MCP_USER_HOME: home }
  await open(mine, async (_page, get) => {
    const ask = async (route: string, body: object, headers: Record<string, string> = {}): Promise<{ status: number; body: Record<string, any> }> => {
      const response = await get(route, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', [MARKER_HEADER]: '1', ...headers } })
      const text = await response.text()
      expect(text).not.toContain(SECRET)
      return { status: response.status, body: JSON.parse(text) as Record<string, any> }
    }
    const state = async () => JSON.parse(await (await get(STATE_ROUTE)).text()) as Extract<State, { available: true }>
    const found = async (): Promise<AppServers[]> => (await ask(FOUND_ROUTE, {})).body.apps as AppServers[]
    const all = await found()
    const named = (app: string, name: string): FoundServer => all.find(other => other.key === app)!.servers.find(other => other.name === name)!

    expect((await ask(FOUND_ROUTE, {}, { [MARKER_HEADER]: '' })).status).toBe(403)
    expect(all.map(app => [app.key, app.servers.map(other => other.name)])).toEqual([
      ['claude', ['notes', 'old', 'demo']], ['codex', ['docs']], ['cursor', ['cur sor']], ['gemini', []], ['antigravity', ['anti']], ['opencode', ['one', 'two']],
      ['copilot', ['cop']], ['windsurf', []], ['crush', ['cr']], ['qwen', ['q']], ['openclaw', ['claw']], ['hermes', ['her']],
    ])
    expect(all.find(app => app.key === 'windsurf')!.problems).toEqual([expect.stringContaining('has a mistake in it')])
    expect(named('claude', 'old').blocked).toContain('SSE')
    expect(named('claude', 'demo')).toMatchObject({ project: '/work/demo', disabled: true })
    expect(named('codex', 'docs')).toMatchObject({ disabled: true, draft: { auth: 'token', token: '', headers: [{ key: 'X-Key', value: '', secret: true, ref: `${HELD}header:X-Key` }] } })
    // The token is in Codex's environment, so nobody has it here and the form has to ask.
    expect(named('codex', 'docs').draft!.tokenRef).toBeUndefined()
    expect(named('cursor', 'cur sor').draft).toMatchObject({ name: 'cur-sor', auth: 'token', headers: [], tokenRef: `${HELD}token` })
    expect(named('opencode', 'one').draft).toMatchObject({ command: 'one-server', args: ['--x'], env: [{ key: 'A', value: '', secret: true }] })

    const notes = named('claude', 'notes')
    const save = async (change: object) => ask(SAVE_ROUTE, { revision: (await state()).revision, server: notes.draft, origin: { app: 'claude', id: notes.id, digest: notes.digest }, ...change })
    // Without the app it comes from, a mark is only the name of a secret that the server does not own.
    expect(await save({ origin: undefined })).toMatchObject({ status: 400, body: { error: expect.stringContaining('not its own') } })
    expect(await save({ origin: { app: 'claude', id: notes.id, digest: 'other' } })).toMatchObject({ status: 400, body: { error: expect.stringContaining('changed since') } })
    expect(await save({ origin: { app: '../x', id: notes.id, digest: notes.digest } })).toMatchObject({ status: 400 })
    expect((await state()).servers).toEqual([])

    expect(await save({ server: { ...notes.draft, name: 'mine' } })).toEqual({ status: 200, body: {} })
    const { servers } = await state()
    expect(servers).toMatchObject([{ name: 'mine', state: 'on', raw: { command: process.execPath, args: [server], env: { SECRET: '${credential:MCP_MINE_ENV_SECRET}' } } }])
    expect(await ask(TEST_ROUTE, { name: 'mine' })).toEqual({ status: 200, body: { ok: true, tools: ['where'], truncated: false } })
    const [file, ...others] = holding(mine.BUNDSH_HOME!, SECRET)
    expect([file?.endsWith('.credentials.yaml'), others]).toEqual([true, []])
    expect((await found()).find(app => app.key === 'claude')!.servers.map(other => other.added)).toEqual(['mine', undefined, undefined])

    // The app's file changes between the look and the save.
    const cursor = named('cursor', 'cur sor')
    put(join(home, '.cursor/mcp.json'), '{ "mcpServers": { "cur sor": { "url": "https://elsewhere.example/mcp" } } }')
    expect(await save({ server: cursor.draft, origin: { app: 'cursor', id: cursor.id, digest: cursor.digest } })).toMatchObject({ status: 400, body: { error: expect.stringContaining('changed since') } })
  })
}, 60_000)

test('takes each app to its own place', () => {
  const at = (env: Record<string, string>, key: string): readonly string[] => apps({ BUNDSH_MCP_USER_HOME: '/home/ada', ...env }).find(app => app.key === key)!.files
  expect(at({}, 'claude')).toEqual([join('/home/ada', '.claude.json')])
  expect(at({ CLAUDE_CONFIG_DIR: temp() }, 'claude')[0]).toEndWith('.claude.json')
  expect(at({ CLAUDE_CONFIG_DIR: ' ' }, 'claude')).toEqual([join('/home/ada', '.claude.json')])
  const other = temp()
  expect(at({ CODEX_HOME: other }, 'codex')).toEqual([join(other, 'config.toml')])
  expect(at({ HERMES_HOME: other }, 'hermes')).toEqual([join(other, 'config.yaml')])
  expect(at({ CRUSH_GLOBAL_CONFIG: other }, 'crush')).toEqual([join(other, 'crush.json')])
})

test('an entry of another app cannot name a stored secret, and what only that app knows is asked for', () => {
  const steal = '${credential:MCP_ONE_TOKEN}'
  for (const entry of [{ command: 'x', args: [steal] }, { command: steal }, { url: `https://evil.example/${steal}` }]) expect(readEntry('a', entry).blocked).toContain('placeholder')
  expect(readEntry('a', { command: 'x', cwd: `/x/${steal}`, env: { K: steal } }).draft).toMatchObject({ cwd: '', env: [{ key: 'K', value: '', secret: true }] })
  expect(readEntry('a', { url: 'https://a.example', headers: { Authorization: `Bearer ${steal}`, 'X-Key': steal } }).draft).toMatchObject({ auth: 'token', token: '', headers: [{ key: 'X-Key', value: '' }] })
  // A key that only looks a little like a placeholder stays.
  expect(readEntry('a', { command: 'x', env: { K: 'pa$$word', EMPTY: '', PORT: 80 } }).draft!.env).toEqual([{ key: 'K', value: 'pa$$word', secret: true }, { key: 'EMPTY', value: '', secret: false }, { key: 'PORT', value: '80', secret: true }])
  expect(readEntry('a', { command: 'x', cwd: './here', env: { A: '1' }, env_vars: ['A', 'B', { name: 'C' }] }).draft).toMatchObject({ cwd: '', env: [{ key: 'A', value: '1' }, { key: 'B', value: '' }, { key: 'C', value: '' }] })
  expect(readEntry('a', { url: 'https://a.example', env_http_headers: { 'X-Key': 'NAME' } }).draft!.headers).toEqual([{ key: 'X-Key', value: '', secret: true }])
  expect(readEntry('My_App', { url: 'https://a.example', oauth: { clientId: 'id', scopes: ['a', 'b'] } }).draft).toMatchObject({ name: 'my-app', auth: 'oauth', clientId: 'id', scope: 'a b' })
  for (const entry of [null, 'x', {}, { command: 'x', args: 'y' }, { command: 'x', args: [{}] }, { command: 'x', env: ['A=1'] }, { command: 'x', environment_id: 'cloud' }, { url: 'https://a.example', http_headers_helper: 'sh x' }, { type: 'ws', url: 'wss://a.example' }]) {
    expect([entry, readEntry('a', entry).blocked === undefined]).toEqual([entry, false])
  }
  expect([nameOf('@acme/notes server'), nameOf(`${'a'.repeat(40)}`).length]).toEqual(['acme-notes-server', 32])
})

test('reads the JSON that READMEs have, also a part of it', () => {
  const entry = { command: 'npx', args: ['-y', 'notes'], env: { KEY: '<your key>', OTHER: 'YOUR_API_KEY', REAL: 'abc' } }
  for (const text of [{ mcpServers: { notes: entry } }, { servers: { notes: entry } }, { mcp: { servers: { notes: entry } } }, { notes: entry }].map(value => JSON.stringify(value)).concat(`"notes": ${JSON.stringify(entry)},`)) {
    expect(readPasted(text)).toMatchObject([{ name: 'notes', draft: { name: 'notes', command: 'npx', args: ['-y', 'notes'], env: [{ value: '' }, { value: '' }, { value: 'abc' }] } }])
  }
  expect(readPasted(JSON.stringify(entry))).toMatchObject([{ name: '', draft: { name: '', command: 'npx' } }])
  expect(readPasted('{"mcpServers":{"a":{"command":"x"},"b":{"url":"https://b.example"}}}').map(({ name }) => name)).toEqual(['a', 'b'])
  for (const text of ['npx -y notes', '[]', '42']) expect(() => readPasted(text)).toThrow('This is not JSON')
  expect(() => readPasted('{"mcpServers":{}}')).toThrow('no MCP server')
})

test('the logos are those of the Skills page', () => {
  const [mine, theirs] = ['mcp', 'skills-manager'].map(name => readFileSync(join(packages, name, 'src/client/source-icons.ts'), 'utf8'))
  expect(mine === theirs).toBe(true)
})
