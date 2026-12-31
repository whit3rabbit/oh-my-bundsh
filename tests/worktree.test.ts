import { expect, test } from 'bun:test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runAgents, temp, type Step } from './helpers.ts'

const off = [{ id: 'bundsh-worktree', disabled: true }]
const on = [{ id: 'bundsh-worktree', disabled: false }]
const enter: Step = { call: ['enter_worktree', { name: 'try' }] }
const exit: Step = { call: ['exit_worktree', {}] }
const bash = (command: string): Step => ({ call: ['bash', { command, description: 'Test' }] })

function git(cwd: string, ...args: string[]): string {
  const { stdout, stderr, success } = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd })
  if (!success) throw new Error(stderr.toString())
  return stdout.toString().trim()
}
function repository(): string {
  const cwd = temp()
  writeFileSync(join(cwd, 'a.txt'), 'original\n')
  git(cwd, 'init', '-q', '-b', 'main')
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-qm', 'one')
  return cwd
}

test('is on by default and can be turned off', async () => {
  const [enabled, disabled] = await Promise.all([
    runAgents({ agent: { cwd: temp() } }),
    runAgents({ agent: { cwd: temp() } }, {}, off),
  ])
  expect(enabled.agent?.tools.filter(tool => tool.includes('worktree')).toSorted()).toEqual(['enter_worktree', 'exit_worktree'])
  expect(disabled.agent?.tools.filter(tool => tool.includes('worktree'))).toEqual([])
}, 60_000)

test('the agent commits in a worktree and returns, and the checkout stays as it was', async () => {
  const [cwd, readonly] = [repository(), repository()]
  const outcomes = await runAgents({
    works: { cwd, steps: [enter, bash("echo changed > a.txt && git -c user.name=Test -c user.email=test@example.com commit -qam two && pwd"), exit, bash('pwd')] },
    // The tools get the same sandbox as the shell.
    readonly: { cwd: readonly, permissions: 'read-only', steps: [enter] },
  }, {}, on)
  const path = join(cwd, '.agents/worktrees/try')
  expect(JSON.parse(outcomes.works?.results[0] ?? '')).toMatchObject({ path, branch: 'try', created: true })
  expect(outcomes.works?.results[1]?.trim()).toBe(path)
  expect(outcomes.works?.results[3]?.trim()).toBe(cwd)
  expect(git(cwd, 'log', '--format=%s', 'try')).toBe('two\none')
  expect(git(cwd, 'log', '--format=%s', 'main')).toBe('one')
  expect(readFileSync(join(cwd, 'a.txt'), 'utf8')).toBe('original\n')
  expect(git(cwd, 'status', '--porcelain')).toBe('')
  expect(outcomes.readonly?.results[0]).toContain('Could not finish worktree')
  expect(git(readonly, 'branch', '--format=%(refname:short)')).toBe('main')
}, 60_000)

test('runs nothing that the repository configures, not even after the session is archived', async () => {
  const cwd = repository()
  const ran = join(cwd, '.git/ran')
  const plant = (name: string): string => `sh -c 'echo ${name} >> "${ran}"; cat'`
  writeFileSync(join(cwd, '.git/hooks/post-checkout'), `#!/bin/sh\necho hook >> '${ran}'\n`, { mode: 0o755 })
  git(cwd, 'config', 'core.fsmonitor', plant('fsmonitor'))
  git(cwd, 'config', 'filter.planted.smudge', plant('smudge'))
  git(cwd, 'config', 'filter.planted.clean', plant('clean'))
  writeFileSync(join(cwd, '.git/info/attributes'), '* filter=planted\n')
  const { archived } = await runAgents({
    // Git asks the filter about a file whose time changed.
    archived: { cwd, archive: true, steps: [enter, bash('sleep 1; touch a.txt'), exit] },
    // Gives the engine time for the cleanup, which would run outside the sandbox.
    later: { cwd: temp(), steps: [bash('sleep 2')] },
  }, {}, on)
  expect(JSON.parse(archived?.results[0] ?? '')).toMatchObject({ created: true })
  expect(existsSync(ran) ? readFileSync(ran, 'utf8') : '').toBe('')
  expect(existsSync(join(cwd, '.agents/worktrees/try/a.txt'))).toBe(true)
}, 60_000)
