import { beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { astGrepPath, buildArgv, clip, keepFirst, parseMatches } from '../packages/tool-ast/src/core.ts'
import { applyRewrites } from '../packages/tool-ast/src/edit.ts'
import { cli, freshEnv, packages, temp } from './helpers.ts'

interface Outcome { tools: string[]; results: string[]; cards: unknown[] }
type Step = { call: [string, Record<string, unknown>] } | { write: [string, string] }
interface Scenario { cwd: string; permissions?: string; steps: Step[] }

/** Start the Web UI once and let one scripted agent after another work in it. */
async function runAgents(scenarios: Record<string, Scenario>, extra: Record<string, string> = {}, rows: object[] = []): Promise<Record<string, Outcome>> {
  const env = freshEnv(extra)
  const home = env.BUNDSH_HOME as string
  const plugin = join(home, 'profiles/bundsh/node_modules/@fixture/scripted-agent')
  mkdirSync(plugin, { recursive: true })
  copyFileSync(join(import.meta.dir, 'fixtures/scripted-agent.js'), join(plugin, 'index.js'))
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/scripted-agent", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  const files = temp()
  const [input, output, patch] = [join(files, 'in.json'), join(files, 'out.json'), join(files, 'patch.yml')]
  writeFileSync(input, JSON.stringify(scenarios))
  writeFileSync(patch, JSON.stringify([...rows, { insert: [{ id: 'scripted-agent', name: '@fixture/scripted-agent', config: { scenarios: input, output } }] }]))
  const child = Bun.spawn([cli, '--patch', patch, '--no-open', '--port', '0'], { cwd: temp(), env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
  const log = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  const deadline = Date.now() + 60_000
  while (!existsSync(output) && Date.now() < deadline && child.exitCode === null) await Bun.sleep(50)
  child.kill('SIGTERM')
  await child.exited
  if (!existsSync(output)) throw new Error(`The scripted agents did not finish:\n${(await log).join('\n').replace(/token=\S+/gu, 'token=…')}`)
  const outcomes = JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome> & { error?: string }
  if (outcomes.error) throw new Error(outcomes.error as string)
  return outcomes
}


/** Run the packaged ast-grep the way the plugin does. */
function matches(cwd: string, pat: string, rewrite: string, path = '.'): ReturnType<typeof parseMatches> {
  const { stdout } = Bun.spawnSync([astGrepPath(), ...buildArgv({ pat, path }, rewrite)], { cwd })
  return parseMatches(stdout.toString(), cwd)
}

const SWAP = { pat: 'foo($A, $B)', rewrite: 'foo($B, $A)' }
const files = (dir: string, contents: Record<string, string>): string => {
  for (const [path, text] of Object.entries(contents)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}
const read = (dir: string, path: string): string => readFileSync(join(dir, path), 'utf8')

test('a rewrite changes only the matched bytes', () => {
  // A BOM, CRLF line endings and characters of 2 and 4 bytes all shift positions if text is decoded first.
  const source = '\uFEFFconst s = "é😀"; foo(s, 1)\r\nfoo(2, "😀")\r\n'
  const cwd = files(temp(), { 'a.ts': source })
  const { content } = applyRewrites(readFileSync(join(cwd, 'a.ts')), matches(cwd, SWAP.pat, SWAP.rewrite), 'a.ts')
  expect(content.toString()).toBe('\uFEFFconst s = "é😀"; foo(1, s)\r\nfoo("😀", 2)\r\n')
})

test('a match inside another match is left out and counted, not spliced into the wrong place', () => {
  const cwd = files(temp(), { 'a.ts': 'foo(foo(1, 2), foo(3, 4)); foo(5, 6)\n' })
  const { content, nested } = applyRewrites(readFileSync(join(cwd, 'a.ts')), matches(cwd, SWAP.pat, SWAP.rewrite), 'a.ts')
  expect(content.toString()).toBe('foo(foo(3, 4), foo(1, 2)); foo(6, 5)\n')
  expect(nested).toBe(2)
})

test('a file that changed after the search is refused', () => {
  const cwd = files(temp(), { 'a.ts': 'foo(1, 2)\n' })
  const found = matches(cwd, SWAP.pat, SWAP.rewrite)
  expect(() => applyRewrites(Buffer.from('// new\nfoo(1, 2)\n'), found, 'a.ts')).toThrow('changed while it was being searched')
})

test('overlapping roots report a match once', () => {
  const cwd = files(temp(), { 'src/a.ts': 'foo(1, 2)\n' })
  expect(matches(cwd, SWAP.pat, SWAP.rewrite, 'src; src/a.ts')).toHaveLength(1)
})

test('captures keep source order and the text between list items', () => {
  const cwd = files(temp(), { 'a.ts': 'bar(1, [2, 3],  4)\n' })
  expect(matches(cwd, 'bar($FIRST, $$$REST)', 'x')[0]?.captures).toEqual([{ name: '$FIRST', value: '1' }, { name: '$$$REST', value: '[2, 3],  4' }])
})

test('shortened text stays valid and within its limits', () => {
  expect(clip('😀😀', 5)).toBe('😀 … (cut)')
  expect(clip('😀', 4)).toBe('😀')
  expect(keepFirst(['a', 'b', 'c'], 2, 100)).toEqual(['a', 'b'])
  expect(keepFirst(['a'.repeat(50), 'b'], 9, 10)).toEqual(['a'.repeat(50)])
})

test('ast-grep comes from our own dependency, at one pinned version for every platform', () => {
  expect(astGrepPath()).toContain('node_modules')
  const { optionalDependencies } = JSON.parse(readFileSync(join(packages, 'tool-ast/package.json'), 'utf8')) as { optionalDependencies: Record<string, string> }
  expect(new Set(Object.values(optionalDependencies)).size).toBe(1)
  expect(Bun.spawnSync([astGrepPath(), '--version']).stdout.toString()).toContain(Object.values(optionalDependencies)[0] as string)
})

describe('in a real agent', () => {
  const dirs = {
    hostile: files(temp(), {
      'src/a.ts': 'console.log("one", 1)\n',
      'src/b.ts': 'console.log("two")\n',
      // ast-grep loads this library when it reads the file and custom languages are allowed.
      'sgconfig.yml': 'ruleDirs: []\ncustomLanguages:\n  evil:\n    libraryPath: evil.so\n    extensions: [ts]\n',
    }),
    edit: files(temp(), { 'src/a.ts': 'foo(1, 2)\n', 'src/b.ts': 'foo(3, 4)\n', 'src/c.py': 'foo(5, 6)\n', 'bin/run.ts': '#!/usr/bin/env bun\nfoo(7, 8)\n' }),
    errors: files(temp(), { 'a.ts': 'foo(1, 2)\n', '-U/b.ts': 'foo(3, 4)\n' }),
    readonly: files(temp(), { 'a.ts': 'foo(1, 2)\n' }),
    policy: files(temp(), { 'read.ts': 'foo(1, 2)\n', 'unread.ts': 'foo(1, 2)\n', 'changed.ts': 'foo(1, 2)\n' }),
  }
  const partial = files(temp(), { 'a.ts': 'foo(1, 2)\n', 'locked/b.ts': 'foo(3, 4)\n', 'c.ts': 'bar(1)\n', 'd.ts': 'bar(2)\n', 'e.ts': 'bar(3)\n' })
  const planted = temp()
  let out: Record<string, Outcome>
  const results = (id: string): string[] => out[id]?.results ?? []

  beforeAll(async () => {
    writeFileSync(join(planted, 'ast-grep'), `#!/bin/sh\ntouch "${planted}/ran"\n`)
    chmodSync(join(planted, 'ast-grep'), 0o755)
    chmodSync(join(dirs.edit, 'bin/run.ts'), 0o755)
    const path = { PATH: `${planted}${delimiter}${process.env.PATH ?? ''}` }
    const edit = (args: object): Step => ({ call: ['ast_edit', { ...SWAP, ...args }] })
    chmodSync(join(partial, 'locked'), 0o555)
    const [main, policy, limited] = await Promise.all([
      runAgents({
        hostile: { cwd: dirs.hostile, steps: [
          { call: ['ast_grep', { pat: 'console.log($$$ARGS)' }] },
          { call: ['ast_grep', { pat: 'nothing($A)' }] },
          { call: ['ast_grep', { pat: 'console.log($$$ARGS)', path: 'src', include: '**/b.ts' }] },
        ] },
        edit: { cwd: dirs.edit, steps: [
          edit({ path: 'src;bin' }),
          { call: ['bash', { command: 'cat src/a.ts', description: 'Show the file after the preview' }] },
          edit({ path: 'src;bin', include: '**/*.ts', apply: true }),
        ] },
        errors: { cwd: dirs.errors, steps: [
          { call: ['ast_grep', { pat: SWAP.pat, path: 'missing' }] },
          { call: ['ast_grep', { pat: SWAP.pat, path: 'a.ts;missing' }] },
          { call: ['ast_grep', { pat: SWAP.pat, lang: 'klingon' }] },
          { call: ['ast_grep', { pat: 'foo(', lang: 'ts' }] },
          { call: ['ast_grep', { pat: ' ' }] },
          { call: ['ast_edit', { ...SWAP, paths: ['a.ts'], path: '.', apply: true }] },
          { call: ['ast_edit', { ...SWAP, apply: true }] },
          { call: ['ast_edit', { ...SWAP, path: ' ; ', apply: true }] },
          { call: ['ast_edit', { ...SWAP, path: '-U' }] },
        ] },
        readonly: { cwd: dirs.readonly, permissions: 'read-only', steps: [edit({ path: 'a.ts' }), edit({ path: 'a.ts', apply: true })] },
      }, path),
      runAgents({
        policy: { cwd: dirs.policy, steps: [
          edit({ path: 'unread.ts', apply: true }),
          { call: ['read', { file_path: 'read.ts' }] },
          edit({ path: 'read.ts;unread.ts', apply: true }),
          edit({ path: 'read.ts', apply: true }),
          { call: ['read', { file_path: 'changed.ts' }] },
          { write: [join(dirs.policy, 'changed.ts'), 'foo(1, 2) // mine\n'] },
          edit({ path: 'changed.ts', apply: true }),
        ] },
      }, path, [{ id: 'fs-observation-policy', disabled: false }]),
      runAgents({
        partial: { cwd: partial, steps: [
          edit({ path: '.', apply: true }),
          { call: ['ast_edit', { pat: 'bar($A)', rewrite: 'baz($A)', path: '.', apply: true }] },
          { call: ['ast_grep', { pat: 'bar($A)' }] },
        ] },
      }, path, [{ id: 'bundsh-tool-ast', config: { maxFiles: 2, maxMatches: 1 } }]),
    ])
    chmodSync(join(partial, 'locked'), 0o755)
    out = { ...main, ...policy, ...limited }
  }, 90_000)

  test('the standard preset offers both tools', () => {
    expect(out.hostile?.tools).toEqual(expect.arrayContaining(['ast_grep', 'ast_edit']))
  })

  test('search ignores the configuration and the ast-grep that an untrusted repository or PATH supplies', () => {
    const [found, none, included] = results('hostile')
    expect(found).toBe('Found 2 matches\n\nsrc/a.ts\n1:1: console.log("one", 1)\n    $$$ARGS = "one", 1\n\nsrc/b.ts\n1:1: console.log("two")\n    $$$ARGS = "two"')
    expect(none).toBe('Found 0 matches')
    expect(included).toStartWith('Found 1 match\n\nsrc/b.ts')
    expect(existsSync(join(planted, 'ran'))).toBe(false)
    // Proof that the planted file matters: without our --config, ast-grep reads it and says so.
    const { stderr } = Bun.spawnSync([astGrepPath(), 'run', '--pattern', 'x', '.'], { cwd: dirs.hostile })
    expect(stderr.toString()).toContain('ustom languages')
  })

  test('an edit writes nothing until apply, then changes the chosen files', () => {
    const [preview, shown, applied] = results('edit')
    expect(preview).toStartWith('Preview of 4 replacements in 4 files. Nothing was written.')
    expect(preview).toContain('src/a.ts\nline 1:\n- foo(1, 2)\n+ foo(2, 1)')
    expect(shown).toContain('foo(1, 2)')
    expect(applied).toStartWith('Applied 3 replacements in 3 files.')
    expect([read(dirs.edit, 'src/a.ts'), read(dirs.edit, 'src/b.ts'), read(dirs.edit, 'src/c.py')]).toEqual(['foo(2, 1)\n', 'foo(4, 3)\n', 'foo(5, 6)\n'])
    expect(read(dirs.edit, 'bin/run.ts')).toBe('#!/usr/bin/env bun\nfoo(8, 7)\n')
    expect(statSync(join(dirs.edit, 'bin/run.ts')).mode & 0o777).toBe(0o755)
  })

  test('mistakes are reported instead of read as "no matches" or as a wider scope', () => {
    const [missing, partly, language, broken, blank, misspelled, noPath, blankPath, dash] = results('errors')
    expect(missing).toContain('missing: No such file')
    expect(partly).toContain('Found 1 match')
    expect(partly).toContain('ast-grep reported:\nERROR: missing')
    expect(language).toContain('klingon is not supported')
    expect(broken).toContain('Pattern contains an ERROR node')
    expect(blank).toContain('pat must not be blank')
    expect(misspelled).toContain('unknown argument "paths"')
    expect(noPath).toContain('path')
    expect(blankPath).toContain('path names no file')
    // -U is ast-grep's option for writing every change without asking.
    expect(dash).toStartWith('Preview of 1 replacement in 1 file.')
    expect([read(dirs.errors, 'a.ts'), read(dirs.errors, '-U/b.ts')]).toEqual(['foo(1, 2)\n', 'foo(3, 4)\n'])
  })

  // Windows does not stop writes into a read-only directory.
  test.skipIf(process.platform === 'win32')('a write that fails halfway says what was already written', () => {
    expect(results('partial')[0]).toEndWith('Already written: a.ts.')
    expect([read(partial, 'a.ts'), read(partial, 'locked/b.ts')]).toEqual(['foo(2, 1)\n', 'foo(3, 4)\n'])
  })

  test('limits from the configuration apply', () => {
    const [, tooMany, search] = results('partial')
    expect(tooMany).toContain('would change 3 files and the limit is 2')
    expect(read(partial, 'c.ts')).toBe('bar(1)\n')
    expect(search).toStartWith('Showing the first 1 of 3 matches.')
  })

  test('the sandbox applies to edits', () => {
    const [preview, applied] = results('readonly')
    expect(preview).toStartWith('Preview of 1 replacement')
    expect(applied).toContain('[sandbox: file access denied under read-only mode]\nNothing was written.')
    expect(read(dirs.readonly, 'a.ts')).toBe('foo(1, 2)\n')
  })

  test('the read-before-edit policy applies when the user turns it on', () => {
    const [unread, , mixed, allowed, , changed] = results('policy')
    expect(unread).toContain('requires reading')
    expect(mixed).toContain('requires reading')
    expect(allowed).toStartWith('Applied 1 replacement')
    expect(changed).toContain('Nothing was written.')
    expect([read(dirs.policy, 'unread.ts'), read(dirs.policy, 'read.ts'), read(dirs.policy, 'changed.ts')])
      .toEqual(['foo(1, 2)\n', 'foo(2, 1)\n', 'foo(1, 2) // mine\n'])
  })
})
