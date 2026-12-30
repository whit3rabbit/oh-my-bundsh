/** Adds, switches and removes MCP servers in the real engine, through the routes that the page uses. tests/mcp-page.test.ts has the page. */
import { expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { buildClient } from '../scripts/build-mcp.ts'
import { copiedSources, engineSources } from '../scripts/copy-mcp.ts'
import { draftFromEntry, emptyDraft } from '../packages/mcp/src/engine/server-form.ts'
import { MARKER_HEADER, PROGRAM_ROUTE, REMOVE_ROUTE, SAVE_ROUTE, STATE_ROUTE, SWITCH_ROUTE, TEST_ROUTE, type Server, type ServerDraft, type State } from '../packages/mcp/src/shared.ts'
import { freshEnv, launch, open, packages, runAgents, temp } from './helpers.ts'

type Get = Parameters<Parameters<typeof open>[1]>[1]
type Ready = Extract<State, { available: true }>

const server = join(import.meta.dir, 'fixtures/mcp-server.js')
const SECRET = 'sk-not-for-the-page'
const env = (): Record<string, string | undefined> & { BUNDSH_HOME: string } => freshEnv() as Record<string, string | undefined> & { BUNDSH_HOME: string }
const patchOf = (home: string): string => join(home, 'profiles/bundsh/cordis.patch.yml')
const local = (name: string, change: Partial<ServerDraft> = {}): ServerDraft => ({ ...emptyDraft(), name, transport: 'stdio', command: process.execPath, args: [server], ...change })
/** Every file of the profile that holds `text`. */
const holding = (home: string, text: string): string[] => (readdirSync(home, { recursive: true, withFileTypes: true }))
  .filter(file => file.isFile() && !file.parentPath.includes('node_modules')).map(file => join(file.parentPath, file.name)).filter(file => readFileSync(file).includes(text))

function client(get: Get): { state(): Promise<Ready>; post(route: string, body: object, headers?: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> }>; change(route: string, body: object): Promise<Ready>; until(name: string, wanted: string): Promise<Server> } {
  const state = async (): Promise<Ready> => {
    const text = await (await get(STATE_ROUTE)).text()
    expect(text).not.toContain(SECRET)
    return JSON.parse(text) as Ready
  }
  const post = async (route: string, body: object, headers: Record<string, string> = {}): Promise<{ status: number; body: Record<string, unknown> }> => {
    const response = await get(route, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', [MARKER_HEADER]: '1', ...headers } })
    const text = await response.text()
    expect(text).not.toContain(SECRET)
    return { status: response.status, body: JSON.parse(text) as Record<string, unknown> }
  }
  return {
    state, post,
    async change(route, body) {
      expect(await post(route, { revision: (await state()).revision, ...body })).toEqual({ status: 200, body: {} })
      return state()
    },
    async until(name, wanted) {
      const deadline = Date.now() + 20_000
      for (;;) {
        const { servers } = await state()
        const found = servers.find(other => other.name === name)
        if (found?.connection?.state === wanted) return found
        if (Date.now() > deadline) throw new Error(`${name} never became ${wanted}: ${JSON.stringify(found)}`)
        await Bun.sleep(100)
      }
    },
  }
}

test('a server is added, used, switched off and removed with its secrets', async () => {
  const mine = env()
  const tool = 'mcp__notes__where'
  const tools = async (run: string): Promise<{ tools: string[]; result: string | undefined }> => {
    const { [run]: agent } = await runAgents({ ...run === 'on' && { wait: { cwd: temp(), commands: [{ until: 'servers' }] } }, [run]: { cwd: temp(), steps: [{ call: [tool, {}] }, { say: 'Done' }] } }, { BUNDSH_HOME: mine.BUNDSH_HOME })
    return { tools: agent!.tools, result: agent!.results[0] }
  }
  await open(mine, async (_page, get) => {
    const { state, change, post, until } = client(get)
    expect(await state()).toMatchObject({ available: true, servers: [] })
    const { servers } = await change(SAVE_ROUTE, { server: local('notes', { env: [{ key: 'SECRET', value: SECRET, secret: true }, { key: 'PORT', value: '1234', secret: false }] }) })
    expect(servers).toMatchObject([{ id: 'mcp-server-notes', name: 'notes', state: 'on', inherited: false, raw: { cwd: homedir(), env: { SECRET: '${credential:MCP_NOTES_ENV_SECRET}', PORT: '1234' } } }])
    expect((await until('notes', 'connected')).connection).toMatchObject({ toolCount: 1 })
    expect(await post(TEST_ROUTE, { name: 'notes' })).toEqual({ status: 200, body: { ok: true, tools: ['where'], truncated: false } })
  })
  const patch = readFileSync(patchOf(mine.BUNDSH_HOME), 'utf8')
  expect(patch).toContain('mcp-server-notes')
  expect(patch).not.toContain(SECRET)
  expect(holding(mine.BUNDSH_HOME, SECRET)).toHaveLength(1)

  const used = await tools('on')
  expect(used.tools).toContain(tool)
  expect(JSON.parse(used.result ?? '')).toMatchObject({ cwd: homedir(), secret: SECRET, port: '1234' })

  await open(mine, async (_page, get) => {
    const { servers } = await client(get).change(SWITCH_ROUTE, { id: 'mcp-server-notes', enabled: false })
    expect(servers).toMatchObject([{ name: 'notes', state: 'off' }])
    expect(servers[0]!.connection).toBeUndefined()
  })
  expect((await tools('off')).tools).not.toContain(tool)

  await open(mine, async (_page, get) => {
    expect((await client(get).change(REMOVE_ROUTE, { id: 'mcp-server-notes' })).servers).toEqual([])
  })
  expect(readFileSync(patchOf(mine.BUNDSH_HOME), 'utf8')).not.toContain('notes')
  expect(holding(mine.BUNDSH_HOME, SECRET)).toEqual([])
}, 180_000)

test('a change may use, keep and delete only the secrets of its own server', async () => {
  const mine = env()
  await open(mine, async (_page, get) => {
    const { change, post, state } = client(get)
    const token = (name: string, value: string): ServerDraft => ({ ...emptyDraft(), name, url: 'http://127.0.0.1:9/mcp', auth: 'token', token: value })
    await change(SAVE_ROUTE, { server: token('one', SECRET) })
    const { revision, servers } = await change(SWITCH_ROUTE, { id: 'mcp-server-one', enabled: false })
    expect(servers).toMatchObject([{ state: 'off', raw: { headers: { Authorization: 'Bearer ${credential:MCP_ONE_TOKEN}' } } }])
    const stolen = await post(SAVE_ROUTE, { revision, server: { ...token('two', ''), tokenRef: 'MCP_ONE_TOKEN' } })
    expect(stolen).toEqual({ status: 400, body: { error: 'The server names a stored secret that is not its own.' } })

    // Off, so that nothing is started. The page sends such arguments only when they were there before.
    const args = ['-c', 'cd /srv\nexec server', '--sep', '', ' x ']
    await change(SAVE_ROUTE, { server: local('odd', { args }) })
    const { servers: rows } = await change(SWITCH_ROUTE, { id: 'mcp-server-odd', enabled: false })
    expect(rows.find(row => row.name === 'odd')!.raw!.args).toEqual(args)
    await change(REMOVE_ROUTE, { id: 'mcp-server-odd' })

    // Edited without the token, which the page never has.
    const edited = await change(SAVE_ROUTE, { id: 'mcp-server-one', server: { ...draftFromEntry('one', servers[0]!.raw!), url: 'http://127.0.0.1:9/other' } })
    expect(edited.servers[0]!.raw).toMatchObject({ url: 'http://127.0.0.1:9/other', headers: { Authorization: 'Bearer ${credential:MCP_ONE_TOKEN}' } })
    expect(holding(mine.BUNDSH_HOME, SECRET)).toHaveLength(1)
    expect((await state()).servers).toHaveLength(1)
  })
  // By hand, as before this page: one shares the secret, and one has settings that the form cannot show.
  const patch = patchOf(mine.BUNDSH_HOME)
  const rows = [
    { id: 'by-hand', config: { serverName: 'by-hand', transport: 'streamable-http', url: 'http://127.0.0.1:9/mcp', headers: { 'X-Key': '${credential:MCP_ONE_TOKEN}' } } },
    { id: 'computed', config: { serverName: 'computed', transport: 'streamable-http', url: { __jsExpr: '"http://127.0.0.1:9/mcp"' } } },
  ].map(row => ({ ...row, name: '@deepseek-ai/dsh-mcp-manager/server', disabled: true }))
  writeFileSync(patch, `${readFileSync(patch, 'utf8').trimEnd()}\n- insert: ${JSON.stringify(rows)}\n`)
  await open(mine, async (_page, get) => {
    const { change, state } = client(get)
    const { servers } = await state()
    expect(servers.map(row => [row.name, row.state, row.inherited])).toEqual([['one', 'off', false], ['by-hand', 'off', false], ['computed', 'off', false]])
    expect(servers.map(row => row.raw === undefined)).toEqual([false, false, true])
    await change(REMOVE_ROUTE, { id: 'mcp-server-one' })
    expect(holding(mine.BUNDSH_HOME, SECRET)).toHaveLength(1)
  })
}, 120_000)

test('servers from elsewhere are shown, and cannot be removed', async () => {
  const mine = env()
  const file = join(temp(), 'patch.yml')
  const config = { transport: 'streamable-http', url: 'http://127.0.0.1:9/mcp' }
  writeFileSync(file, JSON.stringify([
    { id: 'mcp-manager', config: { servers: { setting: config } } },
    { insert: [{ id: 'layer', name: '@deepseek-ai/dsh-mcp-manager/server', config: { serverName: 'layer', ...config } }] },
  ]))
  await open(mine, async (_page, get) => {
    const { state, post } = client(get)
    const { revision, servers, others } = await state()
    expect(servers).toMatchObject([{ name: 'layer', inherited: true }])
    expect(others.map(other => other.name)).toEqual(['setting'])
    expect(await post(REMOVE_ROUTE, { revision, id: 'layer' })).toMatchObject({ status: 400, body: { error: expect.stringContaining('only be switched off') } })
  }, ['--patch', file])
}, 60_000)

test('refuses other sites, stale pages and settings that are not a server', async () => {
  await open(env(), async (_page, get) => {
    const { state, post, change } = client(get)
    const { revision } = await state()
    const body = { revision, server: local('notes') }
    expect((await post(SAVE_ROUTE, body, { [MARKER_HEADER]: '' })).status).toBe(403)
    // The engine itself refuses this one, before the plugin sees it.
    expect((await get(SAVE_ROUTE, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', [MARKER_HEADER]: '1', origin: 'https://example.com' } })).status).toBe(403)
    expect((await post(SAVE_ROUTE, body, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await post(SAVE_ROUTE, { revision, server: { ...body.server, transport: 'sse' } })).status).toBe(400)
    expect((await post(SAVE_ROUTE, { revision })).status).toBe(400)
    expect((await post(SAVE_ROUTE, { revision, server: local('a b') })).body.error).toContain('The name needs')
    expect((await state()).servers).toEqual([])
    const { url } = await get(STATE_ROUTE)
    expect((await fetch(url)).status).toBe(401)

    await change(SAVE_ROUTE, body)
    expect((await post(SAVE_ROUTE, { revision, server: local('other') })).status).toBe(409)
    expect((await post(REMOVE_ROUTE, { revision, id: 'mcp-server-notes' })).status).toBe(409)
    expect((await state()).servers.map(row => row.name)).toEqual(['notes'])
  })
}, 60_000)

test.skipIf(process.platform === 'win32')('runs nothing that the start directory has planted', async () => {
  const repository = temp()
  const [marker, planted] = [join(temp(), 'ran'), join(repository, 'node_modules/.bin')]
  mkdirSync(planted, { recursive: true })
  mkdirSync(join(repository, '.git'))
  for (const name of ['planted-server', 'npx']) {
    writeFileSync(join(planted, name), `#!/bin/sh\ntouch '${marker}'\n`)
    chmodSync(join(planted, name), 0o755)
  }
  const mine = { ...env(), PATH: `${planted}:${process.env.PATH}` }
  const app = launch({ env: mine, cwd: repository })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
    const cookie = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const { post, state } = client((path, init) => fetch(new URL(path, url), { ...init, headers: { ...init?.headers as Record<string, string>, cookie } }))
    const { revision } = await state()
    for (const command of ['planted-server', './node_modules/.bin/npx', 'node_modules/.bin/npx']) {
      expect([command, (await post(SAVE_ROUTE, { revision, server: local('bad', { command }) })).status]).toEqual([command, 400])
    }
    expect((await post(PROGRAM_ROUTE, { command: 'npx', cwd: '' })).body.error).toContain('belongs to the folder that bundsh was started in')
    expect((await post(PROGRAM_ROUTE, { command: process.execPath, cwd: 'relative' })).status).toBe(400)
    expect((await post(PROGRAM_ROUTE, { command: process.execPath, cwd: '' })).body).toEqual({ path: process.execPath, folder: homedir() })
    expect((await state()).servers).toEqual([])
  } finally { await app.stop() }
  expect(existsSync(marker)).toBe(false)
}, 60_000)

test('the copies of the engine are up to date', () => {
  expect(copiedSources()).toEqual(engineSources())
})

test('lib is up to date', async () => {
  const [out, lib] = [temp(), join(packages, 'mcp/lib')]
  await buildClient(out)
  expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
  // Not toEqual: its message would hold both files.
  for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
}, 60_000)
