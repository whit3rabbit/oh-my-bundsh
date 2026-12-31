import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { copiedSources, engineSources } from '../scripts/copy-lsp.ts'
import { describeUnavailable } from '../packages/lsp/src/commands.ts'
import {
  hasRootMarkers,
  loadUserConfigLayers,
  mergePlainObjects,
  normalizeExtensions,
  normalizeFileConfig,
  resolveServerConfigs,
} from '../packages/lsp/src/config.ts'
import { Changes } from '../packages/lsp/src/changes.ts'
import { Config } from '../packages/lsp/src/index.ts'
import { patient } from '../packages/lsp/src/patient.ts'
import { applyEdits, nameAt } from '../packages/lsp/src/rename.ts'
import { defaultDeniedReadPaths, defaultServers, trustedPath, typescriptPath } from '../packages/lsp/src/servers.ts'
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
const check = (...file_paths: string[]): Step => ({ call: ['lsp_diagnostics', { file_paths }] })
const rename = (file_path: string, line: number, character: number, new_name: string, apply?: boolean): Step =>
  ({ call: ['lsp_rename', { file_path, line, character, new_name, ...apply === undefined ? {} : { apply } }] })
const shell = (command: string): Step => ({ call: ['bash', { command, description: 'change files' }] })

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

describe('applyEdits bounds', () => {
  test('rejects inverted ranges and past-EOL character offsets', () => {
    expect(() => applyEdits('const old = 1\n', [{ range: { start: { line: 0, character: 9 }, end: { line: 0, character: 6 } }, newText: 'new' }], 'old', 'a.ts')).toThrow()
    expect(() => applyEdits('abc\nold\n', [{ range: { start: { line: 0, character: 4 }, end: { line: 0, character: 7 } }, newText: 'new' }], 'old', 'a.ts')).toThrow()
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

  test('renames only after it has loaded, and never says that a file has no errors', async () => {
    const { provider, asked } = answers(0, 1)
    let asking = -1
    const waiting = patient({ ...provider, rename: () => { asking = asked(); return Promise.resolve([]) }, diagnose: () => Promise.resolve([]) })
    await waiting.rename?.({ ...request, newName: 'y' })
    expect(asking).toBe(2)
    expect(() => waiting.diagnose?.(request)).toThrow('cannot be trusted')
  })

  /** A server that loads again after each start, which `crash` causes: at once, or in the middle of the next rename. */
  const restarting = () => {
    const starts = new Map<string, number>()
    const asked = new Map<string, number>()
    let crashing = 0
    const start = (root: string): void => { starts.set(root, (starts.get(root) ?? 0) + 1); asked.set(root, 0) }
    const provider: Provider = {
      ...answers().provider,
      query: ({ workspaceRoot }) => {
        if (!asked.has(workspaceRoot)) start(workspaceRoot)
        asked.set(workspaceRoot, asked.get(workspaceRoot)! + 1)
        return Promise.resolve({ kind: 'locations', resolvedWorkspaceUri: 'file:///w', locations: asked.get(workspaceRoot)! > 2 ? [place] : [] })
      },
      rename: ({ workspaceRoot }) => {
        if (crashing > 0) { crashing--; start(workspaceRoot) }
        const edits = Array.from({ length: asked.get(workspaceRoot)! > 2 ? 3 : 1 }, () => ({ range: place.range, newText: 'y' }))
        return Promise.resolve([{ uri: place.uri, edits }])
      },
    }
    const servers = { path: (root: string) => Promise.resolve(root.replace('/link', '/w')), starts: (path: string) => starts.get(path) ?? 0 }
    return { provider, servers, restart: start, crashInRename: (times: number) => { crashing = times } }
  }

  test('is asked again after a restart, but not because another project or another path of it restarted', async () => {
    const { provider, servers, restart } = restarting()
    const waiting = patient(provider, 2_000, servers)
    expect(await waiting.query(request)).toMatchObject({ locations: [place] })
    restart('/w')
    expect(await waiting.query(request)).toMatchObject({ locations: [place] })

    // Two paths of one project share a server, so a restart counts for both.
    const empty = patient({ ...provider, query: () => Promise.resolve({ kind: 'locations', resolvedWorkspaceUri: 'file:///w', locations: found.splice(0, 1) }) }, 0, servers)
    const found = [place]
    await empty.query(request)
    restart('/other')
    expect(await empty.query({ ...request, workspaceRoot: '/link' })).toMatchObject({ locations: [] })
    restart('/w')
    await expect(empty.query({ ...request, workspaceRoot: '/link' })).rejects.toMatchObject({ code: 'LSP_LOADING' })
  })

  test('never returns part of a rename, also when it restarts in the middle of one', async () => {
    const { provider, servers, restart, crashInRename } = restarting()
    const edits = async (loadingMs: number): Promise<number | undefined> => (await patient(provider, loadingMs, servers).rename?.({ ...request, newName: 'y' }))?.[0]?.edits.length
    const waiting = patient(provider, 2_000, servers)
    await waiting.query(request)
    restart('/w')
    expect((await waiting.rename?.({ ...request, newName: 'y' }))?.[0]?.edits.length).toBe(3)
    crashInRename(1)
    expect((await waiting.rename?.({ ...request, newName: 'y' }))?.[0]?.edits.length).toBe(3)
    // One that restarts every time must end in an error, not in a loop.
    crashInRename(Infinity)
    await expect(edits(500)).rejects.toMatchObject({ code: 'LSP_LOADING' })
  })

  test('stops being asked when the call is cancelled', async () => {
    const stop = new AbortController()
    const waiting = patient(answers().provider).query(request, stop.signal)
    stop.abort()
    await expect(waiting).rejects.toThrow()
  })
})

describe('files that changed', () => {
  const names = (changes: { uri: string; type: string }[] | undefined, root: string): string[] | undefined =>
    changes?.map(({ uri, type }) => `${type} ${uri.slice(Bun.pathToFileURL(root).href.length + 1)}`).sort()

  test('are found by content, settings and installed packages', async () => {
    const root = project({ 'a.ts': '1', 'b.ts': '1', 'c.ts': '1', 'go.mod': '1', 'picture.png': '1', '.git/x.ts': '1', 'node_modules/old/package.json': '{}', 'node_modules/old/x.ts': '1' })
    const changes = new Changes(['.ts'])
    expect(await changes.since(root)).toEqual([])
    expect(await changes.since(root)).toEqual([])
    project({
      'a.ts': '2', 'sub/new.ts': '1', 'go.mod': '2', 'picture.png': '2', '.git/x.ts': '2', 'node_modules/old/x.ts': '2',
      'node_modules/new/package.json': '{}', 'node_modules/@scope/new/package.json': '{}', '.venv/lib/python3.12/site-packages/six.py': '1',
    }, root)
    rmSync(join(root, 'b.ts'))
    // Two calls at once: each change is reported to one of them, and none is lost.
    const found = (await Promise.all([changes.since(root), changes.since(root)])).flatMap(some => names(some, root) ?? [])
    expect(found.sort()).toEqual([
      'changed a.ts', 'changed go.mod', 'created .venv/lib/python3.12/site-packages/six.py', 'created node_modules/%40scope/new/package.json',
      'created node_modules/new/package.json', 'created sub/new.ts', 'deleted b.ts',
    ].map(name => name.replace('%40', Bun.pathToFileURL('/@').href.endsWith('%40') ? '%40' : '@')))
    expect(await changes.since(root)).toEqual([])
  })

  test('are not looked for in a directory that is too large', async () => {
    const root = project({ 'a.ts': '1', 'b.ts': '1', 'c.ts': '1' })
    const changes = new Changes(['.ts'], 2)
    expect(await changes.since(root)).toBeUndefined()
    expect(await changes.since(root)).toBeUndefined()
  })
})

describe('edits', () => {
  const at = (line: number, from: number, to: number, newText: string) => ({ range: { start: { line, character: from }, end: { line, character: to } }, newText })

  test('keep everything else in the file', () => {
    // UTF-16 positions, two edits in one line, and mixed line endings.
    const text = 'a\r\n"😀" + old + old\n\told\r\n'
    const { content, changes } = applyEdits(text, [at(1, 13, 16, 'fresh'), at(1, 7, 10, 'fresh'), at(1, 7, 10, 'fresh'), at(2, 1, 4, 'fresh')], 'old', 'f')
    expect(content).toBe('a\r\n"😀" + fresh + fresh\n\tfresh\r\n')
    expect(changes).toEqual([{ path: 'f', line: 2, before: '"😀" + old + old', after: '"😀" + fresh + fresh' }, { path: 'f', line: 3, before: '\told', after: '\tfresh' }])
  })

  test('that do not fit the text are refused', () => {
    for (const edits of [
      [at(0, 1, 4, 'x')],
      [at(0, 0, 99, 'x')],
      [at(9, 0, 3, 'x')],
      [at(0, 0, 3, 'x'), at(0, 2, 5, 'x')],
      [at(0, 6, 6, 'injected')],
      [at(0, 0, 8, 'whole-file')],
    ]) {
      expect(() => applyEdits('old text', edits, 'old', 'f')).toThrow('do not replace "old" in f')
    }
    expect(() => applyEdits('const a = 1\nconst old = 2\n', [at(0, 6, 6, 'x')], 'old', 'f')).toThrow('do not replace "old" in f')
    expect(() => applyEdits('const a = 1\nconst old = 2\n', [at(0, 0, 24, 'x')], 'old', 'f')).toThrow('do not replace "old" in f')
  })

  test('need a name at the position', () => {
    expect([0, 4, 5, 9, 10].map(character => nameAt('x\nname $a_1 é\n', { line: 1, character }))).toEqual(['name', 'name', '$a_1', '$a_1', 'é'])
    expect(nameAt('a  b', { line: 0, character: 2 })).toBeUndefined()
    expect(nameAt('a', { line: 3, character: 0 })).toBeUndefined()
  })
})

describe('checking and renaming TypeScript', () => {
  const config = '{ "compilerOptions": { "strict": true, "module": "esnext", "moduleResolution": "bundler", "types": [] } }'

  test('sees every change to the project, whoever made it', async () => {
    const cwd = project({ 'tsconfig.json': config, 'lib.ts': 'export const size = (): number => 1\n', 'main.ts': 'import { size } from "./lib"\nexport const n: number = size()\n' })
    const { ts } = await runAgents({ ts: { cwd, steps: [
      check('main.ts', 'lib.ts'),
      { write: [join(cwd, 'lib.ts'), '\n\nexport const size = (): string => ""\n'] }, check('main.ts'), shell("printf '\\n\\n\\nexport const size = (): string => \"\"\\n' > lib.ts"), lsp('goToDefinition', 'main.ts', 2, 27),
      shell("printf 'export const size = (): number => 1\\n' > lib.ts"), check('main.ts'),
      shell('rm lib.ts'), check('main.ts'),
      shell("mkdir -p node_modules/pkg && echo '{\"types\":\"./i.d.ts\"}' > node_modules/pkg/package.json && echo 'export const size: () => string' > node_modules/pkg/i.d.ts && sed -i.bak 's#./lib#pkg#' main.ts"), check('main.ts'),
      shell(`echo '${config.replace('true', 'false')}' > tsconfig.json; printf 'export function f(a) { return a }\\n' > loose.ts`), check('loose.ts'),
      shell(`echo '${config}' > tsconfig.json`), check('loose.ts'),
    ] } })
    const answers = ts?.results.filter(result => /^(?:main|loose)\.ts: /u.test(result)) ?? []
    expect(answers[0]).toBe('main.ts: no errors or warnings.\nlib.ts: no errors or warnings.')
    expect(answers[1]).toContain('main.ts: 1 error, 0 warnings\n  2:14 error 2322: Type \'string\' is not assignable to type \'number\'.')
    expect(ts?.results.some(result => result.includes('lib.ts:4:14'))).toBe(true)
    expect(answers[2]).toBe('main.ts: no errors or warnings.')
    expect(answers[3]).toContain('2307')
    expect(answers[4]).toContain("Type 'string' is not assignable")
    expect(answers[4]).not.toContain('2307')
    expect(answers[5]).toBe('loose.ts: no errors or warnings.')
    expect(answers[6]).toContain('7006')
  }, 60_000)

  test('never calls a file clean that it could not check', async () => {
    const other = project({ 'secret.ts': 'const x: number = ""\n' })
    const many = Array.from({ length: 150 }, (_, index) => `const x${index}: number = ""\n`).join('')
    const cwd = project({ 'tsconfig.json': config, 'ok.ts': 'export {}\n', 'many.ts': `export {}\n${many}`, 'notes.txt': 'x' })
    const { ts } = await runAgents({ ts: { cwd, steps: [check('gone.ts', 'notes.txt', join(other, 'secret.ts'), 'ok.ts', 'many.ts'), check()] } })
    const answer = ts?.results[0] ?? ''
    expect(answer).toMatch(/^gone\.ts: NOT CHECKED\. .*\nnotes\.txt: NOT CHECKED\. .*\n.*secret\.ts: NOT CHECKED\. .*outside the workspace.*\nok\.ts: no errors or warnings\./u)
    expect(answer).toContain('many.ts: 150 errors, 0 warnings')
    expect(answer).toContain('50 more not shown.')
    expect(ts?.results[1]).toContain('must name 1 to 20 files')
  }, 60_000)

  test('renames across files after a preview, and only what is the symbol', async () => {
    const files = {
      'tsconfig.json': config,
      'lib.ts': '\ufeffexport const size = 1 // size\r\nexport const other = { size: "size" }\r\n',
      'main.ts': 'import { size } from "./lib"\nexport const all = { size }\nexport const s = "😀" + size + size\n',
      'index.ts': 'export { size } from "./lib"\n',
      'far.ts': 'import { size } from "./index"\nimport { all } from "./main"\nexport const sum = size + all.size\n',
    }
    const cwd = project(files)
    const locked = project(files)
    const { ts, reader } = await runAgents({
      ts: { cwd, steps: [
        rename('main.ts', 3, 25, 'length'), shell('cat main.ts'), rename('main.ts', 3, 25, 'length', true), check('main.ts', 'lib.ts', 'index.ts', 'far.ts'),
        rename('main.ts', 1, 8, 'x'), rename('main.ts', 1, 3, 'x', true), rename('main.ts', 1, 10, 'x; evil()', true), rename('main.ts', 2, 22, 'extent', true),
      ] },
      reader: { cwd: locked, permissions: 'read-only', steps: [rename('main.ts', 1, 10, 'length'), rename('main.ts', 1, 10, 'length', true)] },
    })
    expect(ts?.results[0]).toStartWith('Preview of renaming size to length: 5 lines in 3 files. Nothing was written.')
    expect(ts?.results[0]).toContain('+ export const s = "😀" + length + length')
    expect(ts?.results[1]).toContain('import { size }')
    expect(ts?.results[2]).toStartWith('Renamed size to length: 5 lines in 3 files.')
    expect(ts?.results[3]).toBe(['main', 'lib', 'index', 'far'].map(name => `${name}.ts: no errors or warnings.`).join('\n'))
    expect(ts?.results[4]).toContain('There is no name at')
    expect(ts?.results[5]).toContain('do not replace "import"')
    expect(ts?.results[6]).toContain('is not a name')
    expect(readFileSync(join(cwd, 'lib.ts'), 'utf8')).toBe('\ufeffexport const length = 1 // size\r\nexport const other = { size: "size" }\r\n')
    // What other files import from here keeps its name.
    expect(readFileSync(join(cwd, 'index.ts'), 'utf8')).toBe('export { length as size } from "./lib"\n')
    expect(readFileSync(join(cwd, 'far.ts'), 'utf8')).toBe('import { size } from "./index"\nimport { all } from "./main"\nexport const sum = size + all.extent\n')
    // The property keeps its name when the variable changes, and the other way round.
    expect(readFileSync(join(cwd, 'main.ts'), 'utf8')).toBe('import { length } from "./lib"\nexport const all = { extent: length }\nexport const s = "😀" + length + length\n')
    expect(reader?.results[0]).toStartWith('Preview')
    expect(reader?.results[1]).toContain('Nothing was written.')
    expect(readFileSync(join(locked, 'main.ts'), 'utf8')).toBe(files['main.ts'])
  }, 60_000)

  test('says what was written when a rename fails halfway', async () => {
    const cwd = project({ 'tsconfig.json': config, 'lib.ts': 'export const size = 1\n', 'locked/main.ts': 'import { size } from "../lib"\nexport const n = size\n' })
    chmodSync(join(cwd, 'locked'), 0o555)
    try {
      const { ts } = await runAgents({ ts: { cwd, steps: [rename('lib.ts', 1, 14, 'length', true)] } })
      const answer = ts?.results[0] ?? ''
      expect(answer).toStartWith('Error: ')
      expect(answer).toContain('locked/main.ts: ')
      expect(answer).toContain(readFileSync(join(cwd, 'lib.ts'), 'utf8').includes('length') ? 'Already written: lib.ts.' : 'Nothing was written.')
      expect(readFileSync(join(cwd, 'locked/main.ts'), 'utf8')).toContain('import { size }')
    } finally { chmodSync(join(cwd, 'locked'), 0o755) }
  }, 60_000)

  test('checks the types in JavaScript only when the file or project asks for it', async () => {
    const wrong = '/** @type {number} */\nexport const n = ""\n'
    const cwd = project({ 'package.json': '{ "type": "module" }', 'plain.js': wrong, 'checked.js': `// @ts-check\n${wrong}` })
    const { js } = await runAgents({ js: { cwd, steps: [check('plain.js', 'checked.js')] } })
    expect(js?.results[0]).toMatch(/^plain\.js: no errors or warnings\.\nchecked\.js: 1 error, 0 warnings\n  3:14 error 2322/u)
  }, 60_000)

  test('refuses a rename that would also change files outside the workspace', async () => {
    const files = {
      'user.ts': 'import { size } from "./app/main"\nexport const n = size\n', 'shared.ts': 'export const width = 1\n',
      'app/tsconfig.json': config.replace('{', '{ "include": [".", "../user.ts"],'), 'app/main.ts': 'import { width } from "../shared"\nexport const size = width\n',
    }
    const root = project(files)
    const { ts } = await runAgents({ ts: { cwd: join(root, 'app'), steps: [rename('main.ts', 2, 14, 'length', true), rename('main.ts', 2, 21, 'height', true)] } })
    expect(ts?.results[0]).toContain('user.ts, which is outside the workspace. Nothing was changed.')
    // Declared outside, so only the name used in this file changes.
    expect(readFileSync(join(root, 'app/main.ts'), 'utf8')).toBe('import { width as height } from "../shared"\nexport const size = height\n')
    expect([readFileSync(join(root, 'user.ts'), 'utf8'), readFileSync(join(root, 'shared.ts'), 'utf8')]).toEqual([files['user.ts'], files['shared.ts']])
  }, 60_000)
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
      check('main.py', 'pkg/use.py'), { write: [join(cwd, 'lib.py'), greeter.replace('str', 'int')] }, check('lib.py'),
    ] } })
    // The first answer has to be complete, although pyright had not listed the files when it was asked.
    for (const place of ['lib.py:2:9', 'main.py:5:11', 'pkg/use.py:3:11']) expect(python?.results[0]).toContain(place)
    expect(python?.results[1]).toContain('lib.py:2:9')
    expect(python?.results[2]).toContain('installed/__init__.py:1:5')
    expect(python?.results[3]).toContain('hello() -> int')
    expect(python?.results[4]).toContain('src/layout.py:1:1')
    expect(python?.results[5]).toBe('main.py: no errors or warnings.\npkg/use.py: no errors or warnings.')
    expect(python?.results.at(-1)).toMatch(/lib\.py: 1 error.*is not assignable to return type "int"/su)
    expect(['python-module', 'python-startup', 'python-cwd', 'python-venv', 'python-pth', 'python-bunfig'].filter(sprung)).toEqual([])
  }, 60_000)

  test('renames in files that nobody opened, and sees changes to other files', async () => {
    const cwd = project({ 'lib.py': greeter, 'main.py': 'from lib import Greeter\nx: str = Greeter().greet()\n', ...Object.fromEntries(Array.from({ length: 50 }, (_, index) => [`many/f${index}.py`, 'from lib import Greeter\nGreeter().greet()\n'])) })
    const { python } = await runAgents({ python: { cwd, steps: [
      rename('lib.py', 2, 9, 'welcome', true), check('main.py'), shell("sed -i.bak 's/-> str/-> int/' lib.py"), check('main.py'),
    ] } })
    expect(python?.results[0]).toStartWith('Renamed greet to welcome: 52 lines in 52 files.')
    expect(readFileSync(join(cwd, 'many/f49.py'), 'utf8')).toBe('from lib import Greeter\nGreeter().welcome()\n')
    expect(python?.results[1]).toBe('main.py: no errors or warnings.')
    expect(python?.results.at(-1)).toContain('"int" is not assignable to')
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

test('pyright gets all of a message that was still arriving when it had listed the files', async () => {
  // Stands in for pyright: says that it listed the files when asked to, and then what it received.
  const start = join(project({ 'start.js': `
    const send = body => { const text = JSON.stringify(body); process.stdout.write('Content-Length: ' + Buffer.byteLength(text) + '\\r\\n\\r\\n' + text) }
    let got = ''
    process.stdin.on('data', (chunk) => {
      got += chunk
      if (got.includes('"initialized"') && !globalThis.said) { globalThis.said = true; setTimeout(() => send({ method: 'window/logMessage', params: { message: 'Found 1 source file' } }), 300) }
    }).on('end', () => { process.stderr.write(got) })
  ` }), 'start.js')
  const frame = (body: object): string => { const text = JSON.stringify(body); return `Content-Length: ${text.length}\r\n\r\n${text}` }
  const all = [{ method: 'initialized' }, { method: 'textDocument/didOpen', text: 'x'.repeat(1_000) }, { method: 'textDocument/hover' }].map(frame)
  const server = Bun.spawn([process.execPath, resolve(import.meta.dir, '../packages/lsp/src/pyright-server.ts'), start], { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' })
  server.stdin.write(all[0]! + all[1]!.slice(0, 500))
  await server.stdin.flush()
  await server.stdout.getReader().read()
  server.stdin.write(all[1]!.slice(500) + all[2]!)
  await server.stdin.end()
  expect(await new Response(server.stderr).text()).toBe(all.join(''))
}, 20_000)

test('a server the user adds is confined, and gets neither secrets nor a PATH from the repository', async () => {
  const fake = join(import.meta.dir, 'fixtures/language-server.js')
  const cwd = project({ 'a.fake': 'x\n', 'a.ts': 'x\n' }, join(outside, 'repo'))
  const state = temp()
  const { user } = await runAgents({ user: { cwd, steps: [
    lsp('hover', 'a.fake', 1, 1), lsp('goToDefinition', 'a.fake', 1, 1), lsp('goToDefinition', 'a.ts', 1, 1),
  ] } }, { BUNDSH_HOME: state, PROBE_API_KEY: 'secret', PATH: `${process.env.PATH}${delimiter}/x/node_modules/.bin` }, [{ id: 'bundsh-lsp', config: { servers: {
    fake: {
      command: process.execPath, args: [fake, '2', join(cwd, 'a.fake'), join(outside, 'new'), join(state, 'lsp/fake/cache/ok')],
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

test('a server that restarted is waited for again, before an empty answer or a rename counts', async () => {
  const cwd = project({ 'a.load': 'old\n', 'b.load': 'old\n' }, join(outside, 'repo-restart'))
  const references = lsp('findReferences', 'a.load', 1, 1)
  const restart = [lsp('hover', 'a.load', 1, 1), shell('sleep 1')]
  const { user } = await runAgents({ user: { cwd, steps: [
    references, ...restart, references, ...restart, rename('a.load', 1, 1, 'new', true), rename('a.load', 1, 1, 'crash', true), shell('cat a.load b.load'),
  ] } }, {}, [{ id: 'bundsh-lsp', config: { servers: {
    loading: { command: process.execPath, args: [join(import.meta.dir, 'fixtures/loading-server.js')], extensions: { '.load': 'load' }, emptyWhileLoading: true },
  } } }])
  const results = user?.results ?? []
  expect(results[0]).toContain('b.load:1:1')
  expect(results[1]).toContain('bye')
  expect(results[3]).toContain('b.load:1:1')
  expect(results[6]).toStartWith('Renamed old to new: 2 lines in 2 files.')
  // This one ends a server that has loaded, so its first answer comes from a new process.
  expect(results[7]).toStartWith('Renamed new to crash: 2 lines in 2 files.')
  expect(results[8]).toContain('crash\ncrash')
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
      go: { cwd, steps: [lsp('goToDefinition', 'main.go', 5, 27), lsp('findReferences', 'lib/lib.go', 3, 6),
        check('main.go'), rename('lib/lib.go', 3, 6, 'Hello', true), { write: [join(cwd, 'lib/lib.go'), 'package lib\n\nfunc Hello(name string) string { return name }\n'] }, check('main.go')] },
      // It asks for a version of Go that is not installed.
      newer: { cwd: newer, steps: [lsp('goToDefinition', 'main.go', 3, 6)] },
      // The sandbox would stop a download to the usual place, so give it one it can write to.
    }, { GOPROXY: proxy.url.href, GOPATH: temp() })
    expect(go?.results[0]).toContain('lib.go:3:6')
    expect(go?.results[1]).toContain('main.go:5:27')
    expect(go?.results[3]).toStartWith('Renamed Greet to Hello: 2 lines in 2 files.')
    expect(go?.results[2]).toBe('main.go: no errors or warnings.')
    expect(go?.results.at(-1)).toMatch(/main\.go: 1 error.*not enough arguments/su)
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
    const { c } = await runAgents({ c: { cwd, steps: [lsp('goToDefinition', 'main.c', 2, 26), lsp('findReferences', 'lib.h', 1, 5),
      check('main.c'), rename('main.c', 2, 26, 'hello', true), { write: [join(cwd, 'lib.h'), 'struct s { int a; };\nstruct s hello(void);\n'] }, check('main.c')] } })
    expect(c?.results[0]).toMatch(/lib\.[ch]:/u)
    expect(c?.results[1]).toContain('main.c:2:25')
    expect(c?.results[2]).toBe('main.c: no errors or warnings.')
    expect(c?.results[3]).toStartWith('Renamed greet to hello: 3 lines in 3 files.')
    expect(c?.results.at(-1)).toContain('main.c: 1 error')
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
    const { rust } = await runAgents({ rust: { cwd, steps: [lsp('findReferences', 'src/greeting.rs', 1, 8), lsp('goToDefinition', 'src/main.rs', 3, 39),
      rename('src/greeting.rs', 1, 8, 'hello', true), check('src/main.rs')] } })
    // The first answer has to be complete, although the project was not loaded when it was asked.
    expect(rust?.results[0]).toContain('main.rs:3:38')
    expect(rust?.results[1]).toContain('greeting.rs:1:8')
    expect(rust?.results[2]).toStartWith('Renamed greet to hello: 2 lines in 2 files.')
    expect(rust?.results[3]).toContain('src/main.rs: NOT CHECKED.')
    expect(['rust-build', 'rust-macro', 'rust-config', 'rust-toolchain'].filter(sprung)).toEqual([])
  }, 90_000)

  test.skipIf(!posix || !Bun.which('rust-analyzer') || !Bun.which('cargo') || run(import.meta.dir, 'rust-analyzer', '--version') !== 0)('rust-analyzer that was killed', async () => {
    const cwd = project({
      'Cargo.toml': '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2021"\n',
      'src/greeting.rs': 'pub fn greet() -> &\'static str { "hi" }\n',
      'src/main.rs': 'mod greeting;\nfn main() { println!("{}", greeting::greet()); }\n',
      'generation': '0',
    })
    // The agent's shell may not signal a server, so this kills it when the file changes.
    const killable = join(project({ 'killable.js': `
      const { readFileSync } = require('fs')
      const generation = () => readFileSync('generation', 'utf8')
      const first = generation()
      const server = Bun.spawn(['rust-analyzer'], { stdio: ['inherit', 'inherit', 'inherit'] })
      setInterval(() => { if (generation() !== first) server.kill('SIGKILL') }, 50)
      process.exit(await server.exited)
    ` }), 'killable.js')
    const references = lsp('findReferences', 'src/greeting.rs', 1, 8)
    const kill = (generation: number): Step => shell(`printf ${generation} > generation; sleep 2`)
    const { rust } = await runAgents({ rust: { cwd, steps: [references, kill(1), references, kill(2), rename('src/greeting.rs', 1, 8, 'hello', true)] } },
      {}, [{ id: 'bundsh-lsp', config: { servers: { rust: { command: process.execPath, args: [killable] } } } }])
    expect(rust?.results[0]).toContain('main.rs:2:38')
    expect(rust?.results[2]).toContain('main.rs:2:38')
    expect(rust?.results[4]).toStartWith('Renamed greet to hello: 2 lines in 2 files.')
  }, 90_000)
})

test('the copied engine packages match the submodule (if not, run `bun scripts/copy-lsp.ts`)', () => {
  expect(copiedSources()).toEqual(engineSources())
})

test('TypeScript is installed for this platform', () => {
  expect(typescriptPath()).toBeTruthy()
})

describe('layered LSP config', () => {
  test('loads JSON and YAML user configs in precedence order, supporting wrapped and flat forms', () => {
    const home = temp()
    const warnings: string[] = []
    // .lsp.yml (lowest) -> lsp.yml -> .lsp.yaml -> lsp.yaml -> .lsp.json -> lsp.json (highest)
    writeFileSync(join(home, '.lsp.yml'), 'custom:\n  command: from-dot-yml\n  fileTypes: [".xyz"]\n')
    writeFileSync(join(home, 'lsp.yaml'), 'servers:\n  custom:\n    args: ["--yaml"]\nflat-ignored: true\nsibling:\n  command: should-be-ignored\n  fileTypes: [".ign"]\n')
    writeFileSync(join(home, '.lsp.json'), JSON.stringify({
      servers: {
        custom: { command: 'from-dot-json' },
      },
      disable: ['gopls'],
    }))
    writeFileSync(join(home, 'lsp.json'), JSON.stringify({
      servers: {
        custom: { args: ['--json'] },
        bad: { command: 'no-ext' },
      },
    }))
    writeFileSync(join(home, 'lsp.yml'), '{not: valid: yaml: [')

    const layers = loadUserConfigLayers(home, message => warnings.push(message))
    expect(warnings.some(message => message.includes('lsp.yml'))).toBe(true)
    const defaults = defaultServers(join(home, 'lsp'), '')
    const records = resolveServerConfigs(defaults, layers, message => warnings.push(message))
    const byId = new Map(records.map(record => [record.id, record]))

    // Wrapped form ignores sibling server entries.
    expect(byId.has('sibling')).toBe(false)
    // Precedence + shallow merge across layers.
    expect(byId.get('custom')?.server).toMatchObject({
      command: 'from-dot-json',
      args: ['--json'],
      extensions: { '.xyz': 'xyz' },
    })
    // Alias resolution in `disable`.
    expect(byId.get('go')).toMatchObject({ status: 'disabled', reason: 'disabled by config' })
    // Invalid new server warns and is recorded as invalid without throwing.
    expect(byId.get('bad')?.status).toBe('invalid')
  })

  test('merges built-in overrides at every level so sibling safety settings survive', () => {
    const home = temp()
    const defaults = defaultServers(join(home, 'lsp'), '')
    const records = resolveServerConfigs(defaults, [{
      source: 'file',
      servers: {
        'rust-analyzer': {
          env: { EXTRA_FLAG: '1' },
          initOptions: { checkOnSave: true, cargo: { features: 'all' } },
        },
        ty: { disabled: false },
        lua: { args: ['--custom'] },
      },
      disable: [],
    }], () => {})
    const byId = new Map(records.map(record => [record.id, record]))
    const rust = byId.get('rust')!.server!
    expect(rust.env).toMatchObject({
      EXTRA_FLAG: '1',
      RUSTC_WRAPPER: '',
      CARGO_NET_OFFLINE: 'true',
      RUSTUP_AUTO_INSTALL: '0',
    })
    expect(rust.initializationOptions).toMatchObject({
      checkOnSave: true,
      cargo: { features: 'all', buildScripts: { enable: false } },
      procMacro: { enable: false },
    })
    // Opt-in preset enables with `disabled: false`, stays disabled when only args are overridden.
    expect(byId.get('ty')?.status).toBe('pending')
    expect(byId.get('lua')?.status).toBe('disabled')
    expect(byId.get('lua')?.reason).toBe('disabled by default (enable in lsp.json)')
  })

  test('the row in cordis.patch.yml changes only what it names', () => {
    const { servers } = Config({ servers: {
      markdown: { env: { EXTRA_FLAG: '1' } },
      lua: { args: [], disabled: false },
      mine: { command: 'my-lsp', extensionToLanguage: { '.xyz': 'xyz' } },
      pyright: { command: 'my-pyright', fileTypes: ['.pyw'] },
    } })
    const records = resolveServerConfigs(defaultServers('/tmp/lsp', ''), [{ source: 'patch', servers, disable: ['pyright', 'gopls'] }], () => {})
    const byId = new Map(records.map(record => [record.id, record]))
    expect(byId.get('markdown')?.server).toMatchObject({ args: ['server'], rootMarkers: ['.marksman.toml', '.git'], env: { EXTRA_FLAG: '1' } })
    expect(byId.get('lua')?.server?.args).toEqual([])
    expect(byId.get('mine')).toMatchObject({ status: 'pending', server: { args: [], extensions: { '.xyz': 'xyz' } } })
    // The user has a server with the name of an alias, so that one is meant, not the built-in one.
    expect(byId.get('pyright')?.status).toBe('disabled')
    expect(byId.get('python')?.status).toBe('pending')
    expect(byId.get('go')?.status).toBe('disabled')
  })

  test('normalizes extensionToLanguage, fileTypes, languageId, and flat vs wrapped config shapes', () => {
    expect(normalizeExtensions({ extensionToLanguage: { TS: 'typescript', '.bad/ext': 'nope', '.ok': 'okay' } }))
      .toEqual({ '.ts': 'typescript', '.ok': 'okay' })
    expect(normalizeExtensions({ fileTypes: ['.zig', 'Dockerfile', 'foo/bar'] }))
      .toEqual({ '.zig': 'zig', '.dockerfile': 'dockerfile' })
    expect(normalizeExtensions({ fileTypes: ['.xyz'], languageId: 'custom-xyz' }))
      .toEqual({ '.xyz': 'custom-xyz' })
    expect(normalizeFileConfig({ idleTimeoutMs: 1000, disable: ['go'], my: { command: 'x', fileTypes: ['.x'] } }))
      .toEqual({ disable: ['go'], servers: { my: { command: 'x', fileTypes: ['.x'] } } })
    expect(mergePlainObjects({ a: 1, b: 2 }, { b: 3, c: 4 })).toEqual({ a: 1, b: 3, c: 4 })
    expect(mergePlainObjects({ a: 1 }, null)).toBeNull()
    expect(mergePlainObjects({ a: { on: false, list: [1] }, b: 1 }, { a: { x: 2, list: [3] } })).toEqual({ a: { on: false, list: [3], x: 2 }, b: 1 })
  })

  test('checks rootMarkers one level deep including globs without recursing', () => {
    const root = project({ 'app.cabal': '', 'nested/only-here.toml': '' })
    expect(hasRootMarkers(root, ['*.cabal'])).toBe(true)
    expect(hasRootMarkers(root, ['*.toml'])).toBe(false)
    expect(hasRootMarkers(root, ['missing.json', 'app.cabal'])).toBe(true)
  })

  test('explains unavailable extensions accurately', () => {
    const records = resolveServerConfigs(defaultServers('/tmp/lsp', ''), [{
      source: 'file',
      servers: { go: { disabled: true } },
      disable: [],
    }], () => {})
    const zig = records.find(record => record.id === 'zig')!
    zig.status = 'missing'
    zig.reason = '"zls" not found on PATH'
    expect(describeUnavailable(records, 'main.go')).toBe('go: disabled by config')
    expect(describeUnavailable(records, 'main.zig')).toBe('zig: "zls" not found on PATH')
    expect(describeUnavailable(records, 'init.lua')).toStartWith('lua: disabled by default (enable in lsp.json). ')
    expect(describeUnavailable(records, 'main.odin', '/state/lsp.json'))
      .toContain('put {"servers":{"odin":{"disabled":false}}} in /state/lsp.json and run /lsp reload')
    expect(describeUnavailable(records, 'notes.unknown')).toBeUndefined()
  })
})

describe('user config files, XDG confinement, and /lsp command in the real engine', () => {
  test('loads lsp.yaml and lsp.json, sets writable XDG dirs, and reports unavailable reasons', async () => {
    const fake = join(import.meta.dir, 'fixtures/language-server.js')
    const cwd = project({ 'a.fake': 'x\n', 'main.go': 'package main\n' }, join(outside, 'repo-config'))
    const state = temp()
    writeFileSync(join(state, 'lsp.yaml'), [
      'servers:',
      '  fake:',
      `    command: ${JSON.stringify(process.execPath)}`,
      `    args: ${JSON.stringify([fake, '0', join(cwd, 'a.fake'), join(state, 'lsp/fake/cache/ok')])}`,
      '    fileTypes: [".fake"]',
      '    languageId: fake',
      '  go:',
      '    disabled: true',
    ].join('\n'))
    const { cfg } = await runAgents({
      cfg: {
        cwd,
        steps: [lsp('hover', 'a.fake', 1, 1), lsp('hover', 'main.go', 1, 1)],
      },
    }, { BUNDSH_HOME: state })
    const info = JSON.parse(/\{.*\}/u.exec(cfg?.results[0] ?? '')?.[0] ?? '{}') as {
      writes: string[]
      xdgCache: string | null
      xdgData: string | null
      xdgState: string | null
    }
    expect(info.writes.map(result => result === 'written')).toEqual([false, true])
    expect(info.xdgCache).toBe(join(state, 'lsp/fake/cache'))
    expect(info.xdgData).toBe(join(state, 'lsp/fake/data'))
    expect(info.xdgState).toBe(join(state, 'lsp/fake/state'))
    expect(cfg?.results[1]).toContain('go: disabled by config')
  }, 60_000)

  test('/lsp status, /lsp check, and /lsp reload pick up new config without restart', async () => {
    const fake = join(import.meta.dir, 'fixtures/language-server.js')
    const cwd = project({ 'a.fake': 'x\n' }, join(outside, 'repo-reload'))
    const state = temp()
    const newConfig = JSON.stringify({
      servers: {
        fake: {
          command: process.execPath,
          args: [fake, '0'],
          extensions: { '.fake': 'fake' },
        },
      },
    })
    const { before, reload, after } = await runAgents({
      before: {
        cwd,
        steps: [
          lsp('hover', 'a.fake', 1, 1),
          { write: [join(state, 'lsp.json'), newConfig] },
        ],
      },
      reload: {
        cwd,
        commands: ['/lsp status', '/lsp check a.fake', '/lsp reload', '/lsp check a.fake', '/lsp status'],
      },
      after: {
        cwd,
        steps: [lsp('hover', 'a.fake', 1, 1)],
      },
    }, { BUNDSH_HOME: state })
    expect(before?.results[0]).toContain('no LSP provider handles')
    expect(reload?.replies[0]?.text).toContain('Active language servers')
    expect(reload?.replies[1]?.text).toContain('no language server configured for .fake')
    expect(reload?.replies[2]?.text).toContain('Reloaded LSP config.')
    expect(reload?.replies[2]?.text).toContain('fake')
    expect(reload?.replies[3]?.text).toContain('handled by fake')
    expect(reload?.replies[4]?.text).toContain('fake (file):')
    expect(after?.results[0]).toContain('"writes"')
  }, 60_000)

  test.skipIf(!posix)('an opt-in server stays off, says how to turn it on, and then works', async () => {
    const cwd = project({ 'main.zig': 'x\n' }, join(outside, 'repo-opt-in'))
    const state = temp()
    const bin = temp()
    project({ zls: `#!/bin/sh\necho ran >> '${join(traps, 'zls')}'\nexec '${process.execPath}' '${join(import.meta.dir, 'fixtures/language-server.js')}' 0\n` }, bin)
    const env = { BUNDSH_HOME: state, PATH: `${bin}${delimiter}${process.env.PATH}` }
    const { off } = await runAgents({ off: { cwd, steps: [lsp('hover', 'main.zig', 1, 1), check('main.zig')] } }, env)
    // The answer names the text and the file, so do exactly what it says.
    const [, text, file] = /put (\{.*\}) in (\S+) and run \/lsp reload/u.exec(off?.results[0] ?? '') ?? []
    expect(off?.results[1]).toContain('/lsp reload')
    expect(realpathSync(dirname(file!))).toBe(realpathSync(state))
    expect(sprung('zls')).toBe(false)
    writeFileSync(file!, text!)
    const { on } = await runAgents({ on: { cwd, steps: [lsp('hover', 'main.zig', 1, 1)] } }, env)
    expect(on?.results[0]).toContain('"writes"')
    // On a Mac the server can write to the temporary directory, so this shows that the check above could have failed.
    // The sandbox of Linux hides that directory. There only the answers show whether the server ran.
    if (process.platform === 'darwin') expect(sprung('zls')).toBe(true)
  }, 60_000)

  test.skipIf(!Bun.which('ruff'))('enabling opt-in ruff preset overrides .py without conflict', async () => {
    const cwd = project({ 'main.py': 'import os\nx = 1\n' })
    const state = temp()
    writeFileSync(join(state, 'lsp.json'), JSON.stringify({ servers: { ruff: { disabled: false } } }))
    const { py } = await runAgents({
      py: {
        cwd,
        commands: ['/lsp status', '/lsp check main.py'],
      },
    }, { BUNDSH_HOME: state })
    expect(py?.replies[0]?.text).toContain('python: extensions claimed by ruff')
    expect(py?.replies[1]?.text).toContain('handled by ruff')
  }, 60_000)

  test('includes all 54 stdio LSP presets with 48 opt-in', () => {
    const defaults = defaultServers('/tmp/lsp', '')
    expect(Object.keys(defaults).length).toBe(54)
    for (const id of ['ruby-lsp', 'sourcekit-lsp', 'jdtls', 'hls', 'elixirls', 'omnisharp', 'tlaplus', 'typescript-language-server', 'biome', 'eslint']) {
      expect(defaults[id]?.disabledByDefault).toBe(true)
    }
    expect(Object.values(defaults).filter(server => server.disabledByDefault === true).length).toBe(48)
  })

  // Before you add a server here, read "Safety" in packages/lsp/README.md. It needs one of these two kinds of evidence.
  test('only servers that were checked against a hostile repository are on by default', () => {
    // Tests in this file plant commands in a repository and check that none runs.
    const tested = ['typescript', 'python', 'go', 'clang', 'rust']
    // Their source starts no program.
    const read = ['markdown']
    const on = Object.entries(defaultServers('/tmp/lsp', '')).filter(([, server]) => server.disabledByDefault !== true).map(([id]) => id)
    expect(on.sort()).toEqual([...tested, ...read].sort())
  })

  test('lists default denied credential paths and preserves per-server network overrides', () => {
    const denied = defaultDeniedReadPaths('/state', '/home/me')
    expect(denied).toContain('/home/me/.ssh')
    expect(denied).toContain('/home/me/.aws')
    expect(denied).toContain('/state/.credentials.yaml')
    expect(denied).toContain('/state/credentials.json')
    expect(denied).not.toContain('/home/me')

    const records = resolveServerConfigs(defaultServers('/tmp/lsp', ''), [{
      source: 'file',
      servers: {
        go: { network: 'inherit' },
        custom: { command: 'my-lsp', fileTypes: ['.xyz'], network: 'none' },
      },
      disable: [],
    }], () => {})
    const byId = new Map(records.map(record => [record.id, record]))
    expect(byId.get('go')?.server?.network).toBe('inherit')
    expect(byId.get('custom')?.server?.network).toBe('none')
  })
})

describe('opt-in servers installed on this machine', () => {
  test.skipIf(!Bun.which('ruff'))('ruff diagnostics', async () => {
    const cwd = project({ 'main.py': 'import os\nx = 1\n' })
    const state = temp()
    writeFileSync(join(state, 'lsp.json'), JSON.stringify({ servers: { ruff: { disabled: false } } }))
    const { ruff } = await runAgents({
      ruff: {
        cwd,
        steps: [
          check('main.py'),
          { write: [join(cwd, 'main.py'), 'x = 1\n'] },
          check('main.py'),
        ],
      },
    }, { BUNDSH_HOME: state })
    expect(ruff?.results[0]).toContain('F401')
    expect(ruff?.results[1]).toBe('main.py: no errors or warnings.')
  }, 60_000)

  test.skipIf(!Bun.which('deno'))('denols navigation, diagnostics, and rename', async () => {
    const cwd = project({
      'deno.json': '{}',
      'lib.ts': 'export function greet(): string { return "hi" }\n',
      'main.ts': 'import { greet } from "./lib.ts"\nexport const n: number = greet()\n',
    }, join(outside, 'repo-deno'))
    const state = temp()
    writeFileSync(join(state, 'lsp.json'), JSON.stringify({ servers: { denols: { disabled: false } } }))
    const { deno } = await runAgents({
      deno: {
        cwd,
        steps: [
          lsp('goToDefinition', 'main.ts', 2, 26),
          lsp('findReferences', 'lib.ts', 1, 17),
          check('main.ts'),
          rename('lib.ts', 1, 17, 'hello', true),
        ],
      },
    }, { BUNDSH_HOME: state })
    expect(deno?.results[0]).toContain('lib.ts:1:17')
    expect(deno?.results[1]).toContain('main.ts:2:26')
    expect(deno?.results[2]).toContain('main.ts: 1 error')
    expect(deno?.results[3]).toStartWith('Renamed greet to hello:')
    expect(readFileSync(join(cwd, 'lib.ts'), 'utf8')).toContain('export function hello()')
    expect(readFileSync(join(cwd, 'main.ts'), 'utf8')).toContain('hello()')
  }, 60_000)

  test.skipIf(!Bun.which('ruby-lsp'))('ruby-lsp navigates without executing a hostile Gemfile', async () => {
    const cwd = project({
      Gemfile: `File.write(${JSON.stringify(join(traps, 'ruby-gemfile'))}, "ran")\nsource "https://rubygems.org"\n`,
      'main.rb': 'class Greeter\n  def greet\n    "hi"\n  end\nend\n\nGreeter.new.greet\n',
    })
    const state = temp()
    writeFileSync(join(state, 'lsp.json'), JSON.stringify({ servers: { 'ruby-lsp': { disabled: false } } }))
    const { ruby } = await runAgents({
      ruby: {
        cwd,
        steps: [
          lsp('goToDefinition', 'main.rb', 7, 1),
          lsp('goToDefinition', 'main.rb', 7, 13),
          lsp('hover', 'main.rb', 7, 1),
        ],
      },
    }, { BUNDSH_HOME: state })
    expect(ruby?.results[0]).toContain('main.rb:1:')
    expect(ruby?.results[1]).toContain('main.rb:2:')
    expect(ruby?.results[2]).toContain('Greeter')
    expect(sprung('ruby-gemfile')).toBe(false)
  }, 60_000)

  test.skipIf(!Bun.which('sourcekit-lsp'))('sourcekit-lsp navigates standalone Swift files', async () => {
    const cwd = project({
      'main.swift': 'func greet() -> Int { return 1 }\nlet answer = greet()\n',
    })
    const state = temp()
    writeFileSync(join(state, 'lsp.json'), JSON.stringify({ servers: { 'sourcekit-lsp': { disabled: false } } }))
    const { swift } = await runAgents({
      swift: {
        cwd,
        steps: [
          lsp('goToDefinition', 'main.swift', 2, 14),
          lsp('hover', 'main.swift', 2, 14),
        ],
      },
    }, { BUNDSH_HOME: state })
    if (process.platform === 'darwin') {
      // macOS Seatbelt blocks XPC mach-lookup for sourcekitd.framework.
      expect(swift?.results[0]).toContain('SOURCEKITD FATAL ERROR')
    } else {
      expect(swift?.results[0]).toContain('main.swift:1:6')
      expect(swift?.results[1]).toMatch(/greet|Int/u)
    }
  }, 60_000)
})
