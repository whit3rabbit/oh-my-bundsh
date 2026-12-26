import { expect, test } from 'bun:test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runAgents, temp, type Step } from './helpers.ts'

const read = (file_path: string): Step => ({ call: ['read', { file_path }] })
const write = (file_path: string, content: string): Step => ({ call: ['write', { file_path, content }] })
const edit = (file_path: string, old_string: string, new_string: string): Step => ({ call: ['edit', { file_path, old_string, new_string }] })
const bash = (command: string): Step => ({ call: ['bash', { command, description: 'Test' }] })
const swap = (path: string, apply?: boolean): Step => ({ call: ['ast_edit', { pat: 'foo($A, $B)', rewrite: 'foo($B, $A)', path, ...apply ? { apply } : {} }] })
const rename = (apply?: boolean): Step => ({ call: ['lsp_rename', { file_path: 'lib.ts', line: 1, character: 14, new_name: 'length', ...apply ? { apply } : {} }] })

function project(files: Record<string, string>): { cwd: string; text: (name: string) => string } {
  const cwd = temp()
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text)
  return { cwd, text: name => readFileSync(join(cwd, name), 'utf8') }
}
const UNREAD = 'has not been read'
const CHANGED = 're-read the file'

test('write and edit need a read, and another one after the file changed', async () => {
  const { cwd, text } = project({ 'a.txt': 'one\n', 'b.txt': 'one\n', 'c.txt': 'one\n' })
  const { agent } = await runAgents({ agent: { cwd, steps: [
    write('a.txt', 'lost\n'), edit('b.txt', 'one', 'lost'),
    read('a.txt'), write('a.txt', 'two\n'),
    read('b.txt'), edit('b.txt', 'one', 'two'),
    // Its own edit does not count as a change, but a command does.
    edit('b.txt', 'two', 'three'), bash('echo more >> b.txt'), edit('b.txt', 'three', 'lost'), write('b.txt', 'lost\n'),
    read('b.txt'), edit('b.txt', 'three', 'four'),
    write('new.txt', 'new\n'),
    { call: ['apply_patch', { input: '*** Begin Patch\n*** Update File: c.txt\n@@\n-one\n+lost\n*** End Patch' }] },
  ] } })
  const results = agent?.results ?? []
  expect(results).toHaveLength(14)
  for (const refused of [0, 1, 13]) expect(results[refused]).toContain(UNREAD)
  for (const refused of [8, 9]) expect(results[refused]).toContain(CHANGED)
  for (const allowed of [3, 5, 6, 11, 12]) expect(results[allowed]).not.toContain('Error')
  expect([text('a.txt'), text('b.txt'), text('new.txt'), text('c.txt')]).toEqual(['two\n', 'four\nmore\n', 'new\n', 'one\n'])
}, 60_000)

test('ast_edit and lsp_rename read for themselves, and a preview counts for nothing', async () => {
  const code = { 'a.ts': 'foo(1, 2)\n', 'b.ts': 'foo(3, 4)\n' }
  const symbols = { 'package.json': '{}', 'tsconfig.json': '{}', 'lib.ts': 'export const size = 1\n', 'main.ts': 'import { size } from "./lib"\nexport const n = size\n' }
  const [ast, lsp] = [project(code), project(symbols)]
  const outcomes = await runAgents({
    ast: { cwd: ast.cwd, steps: [swap('.'), edit('a.ts', 'foo', 'lost'), swap('.', true), edit('a.ts', 'foo', 'bar')] },
    lsp: { cwd: lsp.cwd, steps: [rename(), edit('main.ts', 'size', 'lost'), rename(true), edit('main.ts', 'const n', 'const m')] },
  })
  for (const id of ['ast', 'lsp']) {
    const [preview, unread, applied, after] = outcomes[id]?.results ?? []
    expect(preview).toStartWith('Preview of ')
    expect(unread).toContain(UNREAD)
    expect(applied).toMatch(/^(?:Applied|Renamed) /u)
    expect(after).not.toContain('Error')
  }
  expect([ast.text('a.ts'), ast.text('b.ts')]).toEqual(['bar(2, 1)\n', 'foo(4, 3)\n'])
  expect(lsp.text('main.ts')).toBe('import { length } from "./lib"\nexport const m = length\n')
}, 60_000)

test('ast_edit and lsp_rename do not overwrite a file that changed after they read it', async () => {
  const ast = project({ 'a.ts': 'foo(1, 2)\n' })
  const lsp = project({ 'package.json': '{}', 'tsconfig.json': '{}', 'lib.ts': 'export const size = 1\n' })
  const mine = 'export const size = 1 // mine\n'
  const outcomes = await runAgents({
    ast: { cwd: ast.cwd, meddle: [join(ast.cwd, 'a.ts'), 'foo(1, 2) // mine\n'], steps: [swap('.', true)] },
    lsp: { cwd: lsp.cwd, meddle: [join(lsp.cwd, 'lib.ts'), mine], steps: [rename(true)] },
  })
  for (const id of ['ast', 'lsp']) expect(outcomes[id]?.results[0]).toContain('Nothing was written.')
  expect([ast.text('a.ts'), lsp.text('lib.ts')]).toEqual(['foo(1, 2) // mine\n', mine])
}, 60_000)

test('turned off, the agent may change a file it has not read', async () => {
  const { cwd, text } = project({ 'a.txt': 'one\n' })
  await runAgents({ agent: { cwd, steps: [edit('a.txt', 'one', 'two')] } }, {}, [{ id: 'bundsh-read-guard', disabled: true }])
  expect(text('a.txt')).toBe('two\n')
}, 60_000)
