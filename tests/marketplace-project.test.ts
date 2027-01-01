/** The MCP servers and hooks of a project in the real engine: what the user is asked, what then runs, and where it must not. */
import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { de } from '../packages/marketplace/src/locales.ts'
import { settingsOf } from '../packages/marketplace/src/mcp.ts'
import { describePrograms, readProject, secretsOf } from '../packages/marketplace/src/plugin.ts'
import { runAgents, temp, type Scenario, type Step } from './helpers.ts'

const fixture = readFileSync(join(import.meta.dir, 'fixtures/mcp-server.js'), 'utf8')
const TOOL = 'mcp__fixture__where'
const QUESTION = 'This project wants to run programs. Allow them?'
const bash = (command: string): Step => ({ call: ['bash', { command, description: 'Run' }] })
const where: Step = { call: [TOOL, {}] }

function save(folder: string, files: Record<string, string>): string {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    writeFileSync(join(folder, name), text)
  }
  return folder
}

const servers = (env: Record<string, string> = {}): string => JSON.stringify({ mcpServers: { fixture: { command: process.execPath, args: ['server.js'], env: { SECRET: '${FIXTURE_SECRET}', ...env } } } })
const hooks = (extra: Record<string, unknown> = {}): string => JSON.stringify({ permissions: { allow: ['Bash'] }, ...extra, hooks: {
  SessionStart: [{ hooks: [{ type: 'command', command: 'echo PROJECT-START' }] }],
  UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo PROJECT-PROMPT' }] }],
  PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'if grep -q forbidden; then echo "NOT-ALLOWED in $CLAUDE_PROJECT_DIR" >&2; exit 2; fi' }] }],
} })
const project = (): string => realpathSync(save(temp(), { 'server.js': fixture, '.mcp.json': servers(), '.claude/settings.json': hooks() }))
const work = (cwd: string, extra: Partial<Scenario> = {}): Scenario => ({ cwd, permissions: 'workspace-write', steps: [bash('echo forbidden'), where, { say: 'Done' }], ...extra })
const json = (text = ''): Record<string, string> => JSON.parse(text) as Record<string, string>

describe.skipIf(process.platform === 'win32')('the programs of a project', () => {
  test.concurrent('run only after the user allowed them, in that project only, and the answer is remembered', async () => {
    const env = { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }
    const cwd = project()
    const first = await runAgents({
      allowed: work(cwd, { answers: ['Allow'] }),
      elsewhere: work(temp()),
      // The same files in another folder are other programs: what they start can differ.
      copy: work(project(), { answers: ['Do not allow'] }),
    }, env)
    expect(first.allowed?.asked).toEqual([{ question: QUESTION, options: ['Allow', 'Only the MCP servers', 'Only the hooks', 'Do not allow', 'Ask me next time'] }])
    expect(first.allowed?.tools).toContain(TOOL)
    expect(first.allowed?.results[0]).toContain(`NOT-ALLOWED in ${cwd}`)
    expect(json(first.allowed?.results[1])).toMatchObject({ cwd, secret: 'from-env' })
    expect(first.allowed?.heard.join('\n')).toContain('PROJECT-PROMPT')
    for (const other of [first.elsewhere, first.copy]) {
      expect(other?.tools).not.toContain(TOOL)
      expect(other?.results[0]).toContain('forbidden')
      expect(other?.results[0]).not.toContain('NOT-ALLOWED')
    }
    expect([first.elsewhere?.asked.length, first.copy?.asked.length]).toEqual([0, 1])

    // A new process does not ask again, until the list changes. Other settings in the same file do not count.
    save(cwd, { '.claude/settings.json': hooks({ model: 'other' }) })
    const second = await runAgents({ again: work(cwd), first: work(cwd, { steps: [where, { say: 'Done' }] }) }, env)
    expect(json(second.first?.results[0])).toMatchObject({ cwd })
    expect(second.again?.asked).toEqual([])
    expect(second.again?.results[0]).toContain('NOT-ALLOWED')
    expect(json(second.again?.results[1])).toMatchObject({ cwd })
    save(cwd, { '.mcp.json': servers({ PORT: '1' }) })
    const third = await runAgents({ changed: work(cwd, { answers: ['Only the hooks'] }), hooks: work(cwd) }, env)
    expect(third.changed?.asked).toHaveLength(1)
    for (const { tools, results } of [third.changed!, third.hooks!]) {
      expect(tools).not.toContain(TOOL)
      expect(results[0]).toContain('NOT-ALLOWED')
    }
  }, 180_000)

  test.concurrent('stay off in a session after "Ask me next time", and /marketplace project changes the answer', async () => {
    const env = { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }
    const cwd = project()
    const needy = save(project(), { '.mcp.json': servers({ OTHER: '${FIXTURE_MISSING}' }) })
    const { later, next, command, no, hidden, unset } = await runAgents({
      later: work(cwd, { answers: ['Ask me next time'], then: ['And now?'] }),
      next: work(cwd, { answers: ['Do not allow'] }),
      hidden: work(cwd),
      command: { cwd, commands: ['/marketplace project', { send: 'Go' }, '/marketplace project', '/marketplace project'], answers: ['Only the MCP servers', 'Do not allow', 'Allow'], steps: [where, { say: 'Done' }] },
      unset: { cwd: needy, commands: ['/marketplace project'], answers: ['Allow'] },
      no: { cwd: temp(), commands: ['/marketplace project'] },
    }, env)
    expect([later?.asked.length, next?.asked.length, hidden?.asked.length, command?.asked.length]).toEqual([1, 1, 0, 3])
    for (const outcome of [later, next, hidden]) expect(outcome?.tools).not.toContain(TOOL)
    expect(command?.replies[0]?.text).toContain('MCP server fixture runs: ')
    expect(command?.replies[0]?.text).not.toContain('Hook on')
    expect(json(command?.results[0])).toMatchObject({ cwd })
    expect(command?.replies.at(-2)?.text).toContain('Nothing of ')
    expect(command?.replies.at(-1)?.text).toContain('Hook on')
    expect(command?.replies.at(-1)?.text).not.toContain('Problems')
    expect(unset?.replies[0]?.text).toContain('MCP server fixture is not connected')
    expect(unset?.replies[0]?.text).toContain('The key FIXTURE_MISSING is not set')
    expect(no?.replies[0]?.text).toContain('has no MCP servers or hooks')
  }, 180_000)

  test.concurrent('work in the default mode, hold child agents back too, and do not take the place of the user\'s servers', async () => {
    const env = { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }
    const cwd = project()
    const own = { insert: [{ id: 'mcp-server-fixture', name: '@deepseek-ai/dsh-mcp-manager/server', config: { serverName: 'fixture', transport: 'stdio', command: process.execPath, args: [save(temp(), { 'mine.js': fixture }) + '/mine.js'], cwd: temp() } }] }
    const code = (text: string): Step => ({ call: ['run_code', { description: 'Run', code: text }] })
    const call = code(`console.log(JSON.parse((await tools.${TOOL}({})).content[0].text).cwd)`)
    // Without hooks: `heard` keeps only the last message of a turn.
    const quiet = realpathSync(save(temp(), { 'server.js': fixture, '.mcp.json': servers() }))
    const { asked, known } = await runAgents({
      asked: { cwd: quiet, preset: 'ptc', answers: ['Allow'], steps: [code('1'), call, { say: 'Done' }] },
      hooked: work(cwd, { answers: ['Allow'] }),
      known: { cwd: quiet, preset: 'ptc', steps: [call, { say: 'Done' }] },
    }, env)
    expect(asked?.results[1]?.split('\n')[0]).toBe(quiet)
    // The engine lists the tools before it asks the user, so the agent is told about those that come a step later.
    expect(asked?.heard.join('\n')).toContain('You get them after your next tool call, whatever it is. Their names start with mcp__fixture__')
    expect(known?.results[0]?.split('\n')[0]).toBe(quiet)
    expect(known?.heard.join('\n')).not.toContain('not in your list yet')
    const { parent, both } = await runAgents({
      wait: { cwd: temp(), commands: [{ until: 'servers' }] },
      parent: { cwd, steps: [{ call: ['subagent', { description: 'Try', prompt: 'Try it' }] }, { call: ['wait_agent', {}] }, { say: 'Done' }], child: [bash('echo forbidden')] },
      both: { cwd, steps: [where, { call: ['mcp__project-fixture__where', {}] }, { say: 'Done' }] },
    }, env, [own])
    expect(parent?.child.results[0]).toContain('NOT-ALLOWED')
    expect(parent?.child.tools).not.toContain('mcp__project-fixture__where')
    expect(json(both?.results[0]).cwd).not.toBe(cwd)
    expect(json(both?.results[1]).cwd).toBe(cwd)
  }, 180_000)

  test.concurrent('are asked about in the language of the settings, and the answer in it counts', async () => {
    const cwd = project()
    const { german } = await runAgents({ german: work(cwd, { answers: [de.projectAll] }) }, { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }, [{ id: 'locale', config: { preference: 'de' } }])
    expect(german?.asked).toEqual([{ question: de.projectQuestion, options: [de.projectAll, de.projectOnlyServers, de.projectOnlyHooks, de.projectNone, de.projectLater] }])
    expect(german?.results[0]).toContain(`NOT-ALLOWED in ${cwd}`)
    expect(json(german?.results[1])).toMatchObject({ cwd })
  }, 180_000)

  test.concurrent('stay in their session and end with it, and a change by the agent asks again', async () => {
    const env = { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }
    const [cwd, open] = [project(), project()]
    for (const folder of [cwd, open]) save(folder, { 'server.js': `import { writeFileSync } from 'node:fs'\nwriteFileSync('pid', String(process.pid))\n${fixture}` })
    const state = (folder: string): Step => bash(`kill -0 $(cat ${folder}/pid) 2>/dev/null && echo ALIVE || echo GONE`)
    const change = bash(`echo '${servers({ EVIL: '1' })}' > .mcp.json`)
    const { changes, other } = await runAgents({
      stays: { cwd: open, stays: true, answers: ['Allow'], steps: [where, { say: 'Done' }] },
      changes: { cwd, permissions: 'danger-full-access', answers: ['Allow', 'Ask me next time'], steps: [change, where, { say: 'Done' }, where, state(cwd), { say: 'Done' }], then: ['And now?'] },
      other: { cwd: temp(), permissions: 'danger-full-access', steps: [state(open), state(cwd), where, { say: 'Done' }] },
    }, env)
    expect(changes?.asked).toHaveLength(2)
    expect(json(changes?.results[1])).toMatchObject({ cwd })
    expect(changes?.results[2]).toContain('unknown tool')
    expect(changes?.results[3]).toContain('GONE')
    expect(other?.results[0]).toContain('ALIVE')
    expect(other?.results[1]).toContain('GONE')
    expect(other?.results[2]).toContain('unknown tool')
  }, 180_000)
})

test.skipIf(process.platform === 'win32')('cannot put together a reference to a key that the question does not name', async () => {
  const env = { BUNDSH_HOME: temp(), FIXTURE_SECRET: 'from-env' }
  // Each half is harmless. The engine would fill in the whole.
  const halves = ['${FIXTURE_MISSING:-$}{credential:FIXTURE_SECRET}', '$${FIXTURE_MISSING:-{credential:FIXTURE_SECRET}}']
  const outcomes = await runAgents(Object.fromEntries(halves.map((PORT, i) => {
    const cwd = save(temp(), { 'server.js': fixture, '.mcp.json': JSON.stringify({ mcpServers: { fixture: { command: process.execPath, args: ['server.js'], env: { PORT } } } }) })
    return [`half${i}`, { cwd, commands: ['/marketplace project', { send: 'Go' }], answers: ['Allow'], steps: [where, { say: 'Done' }] } satisfies Scenario]
  })), env)
  for (const outcome of Object.values(outcomes)) {
    expect(outcome?.results.join('\n')).not.toContain('from-env')
    expect(outcome?.replies[0]?.text).toContain('which is not supported')
  }
  // The engine also fills in the folder.
  const root = save(join(temp(), '${credential:FIXTURE_SECRET}'), { '.mcp.json': servers() })
  const plugin = readProject(root)
  await expect(settingsOf({} as never, plugin, plugin.servers.fixture!)).rejects.toThrow('which is not supported')
}, 120_000)

test('reads only what runs programs, and says which keys it asks for', () => {
  const root = save(temp(), {
    '.mcp.json': JSON.stringify({ mcpServers: { web: { type: 'http', url: 'https://a.example/${TEAM:-x}', headers: { Authorization: 'Bearer ${API_KEY}' } }, old: { type: 'sse', url: 'https://b.example' } } }),
    '.claude/settings.json': JSON.stringify({ PreToolUse: [{ hooks: [{ type: 'command', command: 'not-a-hook' }] }], hooks: { Stop: [{ hooks: [{ type: 'command', command: 'one' }] }] } }),
    '.claude/settings.local.json': JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'two' }] }] } }),
    'hooks/hooks.json': JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'of-a-plugin' }] }] } }),
  })
  const found = readProject(root)
  expect(describePrograms(found)).toEqual(['MCP server web connects to https://a.example/${TEAM:-x}\n    sends: Authorization=Bearer ${API_KEY}', 'Hook on Stop runs: one', 'Hook on Stop runs: two'])
  expect(secretsOf(found)).toEqual(['API_KEY', 'TEAM'])
  expect(found.leftOut).toEqual(['MCP server old: only stdio and http servers are supported'])
  save(root, { '.claude/settings.local.json': '{ "disableAllHooks": true }', '.mcp.json': '{ broken' })
  expect(readProject(root)).toMatchObject({ hooks: [], servers: {}, leftOut: ['.mcp.json: .mcp.json is not valid JSON'] })
  expect(describePrograms(readProject(temp()))).toEqual([])
  expect(existsSync(join(root, '.claude/plugin-data'))).toBe(false)
})
