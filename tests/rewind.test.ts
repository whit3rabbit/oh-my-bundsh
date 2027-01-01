/** `/undo` and `/redo`, and the button below an answer: what they write, and above all what they leave alone. */
import { describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { onlyIgnoresMore, repeatOf } from '../packages/commands/src/rewind/rewind.ts'
import { en } from '../packages/commands/src/client/locales.ts'
import { describe as describeOutcome, REWIND_ROUTE, type FilesView, type Outcome, type TurnView } from '../packages/commands/src/rewind/shared.ts'
import { buildClient } from '../scripts/build-commands.ts'
import { freshEnv, open, packages, runAgents, scripted, temp, type Scenario, type Step } from './helpers.ts'

const lib = join(packages, 'commands/lib')
const windows = process.platform === 'win32'

function repository(files: Record<string, string>): string {
  const cwd = temp()
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(cwd, path, '..'), { recursive: true })
    writeFileSync(join(cwd, path), text)
  }
  const git = (...args: string[]): void => { execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'ignore' }) }
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-qm', 'init')
  return cwd
}
const read = (cwd: string, path: string): string | null => existsSync(join(cwd, path)) ? readFileSync(join(cwd, path), 'utf8') : null

type Get = (path: string, init?: RequestInit) => Promise<Response>
interface Panel {
  /** The turns that changed files, in order. */
  turns: number[]
  files(seq: number): Promise<FilesView>
  run(verb: 'undo' | 'redo', seq: number, files?: number[]): Promise<Outcome>
  post(verb: string, body: unknown, type?: string): Promise<Response>
  get: Get
}

/** Run the turns, and use the routes of the button after them. */
async function panel(cwd: string, scenario: Omit<Scenario, 'cwd'>, use: (panel: Panel) => Promise<void>, running = false): Promise<void> {
  const env = freshEnv()
  const { args, output } = scripted(env, { rewind: { cwd, stays: true, ...scenario } })
  await open(env, async (_, get) => {
    const at = (seq: number): string => `session=scripted-rewind&seq=${seq}`
    const known = async (): Promise<number[]> =>
      (await Promise.all(Array.from({ length: 120 }, async (_, seq) => (await get(`${REWIND_ROUTE}/turn?${at(seq)}`)).status === 200 ? [seq] : []))).flat()
    for (const deadline = Date.now() + 40_000; running ? (await known()).length === 0 : !existsSync(output);) {
      if (Date.now() > deadline) throw new Error('The agent did not get there')
      await Bun.sleep(50)
    }
    const { error } = running ? {} : JSON.parse(readFileSync(output, 'utf8')) as { error?: string }
    if (error) throw new Error(error)
    const post: Panel['post'] = (verb, body, type = 'application/json') => get(`${REWIND_ROUTE}/${verb}`, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
    const files: Panel['files'] = async seq => await (await get(`${REWIND_ROUTE}/files?${at(seq)}`)).json() as FilesView
    await use({
      turns: await known(), files, post, get,
      run: async (verb, seq, chosen) => {
        const response = await post(verb, { session: 'scripted-rewind', seq, files: chosen ?? (await files(seq)).files.map(({ index }) => index) })
        const body = await response.json() as Outcome & { error?: string }
        if (!response.ok) throw new Error(`${response.status} ${body.error}`)
        return body
      },
    })
  }, args)
}

const say: Step = { say: 'Done' }
/** The engine records only turns in which a tool ran. What the script writes after it stands for what a tool wrote. */
const run = (command: string): Step => ({ call: ['bash', { command, description: 'Test' }] })
const tool = run('git status')

test('the panel and the commands say the same in English', () => {
  const page = (key: keyof typeof en, params: Record<string, string | number> = {}): string => en[key].replace(/\{(\w+)\}/gu, (_, name: string) => String(params[name]))
  for (const verb of ['undo', 'redo'] as const) {
    for (const done of [[], ['a'], ['a', 'b']]) {
      const outcome: Outcome = { done, failed: [{ path: 'c', reason: 'it changed' }], lostExecutable: ['d', 'e'] }
      expect(describeOutcome(verb, outcome, page)).toBe(describeOutcome(verb, outcome))
    }
  }
  expect(describeOutcome('undo', { done: ['a', 'b'], failed: [{ path: 'c', reason: 'it changed' }], lostExecutable: ['d'] })).toBe('Put back 2 files.\nLeft alone: c (it changed).\nNot executable any more: d.')
})

describe('where to repeat a turn', () => {
  const events = (...types: [string, object?][]) => types.map(([type, data], seq) => ({ type, seq, data: data ?? {} })) as never
  const user = (text: string, kind = 'user') => ['user/message', { source: { kind }, content: [{ type: 'text', text }] }] as [string, object]

  test('after the turn before it, with everything that the user wrote', () => {
    const log = events(['session/x'], ['turn/start', { turn: 1 }], user('first'), ['turn/end', { turn: 1 }], ['workspace/changes', { turn: 1 }], ['agent/inbox/spliced'],
      ['turn/start', { turn: 2 }], user('time', 'clock'), user('second'), user('and this'), ['turn/end', { turn: 2 }], user('later'))
    expect(repeatOf(log, 2)).toEqual({ atSeq: 4, prompt: 'second\n\nand this', attachments: false })
    expect(repeatOf(log, 1)).toEqual({ atSeq: 0, prompt: 'first', attachments: false })
    expect(repeatOf(log, 3)).toBeUndefined()
  })

  test('not when the user wrote nothing, or nothing comes before it', () => {
    expect(repeatOf(events(['session/x'], ['turn/start', { turn: 1 }], user('x', 'schedule'), ['turn/end', { turn: 1 }]), 1)).toBeUndefined()
    expect(repeatOf(events(['turn/start', { turn: 1 }], user('x'), ['turn/end', { turn: 1 }]), 1)).toBeUndefined()
  })
})

test('rules that may show Git a file that it ignored before', () => {
  const more = (before: string | null, after: string | null): boolean => onlyIgnoresMore(...[before, after].map(text => text === null ? null : Buffer.from(text)) as [Buffer | null, Buffer | null])
  for (const [before, after] of [[null, 'a\n'], ['a\nb', '# all\r\na\r\nc\r\nb\r\n'], ['!a\nb', '!a\nb\nc'], ['', null]] as const) expect([before, after, more(before, after)]).toEqual([before, after, true])
  for (const [before, after] of [['a\n', null], ['a\nb', 'a'], ['a', 'a\n!b'], [null, '!a'], ['!a\na', 'a\n!a']] as const) expect([before, after, more(before, after)]).toEqual([before, after, false])
})

describe('in the real engine', () => {
  test('/undo and /redo change files only after a yes', async () => {
    const cwd = repository({ 'edit.txt': 'one\r\ntwo', 'gone.txt': 'was here\n' })
    const turn = [run('rm gone.txt'), { write: [join(cwd, 'edit.txt'), 'changed\n'] }, { write: [join(cwd, 'deep/new.txt'), 'new\n'] }, say] as Step[]
    const plain = repository({ 'a.txt': 'a' })
    const outcomes = await runAgents({
      nothing: { cwd: plain, commands: ['/undo', '/redo'] },
      cancel: { cwd: plain, approve: true, steps: [tool, { write: [join(plain, 'a.txt'), 'b'] }, say], commands: [{ send: 'Go' }, '/undo'], answers: ['Cancel'] },
      undo: { cwd, approve: true, steps: [...turn, say], commands: [{ send: 'Go' }, '/undo', { send: 'Next' }], answers: ['Undo 3 files'] },
    })
    expect(outcomes.nothing!.replies).toEqual([
      { kind: 'error', text: 'There is nothing to undo. Changes to files are kept until bundsh stops.' },
      { kind: 'error', text: 'There is nothing to redo.' },
    ])
    expect(outcomes.cancel!.replies).toEqual([{ kind: 'success', text: 'No file was changed.' }])
    expect(read(plain, 'a.txt')).toBe('b')
    const { asked, replies } = outcomes.undo!
    expect(asked).toHaveLength(1)
    expect(asked[0]!.question).toContain('- deep/new.txt: delete')
    expect(asked[0]!.question).toContain('- edit.txt: put back')
    expect(asked[0]!.question).toContain('- gone.txt: bring back')
    expect(replies).toEqual([{ kind: 'success', text: 'Put back 3 files.' }])
    expect([read(cwd, 'edit.txt'), read(cwd, 'gone.txt'), read(cwd, 'deep/new.txt')]).toEqual(['one\r\ntwo', 'was here\n', null])
    expect(outcomes.undo!.tools.filter(tool => /undo|redo|rewind/iu.test(tool))).toEqual([])
  }, 90_000)

  test('the model hears of it with the next message, which stays the one of the user', async () => {
    const cwd = repository({ 'a.txt': '0' })
    const scenario = { approve: true, steps: [tool, { write: [join(cwd, 'a.txt'), '1'] }, say, say] as Step[], commands: [{ send: 'Go' }, '/undo', { send: 'Next' }], answers: ['Undo 1 file'] }
    await panel(cwd, scenario, async ({ get, turns }) => {
      const events = (await Promise.all(Array.from({ length: 60 }, async (_, more) => {
        const response = await get(`/api/bundsh-session-info/event?session=scripted-rewind&seq=${turns[0]! + more}`)
        return response.ok ? [await response.json() as { type: string; data: { source?: { kind: string }; content: { text: string }[] } }] : []
      }))).flat().filter(({ type }) => type === 'user/message')
      expect(events.find(({ data }) => data.source?.kind === 'bundsh-rewind')?.data.content[0]?.text).toContain('The user undid changes to files that were made during an earlier turn. These are again as they were before it: "a.txt".')
      expect(events.filter(({ data }) => data.source?.kind === 'user').map(({ data }) => data.content[0]?.text)).toEqual(['Next'])
    })
  }, 90_000)

  test('/redo brings the changes back, and /undo goes back turn by turn', async () => {
    const [once, twice] = [repository({ 'a.txt': '0' }), repository({ 'a.txt': '0' })]
    const turns = (cwd: string): Step[] => [tool, { write: [join(cwd, 'a.txt'), '1'] }, say, tool, { write: [join(cwd, 'a.txt'), '2'] }, say]
    const both = [{ send: 'Go' }, { send: 'Go on' }]
    const outcomes = await runAgents({
      redo: { cwd: once, approve: true, steps: turns(once), commands: [...both, '/undo', '/undo', '/redo', '/redo', '/undo'], answers: ['Undo 1 file', 'Undo 1 file', 'Redo 1 file', 'Redo 1 file', 'Undo 1 file'] },
      back: { cwd: twice, approve: true, steps: turns(twice), commands: [...both, '/undo', '/undo', '/undo'], answers: ['Undo 1 file', 'Undo 1 file'] },
    })
    expect(outcomes.redo!.replies.map(({ kind }) => kind)).toEqual(['success', 'success', 'success', 'success', 'success'])
    expect(read(once, 'a.txt')).toBe('1')
    expect(outcomes.back!.replies.at(-1)).toMatchObject({ kind: 'error', text: expect.stringContaining('nothing to undo') })
    expect(read(twice, 'a.txt')).toBe('0')
  }, 90_000)

  test('the model must read a file again before it edits it', async () => {
    const cwd = repository({ 'a.txt': 'old\n' })
    const file = join(cwd, 'a.txt')
    const edit = (old_string: string, new_string: string): Step => ({ call: ['edit', { file_path: file, old_string, new_string }] })
    const { edits } = await runAgents({
      edits: {
        cwd, approve: true, answers: ['Undo 1 file'],
        steps: [{ call: ['read', { file_path: file }] }, edit('old', 'new'), say, edit('old', 'blind'), say],
        commands: [{ send: 'Go' }, '/undo', { send: 'Next' }],
      },
    })
    expect(edits!.replies).toEqual([{ kind: 'success', text: 'Put back 1 file.' }])
    expect(edits!.results.at(-1)).not.toContain('has been updated')
    expect(read(cwd, 'a.txt')).toBe('old\n')
  }, 90_000)

  test('a file that changed since stays, and so does everything outside the folder', async () => {
    const outside = temp()
    const cwd = repository({ 'later.txt': '0', 'fine.txt': '0', 'gone.txt': '0', 'link.txt': '0', 'sub/in.txt': '0' })
    writeFileSync(join(outside, 'in.txt'), '1')
    writeFileSync(join(outside, 'link.txt'), '1')
    const names = ['later.txt', 'fine.txt', 'gone.txt', 'link.txt', 'sub/in.txt', 'new.txt']
    await panel(cwd, { approve: true, steps: [tool, ...names.map((name): Step => ({ write: [join(cwd, name), '1'] })), say] }, async ({ turns: [seq], files, run }) => {
      expect((await files(seq!)).files.map(({ path, blocked }) => [path, blocked])).toEqual(names.toSorted().map(name => [name, undefined]))
      writeFileSync(join(cwd, 'later.txt'), '2')
      rmSync(join(cwd, 'gone.txt'))
      const linked = !windows
      if (linked) {
        // Both hold what the turn wrote, so only the links tell them apart.
        rmSync(join(cwd, 'link.txt'))
        symlinkSync(join(outside, 'link.txt'), join(cwd, 'link.txt'))
        renameSync(join(cwd, 'sub'), join(cwd, 'sub-before'))
        symlinkSync(outside, join(cwd, 'sub'))
      }
      const { done, failed } = await run('undo', seq!)
      expect(done.toSorted()).toEqual(linked ? ['fine.txt', 'new.txt'] : ['fine.txt', 'link.txt', 'new.txt', 'sub/in.txt'])
      expect(Object.fromEntries(failed.map(({ path, reason }) => [path, reason]))).toEqual({
        'later.txt': 'it changed since', 'gone.txt': 'it was deleted since',
        ...linked ? { 'link.txt': 'it is a link now', 'sub/in.txt': 'it is outside the folder of the session' } : {},
      })
      expect([read(cwd, 'later.txt'), read(cwd, 'fine.txt'), read(cwd, 'gone.txt'), read(cwd, 'new.txt')]).toEqual(['2', '0', null, null])
      expect([read(outside, 'link.txt'), read(outside, 'in.txt')]).toEqual(['1', '1'])

      // Redo is only about the files that were put back.
      expect((await files(seq!)).files.map(({ path }) => path)).toEqual(['fine.txt', 'new.txt'])
      writeFileSync(join(cwd, 'new.txt'), 'mine')
      expect(await run('redo', seq!)).toMatchObject({ done: ['fine.txt'], failed: [{ path: 'new.txt', reason: 'there is a file with this name now' }] })
      expect([read(cwd, 'fine.txt'), read(cwd, 'new.txt')]).toEqual(['1', 'mine'])
    })
  }, 90_000)

  test('a renamed file, an executable one, and one that is not text', async () => {
    const cwd = repository({ 'old name.txt': 'the same text\n'.repeat(20), 'run.sh': '#!/bin/sh\n', 'gone.sh': '#!/bin/sh\necho gone\n', 'data.bin': '\0one' })
    if (!windows) for (const name of ['run.sh', 'gone.sh']) chmodSync(join(cwd, name), 0o755)
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qam', 'modes', '--allow-empty'], { cwd, stdio: 'ignore' })
    const steps: Step[] = [run('mv "old name.txt" new.txt; rm gone.sh'), { write: [join(cwd, 'run.sh'), '#!/bin/sh\necho\n'] }, { write: [join(cwd, 'data.bin'), '\0two'] }, say]
    await panel(cwd, { approve: true, steps }, async ({ turns: [seq], files, run }) => {
      const view = await files(seq!)
      expect(view.files.find(({ path }) => path === 'data.bin')?.blocked).toBe('it is not text')
      expect(view.again).toMatchObject({ prompt: 'Go', attachments: false })
      const { done, lostExecutable } = await run('undo', seq!)
      expect(done).toHaveLength(3)
      expect([read(cwd, 'new.txt'), read(cwd, 'old name.txt'), read(cwd, 'run.sh')]).toEqual([null, 'the same text\n'.repeat(20), '#!/bin/sh\n'])
      if (!windows) {
        expect(statSync(join(cwd, 'run.sh')).mode & 0o111).toBe(0o111)
        expect(lostExecutable).toEqual(['gone.sh'])
      }
      expect((await run('redo', seq!)).failed).toEqual([])
      expect([read(cwd, 'new.txt'), read(cwd, 'old name.txt'), read(cwd, 'gone.sh')]).toEqual(['the same text\n'.repeat(20), null, null])
    })
  }, 90_000)

  test('not while a turn runs, not in a read-only session, and only as the user asked', async () => {
    const cwd = repository({ 'a.txt': '0', 'b.txt': '0' })
    const steps: Step[] = [tool, { write: [join(cwd, 'a.txt'), '1'] }, { write: [join(cwd, 'b.txt'), '1'] }, say, { permissions: 'read-only' }, say]
    await panel(cwd, { approve: true, steps, then: ['Next'] }, async ({ turns: [seq], files, post, run, get }) => {
      expect((await files(seq!)).refused).toContain('may only read files')
      await expect(run('undo', seq!)).rejects.toThrow('409 This session may only read files')
      expect(read(cwd, 'a.txt')).toBe('1')
      const body = { session: 'scripted-rewind', seq, files: [0] }
      expect((await post('undo', body, 'text/plain')).status).toBe(415)
      expect((await post('undo', { ...body, session: 'nobody' })).status).toBe(404)
      expect((await post('undo', { ...body, seq: seq! + 1000 })).status).toBe(404)
      expect((await post('undo', { ...body, files: 'all' })).status).toBe(400)
      expect((await post('redo', body)).status).toBe(409)
      expect((await get(`${REWIND_ROUTE}/files?session=scripted-rewind&seq=x`)).status).toBe(400)
    })
    const busy = repository({ 'a.txt': '0' })
    await panel(busy, { approve: true, steps: [tool, { write: [join(busy, 'a.txt'), '1'] }, say, { hang: true }], then: ['Next'] }, async ({ turns: [seq], files, run }) => {
      for (const deadline = Date.now() + 10_000; !(await files(seq!)).refused && Date.now() < deadline;) await Bun.sleep(20)
      await expect(run('undo', seq!)).rejects.toThrow('Wait until the turn has ended')
      expect(read(busy, 'a.txt')).toBe('1')
    }, true)
    const chosen = repository({ 'a.txt': '0', 'b.txt': '0' })
    await panel(chosen, { approve: true, steps: [tool, { write: [join(chosen, 'a.txt'), '1'] }, { write: [join(chosen, 'b.txt'), '1'] }, say] }, async ({ turns: [seq], run, get }) => {
      expect((await run('undo', seq!, [1])).done).toEqual(['b.txt'])
      expect([read(chosen, 'a.txt'), read(chosen, 'b.txt')]).toEqual(['1', '0'])
      expect(await (await get(`${REWIND_ROUTE}/turn?session=scripted-rewind&seq=${seq}`)).json() as TurnView).toEqual({ undone: true })
      await expect(run('undo', seq!, [1])).rejects.toThrow('undone already')
      expect((await run('undo', seq!, [0])).done).toEqual(['a.txt'])
      await expect(run('undo', seq!, [0])).rejects.toThrow('undone already')
    })
  }, 90_000)

  test('a file that a later turn had changed can be undone after that turn, and all of it redone', async () => {
    const cwd = repository({ 'a.txt': '0', 'b.txt': '0' })
    const both = (): (string | null)[] => [read(cwd, 'a.txt'), read(cwd, 'b.txt')]
    const steps: Step[] = [tool, { write: [join(cwd, 'a.txt'), '1'] }, { write: [join(cwd, 'b.txt'), '1'] }, say, tool, { write: [join(cwd, 'a.txt'), '2'] }, say]
    await panel(cwd, { approve: true, steps, then: ['Next'] }, async ({ turns: [first, second], files, run }) => {
      expect(await run('undo', first!)).toMatchObject({ done: ['b.txt'], failed: [{ path: 'a.txt', reason: 'it changed since' }] })
      // Nothing more can be undone now, so the button offers to redo.
      expect(await files(first!)).toMatchObject({ undone: true, files: [{ path: 'b.txt' }] })
      await run('undo', second!)
      expect(both()).toEqual(['1', '0'])
      expect(await files(first!)).toMatchObject({ undone: false, files: [{ path: 'a.txt' }] })
      expect((await run('undo', first!)).done).toEqual(['a.txt'])
      expect(both()).toEqual(['0', '0'])
      expect(await files(first!)).toMatchObject({ undone: true, files: [{ path: 'a.txt' }, { path: 'b.txt' }] })
      expect((await run('redo', first!)).done).toEqual(['a.txt', 'b.txt'])
      expect((await run('redo', second!)).done).toEqual(['a.txt'])
      expect(both()).toEqual(['2', '1'])
    })
  }, 90_000)

  test('/undo goes on to older turns when the rest of a turn cannot be undone', async () => {
    const cwd = repository({ 'a.txt': '0', 'data.bin': '\0one' })
    const steps: Step[] = [tool, { write: [join(cwd, 'a.txt'), '1'] }, say, tool, { write: [join(cwd, 'a.txt'), '2'] }, { write: [join(cwd, 'data.bin'), '\0two'] }, say]
    const { it } = await runAgents({ it: {
      cwd, approve: true, steps, commands: [{ send: 'Go' }, { send: 'Go on' }, '/undo', '/undo', '/undo', '/redo', '/redo'],
      answers: ['Undo 1 file', 'Undo 1 file', 'Redo 1 file', 'Redo 1 file'],
    } })
    expect(it!.replies.map(({ kind }) => kind)).toEqual(['success', 'success', 'error', 'success', 'success'])
    expect(it!.replies[2]!.text).toContain('nothing to undo')
    expect(read(cwd, 'a.txt')).toBe('2')
  }, 90_000)

  test('a file that was there before the turn is never deleted, even if Git ignored it', async () => {
    const cwd = repository({ '.gitignore': '*.local\n', 'a.txt': '0', 'old.txt': 'the same text\n'.repeat(20) })
    const plain = repository({ 'a.txt': '0' })
    for (const name of ['kept.local', 'replaced.local', 'like-old.local']) writeFileSync(join(cwd, name), name === 'like-old.local' ? `${'the same text\n'.repeat(20)}and mine\n` : 'secret\n')
    // Its rules are gone, so the files look new. One was even replaced, as many programs do when they save. One looks like the new name of another.
    const steps: Step[] = [
      run('printf "*.log\\n" > .gitignore; echo changed > next; mv next replaced.local; rm old.txt'), run('echo 1 > shell.txt'),
      { call: ['write', { file_path: join(cwd, 'tool.txt'), content: '1' }] }, say,
    ]
    const reason = 'it may have been there before the turn'
    await panel(cwd, { approve: true, steps }, async ({ turns: [seq], files, run }) => {
      const blocked = async () => Object.fromEntries((await files(seq!)).files.map(({ path, blocked }) => [path, blocked]))
      expect(await blocked()).toMatchObject({ 'kept.local': reason, 'replaced.local': reason, 'like-old.local': reason, 'shell.txt': reason })
      expect((await run('undo', seq!)).done.toSorted()).toEqual(['.gitignore', 'tool.txt'])
      expect((await run('redo', seq!)).failed).toEqual([])
      await run('undo', seq!)
      expect([read(cwd, 'kept.local'), read(cwd, 'replaced.local'), read(cwd, 'tool.txt'), read(cwd, '.gitignore')]).toEqual(['secret\n', 'changed\n', null, '*.local\n'])
      expect(read(cwd, 'like-old.local')).toEndWith('and mine\n')
    })
    // More rules hide nothing that was there, so a new project can be undone.
    const { made, forced } = await runAgents({
      made: {
        cwd: plain, approve: true, commands: [{ send: 'Go' }, '/undo', '/redo', '/undo'], answers: ['Undo 3 files', 'Redo 3 files', 'Undo 3 files'],
        steps: [run('printf "dist\\n" > .gitignore; mkdir src; echo 1 > src/shell.txt'), { call: ['write', { file_path: join(plain, 'tool.txt'), content: '1' }] }, say],
      },
      // The rules stay, and only the age of the file tells.
      forced: { cwd, approve: true, steps: [run('git add -f kept.local'), say], commands: [{ send: 'Go' }, '/undo'] },
    })
    expect(made!.replies.map(({ kind }) => kind)).toEqual(['success', 'success', 'success'])
    expect(['.gitignore', 'src/shell.txt', 'tool.txt'].map(path => read(plain, path))).toEqual([null, null, null])
    expect(forced!.replies).toEqual([{ kind: 'error', text: expect.stringContaining(reason) }])
    expect(read(cwd, 'kept.local')).toBe('secret\n')
  }, 90_000)

  test('/undo skips a turn of which nothing can be put back', async () => {
    const [cwd, only] = [repository({ 'a.txt': '0', 'data.bin': '\0one' }), repository({ 'data.bin': '\0one' })]
    const binary = (folder: string): Step[] => [tool, { write: [join(folder, 'data.bin'), '\0two'] }, say]
    const outcomes = await runAgents({
      older: { cwd, approve: true, steps: [tool, { write: [join(cwd, 'a.txt'), '1'] }, say, ...binary(cwd)], commands: [{ send: 'Go' }, { send: 'Go on' }, '/undo'], answers: ['Undo 1 file'] },
      none: { cwd: only, approve: true, steps: binary(only), commands: [{ send: 'Go' }, '/undo'] },
    })
    expect(outcomes.older!.replies).toEqual([{ kind: 'success', text: 'Put back 1 file.' }])
    expect(read(cwd, 'a.txt')).toBe('0')
    expect(outcomes.none!.replies).toEqual([{ kind: 'error', text: expect.stringContaining('it is not text') }])
  }, 90_000)

  test('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const url = /"id":"@bundsh\/commands","url":"([^"]+)"/u.exec(page)?.[1]
      expect(url).toBeDefined()
      const served = await (await get(`/${url}`)).text()
      expect(served.startsWith(readFileSync(join(lib, 'client.js'), 'utf8').trimEnd().slice(0, 1_000))).toBe(true)
    })
  }, 60_000)

  test('lib is up to date', async () => {
    const out = realpathSync(temp())
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
