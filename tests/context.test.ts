import { describe, expect, test } from 'bun:test'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { breakDown, formatPercent, formatTokens, ROWS, scaleRows, type PricedMessage, type Rows } from '../packages/context/src/breakdown.ts'
import { AUTO_COMPACT_ROUTE, USAGE_ROUTE, type AutoCompactStatus, type Usage } from '../packages/context/src/shared.ts'
import { fallback } from '../packages/context/src/client/locales.ts'
import { explainAutoCompact, viewOf } from '../packages/context/src/view.ts'
import { buildClient } from '../scripts/build-context.ts'
import { bundsh, freshEnv, launch, open, packages, scripted, temp } from './helpers.ts'

const lib = join(packages, 'context/lib')
const clientBundle = readFileSync(join(lib, 'client.js'), 'utf8')

const say = (tokens: number, text: string, source?: object, role = 'user'): PricedMessage => ({ tokens, message: { role, content: [{ type: 'text', text }], source } })
const none: Rows = { messages: 0, mcpTools: 0, systemTools: 0, systemPrompt: 0, mcpInstructions: 0, skills: 0, memory: 0 }

describe('sorting', () => {
  test('an empty session has nothing in it', () => {
    expect(breakDown([], [], true)).toEqual({ rows: none, deferred: { mcpTools: 0, systemTools: 0 }, mcpTools: [], memoryFiles: [], skills: [] })
  })

  test('puts every message into the row of its source', () => {
    const { rows, skills } = breakDown([
      {
        tokens: 100,
        message: {
          role: 'system',
          content: [{ type: 'text', text: 'a'.repeat(60) }, { type: 'text', text: 'b'.repeat(30) }, { type: 'text', text: 'c'.repeat(10) }],
          source: { sections: [{ name: 'persona', state: 'active', contentIndex: 0 }, { name: 'mcp:docs:tools', state: 'active', contentIndex: 1 }, { name: 'mcp-resource-servers', state: 'active', contentIndex: 2 }] },
        },
      },
      say(5, 'old', { kind: 'skill-catalog', entries: [{ name: 'gone', description: '' }] }),
      say(7, 'new', { kind: 'skill-catalog', entries: [{ name: 'a', description: 'x' }, { name: 'long', description: 'y'.repeat(96) }] }),
      say(11, 'run', { kind: 'skill-invocation', name: 'a' }),
      say(13, 'hi', { kind: 'user' }),
      say(17, 'hello', undefined, 'assistant'),
      { tokens: 1, message: null },
    ], [], false)
    expect(rows).toEqual({ ...none, systemPrompt: 60, mcpInstructions: 40, skills: 23, messages: 31 })
    expect(skills).toEqual([{ name: 'long', tokens: 25 }, { name: 'a', tokens: 1 }])
  })

  test('finds each memory file in a message with several, and drops a removed one', () => {
    const file = (path: string, size: number): string => `Instructions from: ${path}\n${'x'.repeat(size)}\n`
    const changes = (...paths: string[]) => paths.map(path => ({ action: 'set', path }))
    const { rows, memoryFiles } = breakDown([
      say(1000, file('~/.dsh/AGENTS.md', 100) + file('CLAUDE.md', 900), { kind: 'agent-instructions', changes: changes('~/.dsh/AGENTS.md', 'CLAUDE.md') }),
      say(50, 'without a heading', { kind: 'agent-instructions', changes: changes('odd.md') }),
      say(10, 'Instructions removed', { kind: 'agent-instructions', changes: [{ action: 'remove', path: '~/.dsh/AGENTS.md' }] }),
    ], [], false)
    expect(rows).toEqual({ ...none, memory: 1060 })
    // The list of notes counts as memory too, but is no file.
    expect(breakDown([say(40, 'notes', { kind: 'bundsh-memory', entries: [] })], [], false)).toMatchObject({ rows: { ...none, memory: 40 }, memoryFiles: [] })
    expect(memoryFiles.map(({ name }) => name)).toEqual(['CLAUDE.md', 'odd.md'])
    expect(memoryFiles[0]!.tokens).toBeGreaterThan(800)
    expect(memoryFiles[1]).toEqual({ name: 'odd.md' })
  })

  test('leaves deferred tools out until the model loads them, and only for a model that can', () => {
    const tools = [{ name: 'read' }, { name: 'rare', deferLoading: true as const }, { name: 'mcp__a__one', deferLoading: true as const }, { name: 'mcp__a__two', deferLoading: true as const }]
    const change = (type: string, toolName: string): PricedMessage => ({ tokens: 0, message: { role: 'developer', content: [{ type, toolName }] } })
    const later = breakDown([change('tool-addition', 'mcp__a__two')], tools, true)
    expect(later.mcpTools).toEqual([{ name: 'mcp__a__one', tokens: 11, deferred: true }, { name: 'mcp__a__two', tokens: 11 }])
    expect(later.rows).toEqual({ ...none, systemTools: 4, mcpTools: 11 })
    expect(later.deferred).toEqual({ mcpTools: 11, systemTools: 9 })
    expect(breakDown([change('tool-addition', 'mcp__a__two'), change('tool-removal', 'mcp__a__two')], tools, true).deferred.mcpTools).toBe(22)
    expect(breakDown([], tools, false).deferred).toEqual({ mcpTools: 0, systemTools: 0 })
  })

  test('stays fast with long messages and many files', () => {
    const line = 'nstructions from: '.repeat(12_000)
    const changes = Array.from({ length: 50 }, (_, index) => ({ action: 'set', path: `dir/${index}/AGENTS.md` }))
    const started = performance.now()
    breakDown(Array.from({ length: 20 }, () => say(50_000, line, { kind: 'agent-instructions', changes })), [], false)
    expect(performance.now() - started).toBeLessThan(1_000)
  })
})

describe('the numbers in the popup', () => {
  test('the rows add up to the total, whatever is rounded', () => {
    for (const total of [0, 1, 7, 999, 167_401]) {
      const scaled = scaleRows({ messages: 1, mcpTools: 1, systemTools: 1, systemPrompt: 3, mcpInstructions: 0, skills: 5, memory: 7 }, total)
      expect(ROWS.reduce((sum, { id }) => sum + scaled[id], 0)).toBe(total)
      expect(scaled.mcpInstructions).toBe(0)
    }
    expect(scaleRows(none, 40)).toEqual({ ...none, messages: 40 })
  })

  test('are short', () => {
    expect([0, 980, 1_000, 167_400, 400_000, 999_960, 1_000_000].map(formatTokens)).toEqual(['0', '980', '1K', '167.4K', '400K', '1M', '1M'])
    expect([formatPercent(0, 10), formatPercent(1, 10_000), formatPercent(1, 3), formatPercent(5, 5)]).toEqual(['0%', '<0.1%', '33.3%', '100%'])
  })

  const autoCompact: AutoCompactStatus = { mode: 'window', window: 200_000, limit: 200_000, trigger: 167_000, choices: [100_000, 200_000] }
  const usage: Usage = { rows: { ...none, messages: 30, mcpTools: 10 }, deferred: { mcpTools: 0, systemTools: 0 }, mcpTools: [], memoryFiles: [], skills: [], autoCompact }

  test('measure against the chosen window, and keep the buffer free', () => {
    const view = viewOf({ projectedTokens: 80_000, pressureTokens: 1, contextWindow: 1_000_000 }, undefined, usage)
    expect(view).toMatchObject({ used: 80_000, limit: 200_000, percent: 40, buffer: 33_000, free: 87_000, scale: 2_000 })
    expect(view!.rows).toEqual([{ id: 'messages', label: 'Messages', tokens: 60_000 }, { id: 'mcpTools', label: 'MCP tools', tokens: 20_000 }])
    // Past the trigger there is less of it left, and past the limit none.
    expect(viewOf({ pressureTokens: 190_000, contextWindow: 1_000_000 }, undefined, usage)).toMatchObject({ percent: 95, buffer: 10_000, free: 0 })
    expect(viewOf({ pressureTokens: 250_000, contextWindow: 1_000_000 }, undefined, usage)).toMatchObject({ percent: 100, buffer: 0, free: 0 })
  })

  test('are there without the compact plugin, without an open session, and not before a reply', () => {
    const { autoCompact: _, ...plain } = usage
    expect(viewOf({ pressureTokens: 50, contextWindow: 200 }, undefined, plain)).toMatchObject({ limit: 200, percent: 25, buffer: 0, free: 150 })
    const closed = viewOf({ pressureTokens: 100, contextWindow: 200 }, { systemTokens: 1, toolsTokens: 1, messageTokens: 2 }, undefined)
    expect(closed!.rows.map(({ label, tokens }) => [label, tokens])).toEqual([['Messages', 50], ['Tools', 25], ['System prompt', 25]])
    expect(viewOf(undefined, undefined, usage)).toBeNull()
    expect(viewOf({ contextWindow: 200 }, undefined, usage)).toBeNull()
    expect(viewOf({ pressureTokens: 5 }, undefined, usage)).toBeNull()
  })

  test('one sentence says what auto-compact does', () => {
    const explain = (status: Partial<AutoCompactStatus>): string => explainAutoCompact({ ...autoCompact, ...status }, formatTokens, fallback)
    expect(explain({})).toBe('Compacts at about 167K. Applies to all sessions.')
    expect(explain({ lockedBy: 'CLAUDE_CODE_AUTO_COMPACT_WINDOW' })).toBe('Compacts at about 167K. Set by CLAUDE_CODE_AUTO_COMPACT_WINDOW.')
    expect(explain({ mode: 'off', trigger: 400_000, lockedBy: 'DISABLE_AUTO_COMPACT' })).toBe('The engine still compacts at 400K. Set by DISABLE_AUTO_COMPACT.')
    expect(explain({ mode: 'off', trigger: null })).toBe('Never compacts by itself.')
    expect(explain({ mode: 'overflow', trigger: null })).toBe('Compacts when the model refuses a message as too long.')
  })
})

describe('the browser half', () => {
  /** Runs it with only some of the engine's slots and services, and says which of our controls appear. */
  function controls(slots: string[], services: string[]): string[] {
    let load: { factory(require: (name: string) => unknown): { apply(ctx: object): void } } | undefined
    const shown: string[] = []
    new Function('window', 'document', clientBundle)({ __ModuleLoader__: { load: (module: typeof load) => { load = module } } }, undefined)
    const ctx = {
      sessions: { binding: () => undefined },
      inject: (names: string[], run: (scope: object) => void) => { if (names.every(name => services.includes(name))) run(ctx) },
      slots: {
        inject: (name: string, run: () => unknown) => { if (slots.includes(name)) Array.from((run() ?? []) as Iterable<unknown>) },
        register: ({ id }: { id?: string }) => { if (id) shown.push(id) },
      },
    }
    load!.factory(() => ({})).apply(ctx)
    return shown.sort()
  }
  const input = 'conversation.input.right'
  const meter = 'conversation.composer.meter'

  test('shows both gauges, and either one without what only the other needs', () => {
    expect(controls([input, meter], ['sessions'])).toEqual(['bundsh-context', 'bundsh-speed'])
    expect(controls([input], ['sessions'])).toEqual(['bundsh-speed'])
    expect(controls([input, meter], [])).toEqual(['bundsh-context'])
  })

  test('keeps the class names of its two style sheets apart', () => {
    expect(clientBundle).toContain('.bundsh-context-Speed_speed')
    expect(clientBundle).toContain('.bundsh-context-ContextControl_trigger')
  })
})

describe('in the real engine', () => {
  /** A session that stays open, and the page's way to ask about it. */
  async function withSession(env: Record<string, string | undefined>, use: (ask: (path: string, init?: RequestInit) => Promise<Response>, url: string) => Promise<void>): Promise<void> {
    const cwd = temp()
    mkdirSync(join(cwd, '.git'))
    writeFileSync(join(cwd, 'AGENTS.md'), `SECRET-RULE ${'be kind '.repeat(200)}`)
    const skill = join(cwd, '.agents/skills/polish')
    mkdirSync(skill, { recursive: true })
    writeFileSync(join(skill, 'SKILL.md'), '---\nname: polish\ndescription: SECRET-DESCRIPTION of a skill\n---\nPolish it.\n')
    const mcp = { id: 'mcp-manager', config: { servers: { fixture: { transport: 'stdio', command: process.execPath, args: [join(import.meta.dir, 'fixtures/mcp-server.js')] } } } }
    const { args } = scripted(env, { usage: { cwd, stays: true, commands: [{ until: 'servers' }, { send: 'SECRET-MESSAGE' }] } }, [mcp])
    const app = launch({ env, args })
    try {
      await app.until('scripted agents finished')
      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(url, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      await use((path, init = {}) => fetch(new URL(path, url), { ...init, headers: { cookie, ...init.headers as Record<string, string> } }), url)
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  }
  const usageRoute = `${USAGE_ROUTE}?session=scripted-usage`
  const choose = (window: unknown, type = 'application/json'): RequestInit => ({ method: 'POST', headers: { 'content-type': type }, body: JSON.stringify({ session: 'scripted-usage', window }) })

  test.concurrent('counts a session by source, says nothing of its text, and saves the choice', async () => {
    const env = freshEnv({ HOME: temp() })
    await withSession(env, async (ask, url) => {
      const response = await ask(usageRoute)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      const text = await response.text()
      expect(text).not.toContain('SECRET')
      const usage = JSON.parse(text) as Usage
      for (const row of ['messages', 'mcpTools', 'systemTools', 'systemPrompt', 'skills', 'memory'] as const) expect([row, usage.rows[row] > 0]).toEqual([row, true])
      expect(usage.mcpTools).toContainEqual({ name: 'mcp__fixture__where', tokens: expect.any(Number) })
      expect(usage.memoryFiles).toEqual([{ name: 'AGENTS.md', tokens: usage.rows.memory }])
      expect(usage.skills.map(({ name }) => name)).toContain('polish')
      // The scripted model has a window of 1M.
      expect(usage.autoCompact).toMatchObject({ mode: 'window', window: null, limit: 1_000_000, choices: [100_000, 200_000, 300_000, 400_000] })

      for (const session of ['', 'nobody', '../x']) expect((await ask(`${USAGE_ROUTE}?session=${encodeURIComponent(session)}`)).status).toBe(404)
      for (const [path, init] of [[usageRoute, {}], [AUTO_COMPACT_ROUTE, choose(100_000)]] as const) {
        const stranger = await fetch(new URL(path, url), init)
        expect([401, 403]).toContain(stranger.status)
      }

      const saved = join(env.BUNDSH_HOME as string, 'compact.json')
      expect((await ask(AUTO_COMPACT_ROUTE, choose(300_000, 'text/plain'))).status).toBe(415)
      for (const wrong of [250_000, 900_000, '300000', undefined]) expect((await ask(AUTO_COMPACT_ROUTE, choose(wrong))).status).toBe(400)
      expect((await ask(AUTO_COMPACT_ROUTE, choose(300_000))).status).toBe(200)
      expect(JSON.parse(readFileSync(saved, 'utf8'))).toEqual({ autoCompactWindow: 300_000, autoCompactEnabled: true })
      expect((await (await ask(usageRoute)).json() as Usage).autoCompact).toMatchObject({ window: 300_000, limit: 300_000 })
      expect((await ask(AUTO_COMPACT_ROUTE, choose(null))).status).toBe(200)
      expect(JSON.parse(readFileSync(saved, 'utf8'))).toEqual({ autoCompactEnabled: true })
    })
  }, 60_000)

  test.concurrent('works without the compact plugin', async () => {
    const env = freshEnv({ HOME: temp() })
    await bundsh(env, 'plugin', 'disable', 'compact')
    await withSession(env, async (ask) => {
      const usage = await (await ask(usageRoute)).json() as Usage
      expect(usage.rows.messages).toBeGreaterThan(0)
      expect(usage.autoCompact).toBeUndefined()
      expect((await ask(AUTO_COMPACT_ROUTE, choose(100_000))).status).toBe(404)
    })
  }, 60_000)

  test.concurrent('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const url = /"id":"@bundsh\/context","url":"([^"]+)"/u.exec(page)?.[1]
      expect(url).toBeDefined()
      const served = await (await get(`/${url}`)).text()
      expect(served.startsWith(clientBundle.trimEnd().slice(0, 1_000))).toBe(true)
    })
  }, 60_000)

  test.concurrent('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
