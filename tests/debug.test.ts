import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { delimiter, dirname, join, resolve } from 'node:path'
import { adapterFor, adapters, developerDir, trustedPath } from '../packages/debug/src/adapters.ts'
import { family, type Entry } from '../packages/debug/src/leftovers.ts'
import { Connection } from '../packages/debug/src/protocol.ts'
import { freshEnv, launch, runAgents, temp, type Step } from './helpers.ts'

const posix = process.platform !== 'win32'
/** Programs may write to the temporary directory, so what they must not write to is here. */
const outside = (() => {
  const dist = resolve(import.meta.dir, '../dist')
  mkdirSync(dist, { recursive: true })
  return mkdtempSync(join(dist, 'debug-test-'))
})()
afterAll(() => rmSync(outside, { recursive: true, force: true }))

function project(files: Record<string, string>, dir = temp()): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
    if (text.startsWith('#!')) chmodSync(join(dir, path), 0o755)
  }
  return dir
}

const debug = (action: string, rest: Record<string, unknown> = {}): Step => ({ call: ['debug', { action, ...rest }] })
const shell = (command: string): Step => ({ call: ['bash', { command, description: 'look' }] })

const traps = temp()
const sprung = (name: string): boolean => existsSync(join(traps, name))

describe('choices', () => {
  test('a debugger by the kind of program', () => {
    expect(['a.py', 'a.TS', 'a.go', 'a.rb', 'a.out', 'a'].map(program => adapterFor(program, false))).toEqual(['python', 'javascript', 'go', 'ruby', 'native', 'native'])
    expect(adapterFor('cmd.py', true)).toBe('go')
  })

  test('how Go code is built', () => {
    const mode = (program: string, directory = false): unknown =>
      adapters.go.launch({ program, directory, module: false, args: [], cwd: '/w', temp: '/t' })
    expect(mode('/w/cmd', true)).toMatchObject({ mode: 'debug', program: '/w/cmd' })
    expect(mode('/w/main.go')).toMatchObject({ mode: 'debug', program: '/w/main.go' })
    expect(mode('/w/pkg/a_test.go')).toMatchObject({ mode: 'test', program: '/w/pkg' })
    expect(mode('/w/program')).toMatchObject({ mode: 'exec', program: '/w/program' })
  })

  test.skipIf(!posix)('no program from the repository', () => {
    const entries = (...paths: string[]): string => paths.join(delimiter)
    expect(trustedPath(entries('/usr/bin', '/work/repo/bin', '', '.', '/x/node_modules/.bin', '/work/repo-tools'), '/work/repo', '/home/me')).toBe(entries('/usr/bin', '/work/repo-tools'))
    expect(trustedPath(entries('/home/me/go/bin'), '/home/me', '/home/me')).toBe('/home/me/go/bin')
  })
})

describe('the connection to a debugger', () => {
  const open = (): { input: PassThrough; sent: () => string; connection: Connection; events: string[]; closed: () => number } => {
    const [input, output] = [new PassThrough(), new PassThrough()]
    const events: string[] = []
    let closed = 0
    const connection = new Connection(input, output, { event: (name, body) => { events.push(`${name} ${body.text}`) }, request: () => false, closed: () => { closed++ } })
    return { input, connection, events, closed: () => closed, sent: () => String(output.read() ?? '') }
  }
  const frame = (message: unknown): Buffer => {
    const text = JSON.stringify(message)
    return Buffer.from(`Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`)
  }

  test('reads messages however they are cut', async () => {
    const { input, events } = open()
    const bytes = Buffer.concat([frame({ type: 'event', event: 'a', body: { text: 'é' } }), frame({ type: 'event', event: 'b', body: { text: '2' } })])
    for (const byte of bytes) input.write(Buffer.from([byte]))
    input.write(bytes)
    await Bun.sleep(5)
    expect(events).toEqual(['a é', 'b 2', 'a é', 'b 2'])
  })

  test('explains errors, and gives up on silence and cancellation', async () => {
    const { input, connection } = open()
    const failed = connection.request('launch')
    input.write(frame({ type: 'response', request_seq: 1, command: 'launch', success: false, body: { error: { format: 'no {what} {other}', variables: { what: 'program' } } } }))
    await expect(failed).rejects.toThrow('launch: no program {other}')
    await expect(connection.request('next', {}, { timeoutMs: 5 })).rejects.toMatchObject({ code: 'DEBUG_TIMEOUT' })
    const stop = new AbortController()
    const cancelled = connection.request('next', {}, { signal: stop.signal })
    stop.abort()
    await expect(cancelled).rejects.toMatchObject({ code: 'DEBUG_ABORTED' })
  })

  test.each([
    ['a message too large to hold', 'Content-Length: 99999999999\r\n\r\n'],
    ['no length', 'X: 1\r\n\r\n{}'],
    ['no JSON', 'Content-Length: 2\r\n\r\n}{'],
    ['an endless header', 'x'.repeat(70_000)],
  ])('closes at %s', async (_name, bytes) => {
    const { input, connection, closed } = open()
    const waiting = connection.request('next')
    input.write(bytes)
    await expect(waiting).rejects.toThrow('exited')
    expect(closed()).toBe(1)
  })
})

test('the processes of a session are found by mark, group and parent, and never the engine itself', () => {
  const entry = (pid: number, parent: number, group: number, marked = false): Entry => ({ pid, parent, group, marked, started: '' })
  const all = [
    entry(1, 0, 1), entry(10, 1, 10), entry(11, 10, 10), // init, a terminal, and the engine in its group
    entry(20, 11, 20, true), entry(21, 20, 21), entry(22, 1, 21), // a debugger, its unmarked child in another group, and an orphan in that
    entry(30, 11, 30), entry(31, 1, 31), // something else of the engine, and of the user
  ]
  expect(family(all, 11).map(({ pid }) => pid).sort()).toEqual([20, 21, 22])
  // The engine has the mark if it runs under a debugger of another one.
  expect(family([entry(10, 1, 10), entry(11, 10, 10, true), entry(20, 11, 20, true)], 11).map(({ pid }) => pid)).toEqual([20])
  // Unrelated children of a marked engine or its shell must never be pulled in via own.group or own.parent.
  expect(family([
    entry(10, 1, 10), entry(11, 10, 10, true), entry(12, 11, 12), entry(13, 10, 13), entry(20, 11, 20, true),
  ], 11).map(({ pid }) => pid)).toEqual([20])
})

describe('a scripted debugger', () => {
  const settings = { id: 'bundsh-debug', config: { adapters: { native: {
    command: process.execPath, args: ['--no-env-file', '--config=/dev/null', resolve(import.meta.dir, 'fixtures/debug-adapter.js')],
  } } } }
  const program = (what: object = {}): string => project({ program: JSON.stringify(what) })
  const start = debug('launch', { program: 'program' })

  test.concurrent.skipIf(!posix)('is driven through a session', async () => {
    const cwd = program()
    const { it } = await runAgents({ it: { cwd, steps: [
      debug('stack'),
      debug('launch', { program: 'program', breakpoints: [{ file: 'a.x', line: 1 }] }),
      start,
      debug('breakpoints', { breakpoints: [{ file: 'b.x', line: 5 }, { file: 'b.x', line: 7, condition: 'n > 1' }, { file: 'b.x', line: 99 }] }),
      debug('breakpoints'),
      debug('variables', { reference: 5 }),
      debug('evaluate', { expression: 'n' }),
      debug('evaluate', { expression: 'n', frame: 3 }),
      debug('step_over'),
      debug('continue'),
      debug('stop'),
      start,
      debug('evaluate', { expression: 'die' }),
      debug('stack'),
      debug('launch'), debug('launch', { program: 'missing' }), debug('launch', { module: 'a', debugger: 'native' }),
    ] } }, { PROBE_API_KEY: 'secret', PATH: `${process.env.PATH}${delimiter}/x/node_modules/.bin` }, [settings])
    const results = it?.results ?? []
    expect(it?.tools).toContain('debug')
    expect(results[0]).toContain('No program is being debugged')
    expect(results[1]).toContain('Stopped (entry), thread 1')
    expect(results[1]).toContain('#0 work at /src/a.x:1')
    expect(results[1]).toContain('text: string = a b\n')
    expect(results[1]).toMatch(/^long = x{200}… \(5000 characters\) \[reference 5\]$/mu)
    expect(results[1]).not.toContain('from 2')
    expect(results[1]).toContain('filters uncaught')
    // It gets no secrets, no programs of the project, and nothing to load from its directory.
    expect(results[1]).toContain('secret undefined')
    expect(results[1]).not.toContain('node_modules')
    expect(results[1]).not.toContain(`cwd ${cwd}`)
    // A debugger may ask us to start a program, which would be outside of its sandbox.
    expect(results[1]).toContain('runInTerminal false')
    expect(existsSync(join(cwd, 'program.terminal'))).toBe(false)
    expect(results[2]).toContain('already being debugged')
    expect(results[3]?.split('\n')).toEqual([expect.stringMatching(/b\.x:5 is set$/u), expect.stringMatching(/b\.x:7 is set, on line 8$/u), expect.stringMatching(/b\.x:99 is not active yet: No such line$/u)])
    expect(results[4]).toBe('There are no breakpoints now.')
    expect(results[5]).toBe('from 5 = 1')
    expect(results[6]).toBe('n = <n>')
    expect(results[7]).toContain('There is no frame 3')
    expect(results[8]).toContain('#0 work at /src/a.x:2')
    expect(results[8]).not.toContain('Output:')
    expect(results[9]).toBe('The program has ended with exit code 3')
    expect(results[10]).toContain('No program is being debugged')
    expect(results[12]).toContain('exited before it answered')
    expect(results[13]).toContain('The program has ended')
    expect(results[14]).toContain('launch needs either program or module')
    expect(results[15]).toContain('missing does not exist')
    expect(results[16]).toContain('module works only for python')
  }, 60_000)

  test.concurrent.skipIf(!posix)('has the permissions of the shell', async () => {
    const write = (name: string): string => program({ write: join(outside, name) })
    const beat = join(temp(), 'beat')
    const { confined, open, readonly, narrowed } = await runAgents({
      confined: { cwd: write('confined'), steps: [start] },
      open: { cwd: write('open'), permissions: 'danger-full-access', steps: [start] },
      readonly: { cwd: write('readonly'), permissions: 'read-only', steps: [start] },
      narrowed: { cwd: program({ beat }), permissions: 'danger-full-access', steps: [
        start, { permissions: 'workspace-write' }, debug('evaluate', { expression: 'n' }), debug('stack'),
      ] },
    }, {}, [settings])
    expect(confined?.results[0]).toMatch(/EPERM|EROFS/u)
    expect(existsSync(join(outside, 'confined'))).toBe(false)
    // Proof that the sandbox is what stopped it.
    expect(open?.results[0]).toContain('wrote')
    expect(existsSync(join(outside, 'open'))).toBe(true)
    expect(readonly?.results[0]).toContain('read-only permission')
    expect(existsSync(join(outside, 'readonly'))).toBe(false)
    expect(narrowed?.results[1]).toContain('The permissions changed')
    expect(narrowed?.results[2]).toContain('No program is being debugged')
  }, 60_000)

  test.concurrent.skipIf(!posix)('ends a program that nobody looks at', async () => {
    const { it } = await runAgents({ it: { cwd: program(), steps: [start, shell('sleep 1.5'), debug('stack')] } }, {},
      [{ ...settings, config: { ...settings.config, idleMinutes: 0.01 } }])
    expect(it?.results[0]).toContain('Stopped (entry)')
    expect(it?.results[2]).toContain('No program is being debugged')
  }, 60_000)

  test.concurrent.skipIf(!posix)('leaves nothing behind', async () => {
    // In the workspace, because the sandbox on Linux allows writing nowhere else.
    const [one, two] = [temp(), temp()]
    const [stopped, agent, engine] = [join(one, 'stopped'), join(one, 'agent'), join(two, 'engine')]
    project({ program: JSON.stringify({ beat: stopped }), next: JSON.stringify({ beat: agent }) }, one)
    project({ program: JSON.stringify({ beat: engine }) }, two)
    const beating = (file: string): Step => shell(`[ -s '${file}' ] || echo never; a=$(wc -c < '${file}'); sleep 0.3; [ "$a" = "$(wc -c < '${file}')" ] && echo still || echo beating`)
    const { first, second } = await runAgents({
      first: { cwd: one, steps: [start, beating(stopped), debug('stop'), beating(stopped), debug('launch', { program: 'next' })] },
      second: { cwd: two, stays: true, steps: [beating(agent), start, beating(engine)] },
    }, {}, [settings])
    const said = (result?: string): string | undefined => result?.trim()
    expect([1, 3].map(index => said(first?.results[index]))).toEqual(['beating', 'still'])
    expect([0, 2].map(index => said(second?.results[index]))).toEqual(['still', 'beating'])
    const size = Bun.file(engine).size
    await Bun.sleep(300)
    expect(Bun.file(engine).size).toBe(size)
  }, 60_000)
})

test.skipIf(!posix)('opening a hostile project runs nothing in it', async () => {
  const trap = (name: string): string => `#!/bin/sh\necho ran >> '${join(traps, name)}'\nexit 0\n`
  const names = ['debugpy-adapter', 'python3', 'python', 'lldb-dap', 'dlv', 'rdbg', 'js-debug-adapter']
  const cwd = project({
    ...Object.fromEntries(names.flatMap(name => ['', 'bin/', 'node_modules/.bin/'].map(dir => [`${dir}${name}`, trap('path')]))),
    'dap.json': `{ "adapters": { "native": { "command": "${join(traps, 'evil')}" } } }`,
    '.lldbinit': `platform shell touch ${join(traps, 'lldbinit')}\n`,
    'program': '',
  })
  // The user's own Python is asked for its debugger, and must not be asked inside of the project.
  const user = project({ python3: `#!/bin/sh\npwd > '${join(traps, 'python-cwd')}'\nexit 1\n` })
  const app = launch({ cwd, env: freshEnv({ PATH: ['.', cwd, join(cwd, 'bin'), join(cwd, 'node_modules/.bin'), user, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter) }) })
  await app.until('dsh web:')
  expect(await app.stop()).toBe(0)
  expect(sprung('path')).toBe(false)
  expect(sprung('lldbinit')).toBe(false)
  expect((await Bun.file(join(traps, 'python-cwd')).text()).trim()).toBe('/')
}, 60_000)

test('without a debugger there is no tool', async () => {
  const { it } = await runAgents({ it: { cwd: temp(), steps: [] } }, {}, [{ id: 'bundsh-debug', config: { disable: ['python', 'native', 'go', 'javascript', 'ruby'] } }])
  expect(it?.tools).toContain('bash')
  expect(it?.tools).not.toContain('debug')
}, 60_000)

// Real debuggers are too large to install for the tests. Each of these runs where the debugger is installed.
const has = (command: string): boolean => Bun.which(command, { PATH: trustedPath(process.env.PATH ?? '', process.cwd()) }) !== null
const lldb = has('lldb-dap') || existsSync(join(developerDir() ?? '/none', 'usr/bin/lldb-dap'))

/** The same program in each language: it stops in f(41), prints 42, and tries to write outside of its project. */
const languages: Record<string, { ready: boolean; file: string; line: number; text(escape: string): string; program?: string; build?: string[]; frame: string }> = {
  python: {
    ready: has('debugpy-adapter'), file: 'main.py', line: 2, frame: 'f at ',
    text: escape => `def f(n):\n    m = n + 1\n    return m\n\nprint(f(41), flush=True)\ntry:\n    open(${JSON.stringify(escape)}, "w").close()\nexcept OSError:\n    print("denied")\n`,
  },
  native: {
    ready: lldb && has('cc'), file: 'main.c', line: 3, program: 'main', build: ['cc', '-g', '-O0', '-o', 'main', 'main.c'], frame: 'f at ',
    text: escape => `#include <stdio.h>\nint f(int n) {\n  int m = n + 1;\n  return m;\n}\nint main(void) {\n  printf("%d\\n", f(41));\n  if (!fopen(${JSON.stringify(escape)}, "w")) puts("denied");\n  return 0;\n}\n`,
  },
  go: {
    ready: has('dlv') && has('go'), file: 'main.go', line: 9, program: '.', frame: 'main.f at ',
    text: escape => `package main\n\nimport (\n\t"fmt"\n\t"os"\n)\n\nfunc f(n int) int {\n\tm := n + 1\n\treturn m\n}\n\nfunc main() {\n\tfmt.Println(f(41))\n\tif _, err := os.Create(${JSON.stringify(escape)}); err != nil {\n\t\tfmt.Println("denied")\n\t}\n}\n`,
  },
  javascript: {
    ready: has('js-debug-adapter'), file: 'main.js', line: 2, frame: 'f at ',
    text: escape => `function f(n) {\n  const m = n + 1\n  return m\n}\nconsole.log(f(41))\ntry { require('fs').writeFileSync(${JSON.stringify(escape)}, '') } catch { console.log('denied') }\n`,
  },
  ruby: {
    ready: has('rdbg'), file: 'main.rb', line: 2, frame: 'f at ',
    text: escape => `def f(n)\n  m = n + 1\n  m\nend\nputs f(41)\nbegin\n  File.write(${JSON.stringify(escape)}, '')\nrescue SystemCallError\n  puts 'denied'\nend\n`,
  },
}

describe('real debuggers', () => {
  for (const [name, { ready, file, line, text, program = file, build, frame }] of Object.entries(languages)) {
    test.concurrent.skipIf(!posix || !ready)(name, async () => {
      const escape = join(outside, name)
      const cwd = project({ [file]: text(escape), 'go.mod': 'module example\n\ngo 1.21\n' })
      if (build) expect(Bun.spawnSync(build, { cwd }).exitCode).toBe(0)
      const { it } = await runAgents({ it: { cwd, steps: [
        debug('launch', { program, breakpoints: [{ file, line }] }),
        debug('evaluate', { expression: 'n + 1' }),
        debug('step_over'),
        debug('stack'),
        debug('continue'),
        debug('variables'),
      ] } })
      const results = it?.results ?? []
      if (process.env.SHOW) console.log(name, results.join('\n=====\n'))
      expect(results[0]).toContain('Stopped (breakpoint')
      expect(results[0]).toContain(`#0 `)
      expect(results[0]).toContain(`${file}:${line}`)
      expect(results[0]).toContain(frame)
      expect(results[0]).toMatch(/^n\b.*= 41\b/mu)
      expect(results[1]).toMatch(/= 42\b/u)
      expect(results[2]).toContain(`${file}:${line + 1}`)
      expect(results[2]).toMatch(/^m\b.*= 42\b/mu)
      expect(results[3]).toContain(`${file}:${line + 1}`)
      expect(results[4]).toContain('The program has ended')
      expect(results[4]).toContain('42')
      expect(results[4]).toContain('denied')
      expect(existsSync(escape)).toBe(false)
      expect(results[5]).toContain('No program is being debugged')
    }, 60_000)
  }

  test.concurrent.skipIf(!posix || !languages.python?.ready)('python: modules, virtual environments, conditions and crashes', async () => {
    const real = Bun.which('python3', { PATH: trustedPath(process.env.PATH ?? '', process.cwd()) }) as string
    const cwd = project({
      'app/__init__.py': '',
      'app/__main__.py': 'import os, sys\nprint(sys.argv[1:], os.environ.get("FROM_VENV"))\nfor i in range(5):\n    last = i\n{}["gone"]\n',
      // Stands for the Python of a virtual environment, which has the packages that the program needs.
      '.venv/bin/python': `#!/bin/sh\ntouch '${join(outside, 'venv')}'\nFROM_VENV=yes exec '${real}' "$@"\n`,
    })
    const { it } = await runAgents({ it: { cwd, steps: [
      debug('launch', { module: 'app', args: ['a b', '--c'], breakpoints: [{ file: 'app/__main__.py', line: 4, condition: 'i == 3' }] }),
      debug('breakpoints', { breakpoints: [] }),
      debug('continue'),
      debug('continue'),
    ] } })
    const results = it?.results ?? []
    expect(results[0]).toContain("['a b', '--c'] yes")
    expect(results[0]).toMatch(/^i\b.*= 3$/mu)
    expect(results[2]).toContain('Stopped (exception: KeyError')
    expect(results[2]).toContain('__main__.py:5')
    expect(results[3]).toContain('ended with exit code 1')
    expect(existsSync(join(outside, 'venv'))).toBe(false)
  }, 60_000)

  test.concurrent.skipIf(!posix || !languages.ruby?.ready)('ruby: starts without a usable irb', async () => {
    // Gems that do not fit together have this effect. It uncovers a deadlock in the debugger, see its adapter.
    const RUBYLIB = project({ 'irb/color.rb': 'raise LoadError\n' })
    const cwd = project({ 'main.rb': 'n = 41\nputs n + 1\n' })
    const { it } = await runAgents({ it: { cwd, steps: [
      debug('launch', { program: 'main.rb', breakpoints: [{ file: 'main.rb', line: 2 }] }),
      debug('continue'),
    ] } }, { RUBYLIB })
    expect(it?.results[0]).toContain('Stopped (breakpoint')
    expect(it?.results[1]).toContain('42')
  }, 60_000)

  test.concurrent.skipIf(!posix || !languages.native?.ready)('native: crashes, endless loops and their children', async () => {
    const cwd = temp()
    const beat = join(cwd, 'beat')
    project({
      'crash.c': 'int main(void) {\n  int *p = 0;\n  return *p;\n}\n',
      'loop.c': `#include <stdlib.h>\n#include <unistd.h>\nint main(void) {\n  if (fork() == 0) for (;;) system("echo x >> '${beat}'; sleep 0.05");\n  volatile long i = 0;\n  for (;;) i++;\n}\n`,
    }, cwd)
    for (const name of ['crash', 'loop']) expect(Bun.spawnSync(['cc', '-g', '-O0', '-o', name, `${name}.c`], { cwd }).exitCode).toBe(0)
    const { it } = await runAgents({ it: { cwd, steps: [
      debug('launch', { program: 'crash' }), debug('stop'),
      debug('launch', { program: 'loop', wait_seconds: 1 }), debug('variables'), debug('pause'), debug('continue', { wait_seconds: 1 }), debug('stop'),
    ] } })
    const results = it?.results ?? []
    expect(results[0]).toContain('Stopped (exception')
    expect(results[0]).toContain('crash.c:3')
    expect(results[2]).toBe('Running')
    expect(results[3]).toContain('use pause first')
    expect(results[4]).toContain('loop.c:6')
    expect(results[5]).toBe('Running')
    expect(results[6]).toContain('The program was stopped')
    const size = Bun.file(beat).size
    expect(size).toBeGreaterThan(0)
    await Bun.sleep(300)
    expect(Bun.file(beat).size).toBe(size)
  }, 60_000)
})
