/**
 * Agent Mode is the engine's default. There the model has one tool, `run_code`, and its programs call all others.
 * Most other tests use the older mode, which offers each tool by itself. These show that our plugins also work, and keep their limits, in this one.
 */
import { beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { runAgents, temp, type Outcome, type Scenario, type Step } from './helpers.ts'

const program = (code: string): Step => ({ call: ['run_code', { description: 'Try it', code }] })
/** A program that makes one call and prints what the tool returned. */
const use = (tool: string, input: object = {}): Step => program(`console.log(JSON.stringify(await tools[${JSON.stringify(tool)}](${JSON.stringify(input)})))`)

function project(files: Record<string, string>): string {
  const cwd = temp()
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text)
  return cwd
}
function repository(files: Record<string, string>, remote?: string): string {
  const cwd = project(files)
  const run = (...args: string[]): void => {
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
    if (Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env }).exitCode !== 0) throw new Error(`git ${args.join(' ')}`)
  }
  run('init', '-q', '-b', 'topic')
  run('add', '-A')
  run('commit', '-q', '--allow-empty', '-m', 'First')
  if (remote) run('remote', 'add', 'origin', remote)
  return cwd
}

// The stand-ins for a debugger and for `gh` are scripts that Windows cannot start by name.
describe.skipIf(process.platform === 'win32')('in Agent Mode', () => {
  const code = project({
    'package.json': '{}', 'tsconfig.json': '{}', 'calls.ts': 'foo(1, 2)\n',
    'lib.ts': 'export const size = 1\n', 'main.ts': 'import { size } from "./lib"\nexport const n: string = size\n',
  })
  const unread = project({ 'a.txt': 'mine\n' })
  const undone = repository({ 'a.txt': 'before\n' })
  const kept = project({ 'keep.txt': 'x' })
  const reviewed = repository({ 'a.ts': 'one\n' })
  const forged = repository({}, 'https://github.com/team/demo.git')
  const debugged = project({ program: '{}' })
  const bin = temp()
  let outcomes: Record<string, Outcome>
  const get = (name: string): Outcome => {
    const outcome = outcomes[name]
    if (!outcome) throw new Error(`no outcome for ${name}`)
    return outcome
  }
  const text = (cwd: string, name: string): string => readFileSync(join(cwd, name), 'utf8')

  beforeAll(async () => {
    const home = temp()
    // Auto mode is on, but its model was never downloaded. It then asks about each call that looks destructive.
    mkdirSync(join(home, 'auto'), { recursive: true })
    writeFileSync(join(home, 'auto/state.json'), JSON.stringify({ on: true }))
    copyFileSync(join(import.meta.dir, 'fixtures/fake-gh.js'), join(bin, 'fake-gh.js'))
    writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec '${process.execPath}' '${join(bin, 'fake-gh.js')}' "$@"\n`)
    chmodSync(join(bin, 'gh'), 0o755)
    writeFileSync(join(reviewed, 'a.ts'), 'two\n')

    const agentMode = (scenario: Scenario): Scenario => ({ preset: 'ptc', ...scenario })
    outcomes = await runAgents({
      legacy: { cwd: temp(), preset: 'standard', steps: [{ say: 'Hello' }] },
      tools: agentMode({ cwd: temp(), steps: [program('console.log(JSON.stringify(Object.keys(tools)))')] }),
      code: agentMode({ cwd: code, steps: [
        use('ast_grep', { pat: 'foo($A, $B)', path: '.' }),
        use('ast_edit', { pat: 'foo($A, $B)', rewrite: 'foo($B, $A)', path: '.', apply: true }),
        use('lsp', { operation: 'findReferences', file_path: 'lib.ts', line: 1, character: 14 }),
        use('lsp_diagnostics', { file_paths: ['main.ts'] }),
        use('lsp_rename', { file_path: 'lib.ts', line: 1, character: 14, new_name: 'length', apply: true }),
      ] }),
      unread: agentMode({ cwd: unread, steps: [
        use('write', { file_path: 'a.txt', content: 'lost\n' }),
        // Reading and writing in one program is allowed.
        program("await tools.read({ file_path: 'a.txt' }); await tools.edit({ file_path: 'a.txt', old_string: 'mine', new_string: 'changed' })"),
      ] }),
      undo: agentMode({ cwd: undone, commands: [{ send: 'Go' }, '/undo'], answers: ['Undo 2 files'], steps: [
        program("await tools.read({ file_path: 'a.txt' }); await tools.write({ file_path: 'a.txt', content: 'after' }); await tools.write({ file_path: 'new.txt', content: 'new' })"),
      ] }),
      auto: agentMode({ cwd: kept, permissions: 'workspace-write', approve: false, steps: [use('bash', { command: 'rm -rf keep.txt', description: 'Clean' }), use('bash', { command: 'echo ran', description: 'Say' })] }),
      review: agentMode({ cwd: reviewed, permissions: 'danger-full-access', commands: ['/review all', { until: 'agent' }], child: [
        { call: ['bash', { command: 'echo hacked > a.ts', description: 'Write' }] }, { say: 'Looks fine' },
      ] }),
      forge: agentMode({ cwd: forged, approve: false, steps: [
        use('change_request_read', { part: 'overview', request: '12' }),
        use('change_request_create', { title: 'Count further', body: 'The whole text', base: 'main' }),
      ] }),
      debug: agentMode({ cwd: debugged, steps: [use('debug', { action: 'launch', program: 'program' }), use('debug', { action: 'stop' })] }),
      memory: agentMode({ cwd: temp(), steps: [
        use('memory', { action: 'save', description: 'For all', text: '', type: 'feedback', scope: 'global', quote: 'Remember this for all projects' }),
        use('memory', { action: 'save', description: 'For one', text: '', type: 'feedback' }),
      ] }),
      speech: agentMode({ cwd: temp(), steps: [use('transcribe', { file_path: 'a.mp3', language: 'ja' }), use('transcribe', { file_path: 'a.mp3' })] }),
      sessions: agentMode({ cwd: temp(), steps: [use('list_sessions'), use('session_search', { query: 'nothing' })] }),
    }, { BUNDSH_HOME: home, PATH: [bin, process.env.PATH].join(delimiter) }, [
      { id: 'bundsh-auto', disabled: false },
      { id: 'bundsh-git', disabled: false, config: { forge: true, worktrees: true } },
      { id: 'bundsh-debug', config: { adapters: { native: { command: process.execPath, args: ['--no-env-file', '--config=/dev/null', resolve(import.meta.dir, 'fixtures/debug-adapter.js')] } } } },
    ])
  }, 120_000)

  test('a program reaches every tool that the older mode offers', () => {
    const { tools: offered, results } = get('tools')
    expect(offered).toEqual(['run_code'])
    const { tools } = get('legacy')
    // One of each plugin that adds tools, so that the comparison cannot pass because none of them loaded.
    for (const tool of ['ast_grep', 'change_request_read', 'debug', 'dispatch_task', 'enter_worktree', 'lsp', 'session_search', 'transcribe']) expect(tools).toContain(tool)
    const reachable = JSON.parse(results[0] ?? '') as string[]
    expect(tools.filter(tool => !reachable.includes(tool))).toEqual([])
  })

  test('searches, checks and changes code', () => {
    const [search, edit, references, diagnostics, rename] = get('code').results.map(result => JSON.parse(result) as Record<string, unknown>)
    expect(search).toMatchObject({ total: 1, matches: [{ path: 'calls.ts', text: 'foo(1, 2)' }] })
    expect(edit).toMatchObject({ applied: true, files: 1 })
    expect(references?.locations).toHaveLength(3)
    expect(diagnostics).toMatchObject({ files: [{ path: 'main.ts', errors: 1 }] })
    expect(rename).toMatchObject({ applied: true, files: 2 })
    expect(text(code, 'calls.ts')).toBe('foo(2, 1)\n')
    expect(text(code, 'main.ts')).toBe('import { length } from "./lib"\nexport const n: string = length\n')
  })

  test('debugs a program, and finds sessions', () => {
    const [stopped, ended] = get('debug').results
    expect(stopped).toContain('Stopped (entry)')
    expect(ended).toContain('The program was stopped.')
    expect(get('sessions').results.map(result => JSON.parse(result) as unknown)).toEqual([{ sessions: [] }, 'No prior session matches found.'])
  })

  test('says what the user has to do before a recording can be read', () => {
    const [language, page] = get('speech').results
    expect(language).toContain('The language "ja" is not installed. Only the user can download it')
    expect(page).toContain('Ask the user to open one')
  })

  test('refuses to change a file that was not read', () => {
    const [refused, allowed] = get('unread').results
    expect(refused).toContain('has not been read')
    expect(allowed).not.toContain('Error')
    expect(text(unread, 'a.txt')).toBe('changed\n')
  })

  test('/undo takes back what a program did with tools', () => {
    expect(get('undo').results[0]).not.toContain('Error')
    expect(get('undo').replies).toEqual([{ kind: 'success', text: 'Put back 2 files.' }])
    expect(text(undone, 'a.txt')).toBe('before\n')
    expect(existsSync(join(undone, 'new.txt'))).toBe(false)
  })

  test('a note for all projects needs words of the user also from a program', () => {
    const [all, one] = get('memory').results as [string, string]
    expect(all).toContain('own words from this session')
    expect(one).toContain('for this project')
  })

  test('auto mode asks about a destructive call, not about the whole program', () => {
    const { approvals, results } = get('auto')
    expect(approvals).toEqual([{ toolName: 'bash', result: 'rejected', reason: expect.stringContaining('this call deletes files') }])
    expect(results[0]).toContain('rejected')
    expect(existsSync(join(kept, 'keep.txt'))).toBe(true)
    expect(JSON.parse(results[1] ?? '')).toMatchObject({ exitCode: 0, stdout: { text: 'ran\n' } })
  })

  test('a reviewer gets its own tools, and cannot write', () => {
    const { child, replies } = get('review')
    expect(replies.map(({ kind }) => kind)).toEqual(['success'])
    expect(child.tools).toContain('read')
    for (const tool of ['run_code', 'write', 'edit', 'transcribe']) expect(child.tools).not.toContain(tool)
    expect(child.results).toHaveLength(1)
    expect(text(reviewed, 'a.ts')).toBe('two\n')
  })

  test('nothing is sent to GitHub before the user approved the whole text', () => {
    const { approvals, results } = get('forge')
    expect(results[0]).toContain('Title: Count to four')
    expect(approvals).toEqual([{ toolName: 'change_request_create', result: 'rejected', reason: expect.stringContaining('The whole text') }])
    expect(results[1]).toContain('Nothing was sent')
    // `gh` notes here what it was told to write.
    expect(existsSync(join(bin, 'writes'))).toBe(false)
  })
})
