/** /init and what the commands share. /undo and /redo have rewind.test.ts. Here /init is typed in the real engine. The scripted model does what a real one is asked to do. */
import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prompt, registerInit } from '../packages/commands/src/init.ts'
import { runAgents, temp } from './helpers.ts'

test('/init starts a turn that can write AGENTS.md, and passes on what the user added', async () => {
  const [plain, noted] = [temp(), temp()]
  // Without a project root, the engine would look for instructions in the folders above.
  for (const cwd of [plain, noted]) mkdirSync(join(cwd, '.git'))
  writeFileSync(join(noted, 'AGENTS.md'), 'Old rule\n')
  const outcomes = await runAgents({
    plain: {
      cwd: plain,
      permissions: 'workspace-write',
      commands: ['/init', { until: 'agent' }],
      steps: [{ call: ['write', { file_path: join(plain, 'AGENTS.md'), content: '# Commands\n' }] }, { say: 'Written' }],
    },
    noted: { cwd: noted, commands: ['/init   Never edit gen/ by hand  ', { until: 'agent' }], steps: [{ say: 'Nothing to do' }] },
  })
  expect(outcomes.plain?.replies).toEqual([{ kind: 'success' }])
  // One message, so one turn.
  expect(outcomes.plain?.heard).toEqual([prompt('')])
  expect(readFileSync(join(plain, 'AGENTS.md'), 'utf8')).toBe('# Commands\n')
  expect(outcomes.noted?.heard).toEqual([prompt('Never edit gen/ by hand')])
  expect(outcomes.noted?.heard[0]).toEndWith('\nNever edit gen/ by hand')
  expect(readFileSync(join(noted, 'AGENTS.md'), 'utf8')).toBe('Old rule\n')
}, 60_000)

test('a session that starts with /init has a message of the user, which smart routes and auto mode need', async () => {
  const { currentTurn } = await import('../packages/router/src/adapter.ts')
  const sent: unknown[] = []
    let handler: ((invocation: object) => unknown) | undefined
  registerInit({ commands: { register: (command: { handler: typeof handler }) => { handler = command.handler } } } as never)
  handler?.({ agent: { followup: (message: unknown) => sent.push(message) }, rawInput: '' })
  expect(sent).toHaveLength(1)
  expect(currentTurn(sent as never)?.text).toBe(prompt(''))
})

test('/init works in an engine without what /undo needs', async () => {
  const cwd = temp()
  mkdirSync(join(cwd, '.git'))
  const { init } = await runAgents(
    { init: { cwd, commands: ['/undo', '/init', { until: 'agent' }], steps: [{ say: 'Nothing to do' }] } }, {},
    [{ id: 'workspace-changes', disabled: true }],
  )
  expect(init?.replies).toEqual([{ kind: 'unknown' }, { kind: 'success' }])
  expect(init?.heard).toEqual([prompt('')])
}, 60_000)
