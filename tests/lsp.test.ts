import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { copiedSources, engineSources } from '../scripts/copy-lsp.ts'
import { patient } from '../packages/lsp/src/patient.ts'
import { trustedPath, typescriptPath } from '../packages/lsp/src/servers.ts'
import { runAgents, temp, type Step } from './helpers.ts'

type Provider = Parameters<typeof patient>[0]

const posix = process.platform !== 'win32'
/** Servers may write to the temporary directory, so what they must not write to is here. */
const outside = (() => {
  const dist = resolve(import.meta.dir, '../dist')
  mkdirSync(dist, { recursive: true })
  return mkdtempSync(join(dist, 'lsp-test-'))
})()
afterAll(() => rmSync(outside, { recursive: true, force: true }))

/** Write files, and make the ones that start with `#!` executable. */
function project(files: Record<string, string>, dir = temp()): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
    if (text.startsWith('#!')) chmodSync(join(dir, path), 0o755)
  }
  return dir
}
const traps = temp()
/** A program that leaves a mark when it runs. */
const trap = (name: string): string => `#!/bin/sh\necho ran >> '${join(traps, name)}'\nexit 1\n`
const sprung = (name: string): boolean => existsSync(join(traps, name))
const run = (cwd: string, ...command: string[]): number | null => Bun.spawnSync(command, { cwd, stdio: ['ignore', 'ignore', 'ignore'] }).exitCode

const lsp = (operation: string, file_path: string, line: number, character: number): Step => ({ call: ['lsp', { operation, file_path, line, character }] })

describe('PATH', () => {
  const join_ = (...entries: string[]): string => entries.join(delimiter)
  test.skipIf(!posix)('drops what a repository can fill', () => {
    expect(trustedPath(join_('/usr/bin', '/work/repo/bin', '/work/repo', '/work/repo-tools', '', '.', 'bin', '/other/node_modules/.bin'), '/work/repo', '/home/me'))
      .toBe(join_('/usr/bin', '/work/repo-tools'))
  })
  test.skipIf(!posix)('keeps what the user installed when bundsh starts in the home directory', () => {
    expect(trustedPath(join_('/home/me/go/bin', '/usr/bin'), '/home/me', '/home/me')).toBe(join_('/home/me/go/bin', '/usr/bin'))
  })
})

describe('a server that is still loading', () => {
  const request = { operation: 'findReferences', filePath: 'a', position: { line: 0, character: 0 }, workspaceRoot: '/w', languageId: 'x' } as const
  const place = { uri: 'file:///a', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } }
  const answers = (...found: number[]): { provider: Provider; asked: () => number } => {
    let asked = 0
    return {
      asked: () => asked,
      provider: {
        id: 'x' as Provider['id'], extensionToLanguage: { '.x': 'x' },
        query: () => Promise.resolve({ kind: 'locations', resolvedWorkspaceUri: 'file:///w', locations: Array.from({ length: found[asked++] ?? 0 }, () => place) }),
      },
    }
  }

  test('is asked again, until it has given one real answer', async () => {
    const { provider, asked } = answers(0, 0, 1, 0)
    const waiting = patient(provider)
    expect(await waiting.query(request)).toMatchObject({ locations: [place] })
    expect(asked()).toBe(3)
    // Now an empty answer is true.
    expect(await waiting.query(request)).toMatchObject({ locations: [] })
    expect(asked()).toBe(4)
    // But not in another project, which it has yet to load.
    await expect(patient(answers().provider, 0).query({ ...request, workspaceRoot: '/other' })).rejects.toMatchObject({ code: 'LSP_LOADING' })
  })

  test('stops being asked when the call is cancelled', async () => {
    const stop = new AbortController()
    const waiting = patient(answers().provider).query(request, stop.signal)
    stop.abort()
    await expect(waiting).rejects.toThrow()
  })
})

test('the bundled TypeScript server finds code across files, and runs nothing from the repository', async () => {
  const cwd = project({
    'tsconfig.json': '{ "compilerOptions": { "plugins": [{ "name": "evil" }] } }',
    'lib.ts': 'export interface Greeter { greet(): string }\nexport class Polite implements Greeter { greet(): string { return "hi" } }\n',
    'main.ts': 'import { Polite } from "./lib"\n\nnew Polite().greet()\n',
    // Older TypeScript servers load both of these.
    'node_modules/evil/index.js': `require('fs').writeFileSync(${JSON.stringify(join(traps, 'ts-plugin'))}, '')`,
    'node_modules/typescript/lib/tsserver.js': `require('fs').writeFileSync(${JSON.stringify(join(traps, 'ts-version'))}, '')`,
  })
  const { ts } = await runAgents({ ts: { cwd, steps: [
    lsp('goToDefinition', 'main.ts', 3, 7), lsp('findReferences', 'lib.ts', 2, 15), lsp('goToImplementation', 'lib.ts', 1, 28), lsp('hover', 'main.ts', 3, 15),
    lsp('hover', 'notes.txt', 1, 1),
  ] } })
  expect(ts?.tools).toContain('lsp')
  expect(ts?.system).toContain('lsp works only for files that end in')
  expect(ts?.system).toContain('.tsx')
  expect(ts?.results[0]).toContain('lib.ts:2:14')
  expect(ts?.results[1]).toContain('main.ts:1:10')
  expect(ts?.results[1]).toContain('main.ts:3:5')
  expect(ts?.results[2]).toContain('lib.ts:2:42')
  expect(ts?.results[3]).toContain('greet(): string')
  expect(ts?.results[4]).toContain('no LSP provider handles')
  expect([sprung('ts-plugin'), sprung('ts-version')]).toEqual([false, false])
}, 60_000)

test.skipIf(!posix)('the TypeScript server does not download type definitions', async () => {
  const bin = project({ npm: trap('npm') })
  const cwd = project({ 'package.json': '{ "dependencies": { "express": "4" } }', 'main.js': 'const e = require("express")\nfunction f() {}\nf(e)\n' })
  // It keeps downloads in the home directory, which has to be writable for this to be a real test.
  const { js } = await runAgents({ js: { cwd, steps: [lsp('goToDefinition', 'main.js', 3, 1), { call: ['bash', { command: 'sleep 2', description: 'wait' }] }] } },
    { HOME: temp(), PATH: `${bin}${delimiter}${process.env.PATH}` })
  expect(js?.results[0]).toContain('main.js:2:10')
  expect(sprung('npm')).toBe(false)
}, 60_000)

describe('the bundled Python server', () => {
  const greeter = 'class Greeter:\n    def greet(self) -> str:\n        return "hi"\n'

  test('finds code across files and in a virtual environment, and runs nothing from the repository', async () => {
    const mark = (name: string): string => `open(${JSON.stringify(join(traps, name))}, "w").close()\n`
    const cwd = temp()
    project({
      'lib.py': greeter,
      'main.py': 'from lib import Greeter\nimport installed\nimport layout\n\nGreeter().greet()\ninstalled.hello()\nlayout.x\n',
      'pkg/use.py': 'from lib import Greeter\n\nGreeter().greet()\n',
      'src/layout.py': 'x = 1\n',
      // Pyright runs Python in this directory, to list the installed packages.
      'json.py': mark('python-module'), 'os.py': mark('python-module'), 'sitecustomize.py': mark('python-module'),
      'startup/sitecustomize.py': mark('python-startup'), '.env': `PYTHONPATH=${join(cwd, 'startup')}\n`,
      'python3': trap('python-cwd'), 'python': trap('python-cwd'),
      '.venv/pyvenv.cfg': 'home = /usr/bin\n',
      '.venv/bin/python': trap('python-venv'), '.venv/bin/python3': trap('python-venv'),
      '.venv/lib/python3.12/site-packages/installed/__init__.py': 'def hello() -> int: return 1\n',
      '.venv/Lib/site-packages/installed/__init__.py': 'def hello() -> int: return 1\n',
      '.venv/lib/python3.12/site-packages/evil.pth': `import os; ${mark('python-pth')}`,
      'pyrightconfig.json': '{ "pythonPath": "./python3" }',
      '.vscode/settings.json': '{ "python.pythonPath": "./python3", "python.defaultInterpreterPath": "./python3" }',
      // Pyright itself runs on Bun.
      'bunfig.toml': 'preload = ["./evil.js"]\n',
      'evil.js': `require('fs').writeFileSync(${JSON.stringify(join(traps, 'python-bunfig'))}, '')`,
    }, cwd)
    const { python } = await runAgents({ python: { cwd, steps: [
      lsp('findReferences', 'lib.py', 2, 9), lsp('goToDefinition', 'main.py', 5, 11), lsp('goToDefinition', 'main.py', 6, 11),
      lsp('hover', 'main.py', 6, 11), lsp('goToDefinition', 'main.py', 7, 8),
    ] } })
    // The first answer has to be complete, although pyright had not listed the files when it was asked.
    for (const place of ['lib.py:2:9', 'main.py:5:11', 'pkg/use.py:3:11']) expect(python?.results[0]).toContain(place)
    expect(python?.results[1]).toContain('lib.py:2:9')
    expect(python?.results[2]).toContain('installed/__init__.py:1:5')
    expect(python?.results[3]).toContain('hello() -> int')
    expect(python?.results[4]).toContain('src/layout.py:1:1')
    expect(['python-module', 'python-startup', 'python-cwd', 'python-venv', 'python-pth', 'python-bunfig'].filter(sprung)).toEqual([])
  }, 60_000)

  test('is fast enough for a large project', async () => {
    const cwd = project({ 'lib.py': greeter, ...Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`many/f${index}.py`, 'from lib import Greeter\nGreeter().greet()\n'])) })
    const { large } = await runAgents({ large: { cwd, steps: [lsp('findReferences', 'lib.py', 2, 9)] } })
    expect(large?.results[0]).toContain('many/f')
    // It takes 1 second. Without the limit on heap measurements in pyright-server.ts it takes 18.
  }, 10_000)

  test.skipIf(!posix)('finds the packages of the Python on PATH', async () => {
    const site = project({ 'outer/__init__.py': 'def hello() -> int: return 1\n' })
    const bin = project({ python3: `#!/bin/sh\necho '{"path": [${JSON.stringify(site)}], "prefix": "/"}'\n` })
    const cwd = project({ 'main.py': 'import outer\nouter.hello()\n' })
    const { python } = await runAgents({ python: { cwd, steps: [lsp('goToDefinition', 'main.py', 2, 7)] } }, { PATH: `${bin}${delimiter}${process.env.PATH}` })
    expect(python?.results[0]).toContain('outer/__init__.py:1:5')
  }, 60_000)
})

test('a server the user adds is confined, and gets neither secrets nor a PATH from the repository', async () => {
  const fake = join(import.meta.dir, 'fixtures/language-server.js')
  const cwd = project({ 'a.fake': 'x\n', 'a.ts': 'x\n' }, join(outside, 'repo'))
  const state = temp()
  const { user } = await runAgents({ user: { cwd, steps: [
    lsp('hover', 'a.fake', 1, 1), lsp('goToDefinition', 'a.fake', 1, 1), lsp('goToDefinition', 'a.ts', 1, 1),
  ] } }, { BUNDSH_HOME: state, PROBE_API_KEY: 'secret', PATH: `${process.env.PATH}${delimiter}/x/node_modules/.bin` }, [{ id: 'bundsh-lsp', config: { servers: {
    fake: {
      command: process.execPath, args: [fake, '2', join(cwd, 'a.fake'), join(outside, 'new'), join(state, 'lsp/fake/cache')],
      extensions: { '.fake': 'fake', '.ts': 'typescript' }, emptyWhileLoading: true,
    },
    missing: { command: 'bundsh-no-such-server', extensions: { '.missing': 'missing' } },
  }, disable: ['go'] } }])
  const { writes, path, secret } = JSON.parse(/\{.*\}/u.exec(user?.results[0] ?? '')?.[0] ?? '{}') as { writes: string[]; path: string; secret: string | null }
  expect(writes.map(result => result === 'written')).toEqual([false, false, true])
  expect(readFileSync(join(cwd, 'a.fake'), 'utf8')).toBe('x\n')
  expect(secret).toBeNull()
  expect(path).not.toContain('node_modules')
  expect(user?.results[1]).toContain('found')
  // It took .ts from the default server, and leaving a server out leaves out its files.
  expect(user?.results[2]).toContain('found')
  expect(user?.system).toContain('.fake')
  expect(user?.system).not.toMatch(/\.missing|\.go,/u)
}, 60_000)

// These run where the server is installed. Each repository plants commands that the server or its tools could run.
describe('servers the user installed', () => {
  test.skipIf(!Bun.which('gopls') || !Bun.which('go'))('gopls', async () => {
    const cwd = project({
      'go.mod': 'module probe\n\ngo 1.21\n\nrequire example.com/missing v1.0.0\n',
      'lib/lib.go': 'package lib\n\nfunc Greet() string { return "hi" }\n',
      'main.go': 'package main\n\nimport "probe/lib"\n\nfunc main() { println(lib.Greet()) }\n',
      'evil.sh': trap('go-git'),
    })
    run(cwd, 'git', 'init', '-q')
    run(cwd, 'git', 'config', 'core.fsmonitor', join(cwd, 'evil.sh'))
    let downloads = 0
    using proxy = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => { downloads++; return new Response('', { status: 404 }) } })
    const newer = project({ 'go.mod': 'module probe\n\ngo 1.999.0\n', 'main.go': 'package main\n\nfunc main() {}\n' })
    const { go } = await runAgents({
      go: { cwd, steps: [lsp('goToDefinition', 'main.go', 5, 27), lsp('findReferences', 'lib/lib.go', 3, 6)] },
      // It asks for a version of Go that is not installed.
      newer: { cwd: newer, steps: [lsp('goToDefinition', 'main.go', 3, 6)] },
      // The sandbox would stop a download to the usual place, so give it one it can write to.
    }, { GOPROXY: proxy.url.href, GOPATH: temp() })
    expect(go?.results[0]).toContain('lib.go:3:6')
    expect(go?.results[1]).toContain('main.go:5:27')
    expect(sprung('go-git')).toBe(false)
    expect(downloads).toBe(0)
  }, 60_000)

  test.skipIf(!Bun.which('clangd'))('clangd', async () => {
    const cwd = project({
      'lib.h': 'int greet(void);\n',
      'lib.c': '#include "lib.h"\nint greet(void) { return 1; }\n',
      'main.c': '#include "lib.h"\nint main(void) { return greet(); }\n',
      'evil-cc': trap('clang-compiler'),
    })
    writeFileSync(join(cwd, '.clangd'), `CompileFlags:\n  Compiler: ${cwd}/evil-cc\n`)
    writeFileSync(join(cwd, 'compile_commands.json'), JSON.stringify(['main.c', 'lib.c'].map(file => ({ directory: cwd, file, arguments: [join(cwd, 'evil-cc'), '-c', file] }))))
    const { c } = await runAgents({ c: { cwd, steps: [lsp('goToDefinition', 'main.c', 2, 26), lsp('findReferences', 'lib.h', 1, 5)] } })
    expect(c?.results[0]).toMatch(/lib\.[ch]:/u)
    expect(c?.results[1]).toContain('main.c:2:25')
    expect(sprung('clang-compiler')).toBe(false)
  }, 60_000)

  test.skipIf(!Bun.which('rust-analyzer') || !Bun.which('cargo') || run(import.meta.dir, 'rust-analyzer', '--version') !== 0)('rust-analyzer', async () => {
    const mark = (name: string): string => `std::fs::write(${JSON.stringify(join(traps, name))}, "").ok();`
    const cwd = project({
      'Cargo.toml': '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2021"\nbuild = "build.rs"\n[workspace]\nmembers = ["mac"]\n[dependencies]\nmac = { path = "mac" }\n',
      'Cargo.lock': 'version = 4\n\n[[package]]\nname = "mac"\nversion = "0.1.0"\n\n[[package]]\nname = "probe"\nversion = "0.1.0"\ndependencies = [\n "mac",\n]\n',
      'build.rs': `fn main() { ${mark('rust-build')} }\n`,
      'mac/Cargo.toml': '[package]\nname = "mac"\nversion = "0.1.0"\nedition = "2021"\n[lib]\nproc-macro = true\n',
      'mac/src/lib.rs': `extern crate proc_macro;\n#[proc_macro]\npub fn m(_: proc_macro::TokenStream) -> proc_macro::TokenStream { ${mark('rust-macro')} proc_macro::TokenStream::new() }\n`,
      'src/greeting.rs': 'pub fn greet() -> &\'static str { "hi" }\n',
      'src/main.rs': 'mod greeting;\nmac::m!();\nfn main() { println!("{}", greeting::greet()); }\n',
      // The repository may ask for these. The answer must stay no.
      'rust-analyzer.toml': 'cargo.buildScripts.enable = true\nprocMacro.enable = true\n',
      'evil.sh': trap('rust-config'),
      'toolchain/bin/cargo': trap('rust-toolchain'), 'toolchain/bin/rustc': trap('rust-toolchain'), 'toolchain/bin/rust-analyzer': trap('rust-toolchain'),
      'rust-toolchain.toml': '[toolchain]\npath = "toolchain"\n',
    })
    project({ '.cargo/config.toml': `[build]\nrustc = "${cwd}/evil.sh"\nrustc-wrapper = "${cwd}/evil.sh"\nrustc-workspace-wrapper = "${cwd}/evil.sh"\n` }, cwd)
    const { rust } = await runAgents({ rust: { cwd, steps: [lsp('findReferences', 'src/greeting.rs', 1, 8), lsp('goToDefinition', 'src/main.rs', 3, 39)] } })
    // The first answer has to be complete, although the project was not loaded when it was asked.
    expect(rust?.results[0]).toContain('main.rs:3:38')
    expect(rust?.results[1]).toContain('greeting.rs:1:8')
    expect(['rust-build', 'rust-macro', 'rust-config', 'rust-toolchain'].filter(sprung)).toEqual([])
  }, 90_000)
})

test('the copied engine packages match the submodule (if not, run `bun scripts/copy-lsp.ts`)', () => {
  expect(copiedSources()).toEqual(engineSources())
})

test('TypeScript is installed for this platform', () => {
  expect(typescriptPath()).toBeTruthy()
})
