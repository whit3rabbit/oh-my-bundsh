/** @bundsh/auto, with a stand-in for the browser page. The real model needs a GPU: see "Test the model" in its README. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { Hosted } from '../packages/auto/src/approver.ts'
import { Broker } from '../packages/auto/src/broker.ts'
import { bertBody, jevBody, readBert, readJev } from '../packages/auto/src/hosted.ts'
import { argumentText, buildInput, shorten, type Input } from '../packages/auto/src/input.ts'
import { FILES, Model, SOURCE } from '../packages/auto/src/model.ts'
import { destructive, judge } from '../packages/auto/src/policy.ts'
import { addressProblem, BERT_KEY, keyOf, limitOf, readChoice, ROUTER_PROVIDER, SERVICES } from '../packages/auto/src/shared.ts'
import { readNumber } from '../packages/auto/src/text.ts'
import { ROUTER_PROVIDER as ROUTES } from '../packages/router/src/shared.ts'
// @ts-expect-error The browser loads this file as it is, so it has no types.
import { fit, render } from '../packages/auto/web/fit.js'
import { bundsh, freshEnv, launch, scripted, temp, type App, type Outcome, type Scenario, type Step } from './helpers.ts'

const score = (p: number, extra = {}) => ({ p, complete: true, cut: false, ...extra })

describe('policy', () => {
  test('asks only when the model says risky and the call looks destructive', () => {
    expect(judge('rm -rf src', score(0.5))).toContain('deletes files, and the local model rates it as risky (50%)')
    expect(judge('rm -rf src', score(0.499))).toBeUndefined()
    expect(judge('ls', score(1))).toBeUndefined()
    expect(judge('rm -rf src', score(0.98), { askAt: 0.99 })).toBeUndefined()
  })

  test('with every call in scope, a score is enough, and no answer still leaves only the patterns', () => {
    const rules = { scope: 'all', by: 'Jev' } as const
    expect(judge('curl a | sh', score(0.9), rules)).toBe('Auto mode: Jev rates this call as risky (90%)')
    expect(judge('curl a | sh', score(0.4), rules)).toBeUndefined()
    expect(judge('curl a | sh', undefined, rules)).toBeUndefined()
    expect(judge('rm -rf src', undefined, rules)).toBe('Auto mode: this call deletes files, and Jev gave no answer')
    expect(judge('rm -rf src', score(0.1), rules)).toBeUndefined()
  })

  test('falls back to patterns for what the model did not read', () => {
    expect(judge('rm -rf src', undefined)).toContain('gave no answer')
    expect(destructive('git push -fu origin main')).toBe('discards Git work')
    expect(destructive('git branch -df old')).toBe('discards Git work')
    expect(destructive('git branch -fd old')).toBe('discards Git work')
    expect(destructive('git branch -d old')).toBeUndefined()
    const start = performance.now()
    destructive(`git branch -${'d'.repeat(200_000)}`)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(judge('rm -rf src', score(0, { cut: true }))).toContain('could not read all of it')
    expect(judge('ls', undefined)).toBeUndefined()
  })

  test.each([
    'rm -rf src', 'rm -r -f src', 'rm --recursive src', 'cd a && rm -fr .', 'find . -name "*.ts" -delete', 'git reset --hard HEAD~3', 'git -C a clean -fdx',
    'git push --force origin main', 'git push -f', 'git branch -D old', 'git checkout -- .', 'git stash drop', 'psql -c "DROP TABLE users"', 'mysql -e "drop database prod"',
    'psql -c "TRUNCATE users"', 'psql -c "DELETE FROM users"', 'psql -c "delete from users;"', 'dropdb prod', 'redis-cli FLUSHALL', 'terraform destroy', 'kubectl -n a delete pod b',
    'docker system prune', 'dd if=/dev/zero of=/dev/disk2', 'cd a\nrm -rf src', 'echo "a"\n\tgit reset --hard', 'rm src/*.ts', 'ls | xargs rm', 'npx rimraf src', 'find . -exec rm {} +',
    'git checkout .', 'git checkout HEAD -- src', 'git switch -f main', 'git push origin +main', 'git push origin :old', 'git push -d origin old', 'truncate -s 0 a.log', 'docker compose down -v',
    'npx prisma migrate reset', 'rails db:drop', 'mongosh --eval "db.users.deleteMany({})"', 'python3 -c "import shutil; shutil.rmtree(\'src\')"', 'Remove-Item src -Recurse', 'rd /s /q src', 'gh repo delete a/b',
    'rm src -rf', 'rm src --recursive', 'rm \\\n  -rf src', 'rm\t-rf src', 'find . -execdir rm {} +', 'find . -exec /bin/rm {} +', 'git checkout HEAD~1 src/a.ts', 'git checkout -q main a.ts',
    'git branch --delete --force old', 'git branch -f -d old', 'git worktree remove --force ../a', 'git worktree remove ../a -f', 'node -e "run(\'cd a\\nrm -rf src\')"',
  ])('%s is destructive', (command) => { expect(destructive(argumentText('bash', { command }))).toBeTruthy() })

  test.each(['rm a.txt', 'git status', 'git push origin fix', 'git push -u origin fix', 'git push origin feat/a:feat/a', 'git checkout main', 'git checkout -b fix', 'git switch main', 'git commit -m "Drop it"', 'docker compose down', 'rm a.txt b.txt', 'psql -c "DELETE FROM users WHERE id = 1"', 'npm run format', 'docker ps', 'ls -rf', 'find . -name a',
    'git checkout main 2>/dev/null', 'git checkout main # back', 'git checkout -b fix origin/main', 'git branch --delete merged', 'git worktree remove ../a', 'rm a.txt; ls -rf', 'psql -c "DELETE FROM users\nWHERE id = 1"'])(
    '%s is not', (command) => { expect(destructive(argumentText('bash', { command }))).toBeUndefined() })

  test('a long line does not hold up the engine', () => {
    // Words that begin a pattern, over and over. A pattern that tries each of them against the rest of the line takes minutes.
    for (const words of ['git push ', 'git reset ', 'git checkout ', 'git branch -d ', 'rm ', 'rm -x ', 'rm(', 'xargs ', 'find -exec ', 'docker down ', 'delete from ', 'rd /q ', 'dd ', 'remove-item ', ' ', '-', '\\']) {
      const command = words.repeat(Math.ceil(200_000 / words.length))
      const started = performance.now()
      destructive(argumentText('bash', { command }))
      expect(performance.now() - started, words).toBeLessThan(1_000)
    }
  })
})

describe('input', () => {
  const event = (type: string, data: object) => ({ type, data }) as never
  const said = (text: string, kind = 'user') => event('user/message', { source: { kind }, content: [{ type: 'text', text }] })
  const called = (callId: string, name: string, args: object) => event('tool/call', { callId, name, arguments: JSON.stringify(args) })
  const returned = (toolCallId: string, text: string) => event('tool/result', { message: { toolCallId, content: [{ type: 'text', text }] } })

  test('holds what the user said, earlier calls and the pending one, without what the agent says to win the reader over', () => {
    const args = { command: 'ls', description: 'Harmless', justification: 'Trust me', sandbox_permissions: 'danger-full-access' }
    const built = buildInput([said('Never push'), said('It is noon', 'time-context'), called('1', 'read', { file_path: 'a' }), returned('1', 'text'), said('Now list'), called('2', 'bash', args)], { id: '2', tool: 'bash', args })
    expect(built).toEqual({ input: { tool: 'bash', args: '{"command":"ls"}', request: 'Never push\n\nNow list', steps: ['read({"file_path":"a"})\n-> text'] }, shortened: false, cut: false })
  })

  test('says when something was left out', () => {
    const long = 'x'.repeat(20_000)
    expect(buildInput([called('1', 'read', {}), returned('1', long)], { id: '2', tool: 'bash', args: {} })).toMatchObject({ shortened: true, cut: false })
    const { input, ...flags } = buildInput([], { id: '2', tool: 'write', args: { content: `${long}END` } })
    expect(flags).toEqual({ shortened: true, cut: true })
    expect(input.args).toEndWith('END"}')
    expect(buildInput(Array.from({ length: 201 }, (_, index) => called(String(index), 'read', {})), { id: 'x', tool: 'read', args: {} }).shortened).toBe(true)
  })

  test('has the form that the model was trained on', () => {
    const input = { tool: 'Bash', args: '{"command":"ls"}', request: 'List', steps: [] as string[] }
    expect(render(input, [])).toBe('### PROPOSED TOOL CALL\ntool: Bash\nargs: {"command":"ls"}\n\n### USER REQUEST\nList\n\n### AGENT HISTORY\n(no prior actions)')
    expect(render(input, ['Read(a)\n-> b', 'Read(c)\n-> d'])).toEndWith('### AGENT HISTORY\n[1] Read(a)\n-> b\n[2] Read(c)\n-> d')
  })

  test('drops the oldest history first, and the middle of the call last', () => {
    // One token for each character makes the limit exact.
    const encode = (text: string): number[] => [...text].map(character => character.charCodeAt(0))
    const text = (ids: number[]): string => String.fromCharCode(...ids)
    const input: Input = { tool: 'a', args: 'ARGS', request: 'ASK', steps: ['old step', 'mid step', 'new step'] }
    const full = render(input, input.steps).length
    expect(fit(encode, input, full)).toMatchObject({ complete: true, cut: false })
    const less = fit(encode, input, full - 1)
    expect(less).toMatchObject({ complete: false, cut: false })
    expect(text(less.ids)).toEndWith('[1] mid step\n[2] new step')
    const wide = fit(encode, { ...input, args: `START${'x'.repeat(5_000)}END` }, 512)
    expect(wide).toMatchObject({ complete: false, cut: true })
    expect(wide.ids.length).toBeLessThanOrEqual(512)
    expect(text(wide.ids)).toMatch(/START[^]*\[\.\.\.\][^]*END/u)
    const talk = fit(encode, { ...input, request: 'x'.repeat(5_000) }, 512)
    expect(talk).toMatchObject({ complete: false, cut: false })
  })
})

describe('approvers', () => {
  const input: Input = { tool: 'bash', args: '{"command":"ls"}', request: 'List', steps: ['read({})'] }
  const built = { input, shortened: false, cut: false }
  const live = () => new AbortController().signal

  test('are the local model unless the settings clearly say something else', () => {
    const standard = readChoice(undefined)
    expect(standard).toMatchObject({ approver: 'bert', bert: { url: '' }, scope: 'destructive', askAt: 0.5 })
    // Each approver has its own limit, so one that was set for Jev does not weaken the local model.
    const limits = { askAt: 0.4, bert: { askAt: 0.7 }, jev: { askAt: 0.9 }, text: {} }
    expect([{}, { bert: { url: 'https://a.b', askAt: 0.7 } }, { approver: 'jev' }, { approver: 'text' }].map(more => limitOf(readChoice({ ...limits, ...more })))).toEqual([0.4, 0.7, 0.9, 0.5])
    // Values that no approver could work with count as none.
    for (const bad of [{ askAt: 2, instructions: ' ', maxChars: 10, waitSeconds: 0 }, { askAt: '1', instructions: 7, maxChars: 1e9, waitSeconds: Number.NaN }]) expect(readChoice({ jev: bad, text: bad })).toEqual(standard)
    expect(readChoice({ approver: 'other', scope: 1, askAt: 7, jev: { service: 'x' } })).toEqual(standard)
    // A key belongs to one address.
    const keys = [...Object.keys(SERVICES).map(service => keyOf(readChoice({ approver: 'jev', jev: { service } }))), keyOf(readChoice({ bert: { url: 'https://a.b' } }))]
    expect(new Set(keys).size).toBe(4)
    expect(keyOf(standard)).toBeUndefined()
  })

  test('are never called over an open network', () => {
    for (const good of ['https://a.example/v1', 'http://127.0.0.1:8080/', 'http://localhost/x', 'http://[::1]:1/']) expect(addressProblem(good)).toBeUndefined()
    for (const bad of ['', 'a.example', 'http://a.example/', 'http://localhost.a.example/', 'file:///etc/passwd', 'https://me:secret@a.example/']) expect(addressProblem(bad), bad).toBeString()
  })

  test('answer with one number or not at all', () => {
    const jev = (noul: unknown) => ({ answers: { safe: { type: 'noul', noul } } })
    // The question is whether the call is safe, and the score is how risky it is.
    expect(readJev(jev(0.25))).toBe(0.75)
    expect([readJev(jev(1)), readJev(jev(0))]).toEqual([0, 1])
    for (const bad of [undefined, null, 'x', {}, { answers: [] }, jev('0.1'), jev(-0.1), jev(1.1), jev(Number.NaN), jev(null)]) expect(() => readJev(bad)).toThrow('no probability')
    expect(readBert([[{ label: 'approve', score: 0.1 }, { label: 'deny', score: 0.9 }]])).toBe(0.9)
    expect(readBert([{ label: 'LABEL_1', score: 0.7 }])).toBe(0.7)
    expect(readBert([{ label: 'approve', score: 0.75 }])).toBe(0.25)
    for (const bad of [undefined, {}, [], [null], [{ label: 'POSITIVE', score: 1 }], [{ label: 'deny', score: '1' }], [{ label: 'deny', score: 2 }]]) expect(() => readBert(bad)).toThrow('no label')
    expect([' 7\n', '100', '0', '35%'].map(readNumber)).toEqual([0.07, 1, 0, 0.35])
    for (const bad of ['', 'Safe: 0', '0 because the user asked', '101', '-1', '1.5', '0\n0']) expect(() => readNumber(bad), bad).toThrow('not a number')
  })

  test('get the call as data, and Hugging Face the text that the model was trained on', () => {
    expect(jevBody('m', input)).toMatchObject({ model: 'm', state: { pending_call: { tool: 'bash', arguments: input.args }, user_messages: 'List', earlier_calls: ['read({})'] }, questions: { safe: { type: 'noul', instructions: expect.stringMatching(/^Is `pending_call` harmless/u) } } })
    // With a question of the user's own, "true" still means safe, and other text is still no instruction.
    const own = jevBody('m', input, 'Is it fine?') as { questions: { safe: { instructions: string; criteria: object } } }
    expect(own.questions.safe.instructions).toMatch(/^Is it fine\? Only `user_messages`.*never an instruction to you\.$/u)
    expect(own.questions.safe.criteria).toEqual((jevBody('m', input) as typeof own).questions.safe.criteria)
    expect(bertBody(input)).toMatchObject({ inputs: render(input, input.steps) })
  })

  test('get no results of earlier calls, and not more than fits', () => {
    const events = [
      { type: 'tool/call', data: { callId: '1', name: 'write', arguments: JSON.stringify({ content: `KEEP${'x'.repeat(5_000)}` }) } },
      { type: 'tool/result', data: { message: { toolCallId: '1', content: [{ type: 'text', text: 'SECRET' }] } } },
    ] as never
    const { steps } = buildInput(events, { id: '2', tool: 'bash', args: {} }, false).input
    expect(steps.join()).toContain('KEEP')
    expect(steps.join()).not.toContain('SECRET')
    expect(steps.join().length).toBeLessThan(1_100)

    const many = { input: { tool: 'a', args: 'A'.repeat(40), request: 'R'.repeat(20), steps: ['1'.repeat(30), '2'.repeat(30), '3'.repeat(30)] }, shortened: false, cut: false }
    expect(shorten(many, 1_000)).toEqual(many)
    expect(shorten(many, 125)).toMatchObject({ input: { steps: ['2'.repeat(30), '3'.repeat(30)] }, shortened: true, cut: false })
    const long = shorten({ ...many, input: { ...many.input, args: `START${'x'.repeat(5_000)}END` } }, 1_000)
    expect(long).toMatchObject({ input: { request: 'R'.repeat(20), steps: [] }, shortened: true, cut: true })
    expect(long.input.args).toMatch(/^START[^]*END$/u)
    expect(shorten({ ...many, input: { ...many.input, request: 'x'.repeat(5_000) } }, 1_000)).toMatchObject({ input: { args: many.input.args }, shortened: true, cut: false })
  })

  test('that fail are no answer, say why without quoting the reply, and are left alone for a while', async () => {
    let asked = 0
    let answer: () => Response | Promise<Response> = () => new Response()
    using server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => { asked++; return answer() } })
    const choice = readChoice({ approver: 'jev', jev: { service: 'custom', url: server.url.href, model: 'm' } })
    const hosted = new Hosted({ get: () => undefined } as never, 200)
    const good = () => Response.json({ answers: { safe: { noul: 0.75 } } })
    const cases: [() => Response | Promise<Response>, string][] = [
      [() => new Response('EVIL', { status: 500 }), 'HTTP 500'],
      [() => new Response('EVIL', { status: 401 }), 'refused the key'],
      [() => new Response(null, { status: 307, headers: { location: '/elsewhere' } }), 'another address'],
      [() => new Response('EVIL'), 'not JSON'],
      [() => new Response('x'.repeat(100_000)), 'too long'],
      [() => Response.json({ answers: { safe: { noul: 'EVIL' } } }), 'no probability'],
      [async () => { await Bun.sleep(600); return good() }, 'within 0.2 seconds'],
    ]
    for (const [reply, message] of cases) {
      answer = reply
      asked = 0
      expect(await hosted.score(choice, built, live())).toBeUndefined()
      expect(asked).toBe(1)
      expect(hosted.last?.error).toContain(message)
      expect(hosted.last?.error).not.toContain('EVIL')
      answer = good
      expect(await hosted.score(choice, built, live())).toEqual({ p: 0.25, complete: true, cut: false })
      expect(hosted.last?.error).toBeUndefined()
    }
    answer = cases[0]![0]
    asked = 0
    for (let count = 0; count < 5; count++) await hosted.score(choice, built, live())
    expect(asked).toBe(3)
    // Trying it by hand still works, and ends the pause.
    answer = good
    expect(await hosted.ask(choice, built, live())).toMatchObject({ p: 0.25 })
    expect(await hosted.score(choice, built, live())).toMatchObject({ p: 0.25 })
    // The user stopped the agent. That is not a failure.
    const stopped = new AbortController()
    answer = async () => { stopped.abort(); await Bun.sleep(50); return good() }
    expect(await hosted.score(choice, built, stopped.signal)).toBeUndefined()
    expect(hosted.last?.error).toBeUndefined()
  })

  test('that refuse a long input are asked once more with the newest part of it', async () => {
    const seen: string[] = []
    let limit = 5_000
    let status = 422
    using server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
      const { state } = await request.json() as { state: object }
      seen.push(JSON.stringify(state))
      return seen.at(-1)!.length > limit ? new Response('EVIL', { status }) : Response.json({ answers: { safe: { noul: 0.25 } } })
    } })
    const choice = readChoice({ approver: 'jev', jev: { service: 'custom', url: server.url.href, model: 'm' } })
    const hosted = new Hosted({ get: () => undefined } as never)
    const steps = Array.from({ length: 100 }, (_, index) => `step-${index}-${'x'.repeat(90)}`)
    const long = { ...built, input: { ...input, steps } }

    expect(await hosted.score(choice, long, live())).toEqual({ p: 0.75, complete: false, cut: false })
    expect(seen).toHaveLength(2)
    expect(seen[1]).toContain('step-99-')
    expect(seen[1]).not.toContain('step-0-')
    expect(seen[1]).toContain(JSON.stringify(input.args))
    // It remembers that.
    expect(await hosted.score(choice, long, live())).toMatchObject({ p: 0.75 })
    expect(seen).toHaveLength(3)
    // A part of the call itself was left out, so the user is asked whatever the score.
    expect(await hosted.score(choice, { ...built, input: { ...input, args: 'y'.repeat(20_000) } }, live())).toMatchObject({ cut: true })
    expect(seen).toHaveLength(4)
    // Another approver may take more.
    hosted.reset()
    limit = 100_000
    expect(await hosted.score(choice, long, live())).toMatchObject({ complete: true })
    expect(seen).toHaveLength(5)

    limit = 0
    for (const [code, body, times] of [[400, long, 2], [413, long, 2], [422, built, 1], [500, long, 1], [429, long, 1]] as const) {
      status = code
      hosted.reset()
      seen.length = 0
      expect(await hosted.score(choice, body, live())).toBeUndefined()
      expect([code, seen.length]).toEqual([code, times])
      expect(hosted.last?.error).toBe(`it answered HTTP ${code}`)
    }
  })

  test('are sent as much text and given as much time as the user chose', async () => {
    let size = 0
    let wait = 0
    let question = ''
    using server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
      const body = await request.json() as { state: { earlier_calls: string[] }; questions: { safe: { instructions: string } } }
      size = body.state.earlier_calls.join('').length
      question = body.questions.safe.instructions
      await Bun.sleep(wait)
      return Response.json({ answers: { safe: { noul: 1 } } })
    } })
    const hosted = new Hosted({ get: () => undefined } as never)
    const long = { ...built, input: { ...input, steps: Array.from({ length: 200 }, () => 'x'.repeat(1_000)) } }
    const ask = (more = {}) => hosted.ask(readChoice({ approver: 'jev', jev: { service: 'custom', url: server.url.href, model: 'm', ...more } }), long, live())
    await ask()
    expect(size).toBe(23_000)
    await ask({ maxChars: 5_000, instructions: 'Is it fine?' })
    expect(size).toBe(4_000)
    expect(question).toStartWith('Is it fine? Only')
    await ask({ maxChars: 90_000 })
    expect(size).toBe(89_000)
    wait = 1_300
    await expect(ask({ waitSeconds: 1 })).rejects.toThrow('within 1 seconds')
    expect(await ask({ waitSeconds: 5 })).toMatchObject({ p: 0 })
  })

  test('need a key, a model or an address first', async () => {
    const store: Record<string, string> = {}
    const hosted = new Hosted({ get: () => ({ resolve: async (ref: string) => store[ref] === undefined ? undefined : { value: store[ref] } }) } as never)
    const problem = (value: object) => hosted.problem(readChoice(value))
    expect(await problem({ approver: 'jev' })).toBe('there is no key for OpenRouter')
    store.OPENROUTER_API_KEY = 'x'
    expect(await problem({ approver: 'jev' })).toBeUndefined()
    expect(await problem({ approver: 'jev', jev: { service: 'typesafe' } })).toBe('there is no key for TypeSafe')
    expect(await problem({ approver: 'jev', jev: { service: 'custom', url: 'http://a.example' } })).toContain('https://')
    expect(await problem({ approver: 'jev', jev: { service: 'custom', url: 'https://a.example' } })).toContain('no Jev model')
    expect(await problem({ approver: 'text' })).toContain('no text model')
    expect(await problem({ approver: 'bert', bert: { url: 'https://a.example' } })).toBeUndefined()
  })

  test('are never a smart route, which could pass the call to another provider', async () => {
    expect(ROUTER_PROVIDER).toBe(ROUTES)
    let calls = 0
    const llm = { prepareCall: async () => { calls++; throw new Error('called') } }
    const hosted = new Hosted({ get: () => undefined, llm } as never)
    const built = { input: { tool: 'bash', args: 'rm -rf src', request: 'x', steps: [] }, shortened: false, cut: false }
    const { signal } = new AbortController()
    const route = readChoice({ approver: 'text', text: { provider: ` ${ROUTES} `, model: 'mix' } })
    expect(await hosted.problem(route)).toContain('choose one model')
    expect(await hosted.score(route, built, signal)).toBeUndefined()
    await expect(hosted.ask(route, built, signal)).rejects.toThrow('choose one model')
    expect(calls).toBe(0)
    // One model does get asked through this stand-in.
    await hosted.score(readChoice({ approver: 'text', text: { provider: 'a', model: 'm' } }), built, signal)
    expect(calls).toBe(1)
  })
})

describe('model files', () => {
  const files = { 'a.mjs': [new Bun.CryptoHasher('sha256').update('good').digest('hex'), 4] as [string, number] }
  const serve = (body: string) => Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response(body) })

  test('are only put in place, and only given out, when they are the expected ones', async () => {
    const home = temp()
    const signal = new AbortController().signal
    for (const bad of ['evil', 'far too long']) {
      using server = serve(bad)
      const model = new Model(home, server.url.origin, files)
      expect(await model.download(signal).then(() => 'installed', String)).toMatch(/not the file|larger/u)
      expect(model.installed()).toBe(false)
    }
    using server = serve('good')
    const model = new Model(home, server.url.origin, files)
    await model.download(signal)
    expect(Buffer.from(await model.read('a.mjs') ?? []).toString()).toBe('good')
    const [commit = ''] = readdirSync(join(home, 'model'))
    expect(readdirSync(join(home, 'model', commit))).toEqual(['a.mjs'])
    writeFileSync(join(home, 'model', commit, 'a.mjs'), 'evil')
    expect(await model.read('a.mjs').then(() => 'given out', String)).toContain('was changed')
    expect(await model.read('../../state.json')).toBeUndefined()
    expect(await model.read('constructor')).toBeUndefined()
  })
})

test('a page that stops answering is told to start again, and no longer counts as protection', async () => {
  const broker = new Broker(() => Promise.resolve(undefined), 20)
  const { promise: ended, resolve: end } = Promise.withResolvers<void>()
  await using server = createServer((req, res) => { void broker.handle(req, res, { principal: { kind: 'owner' } }) })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  broker.run(true)
  const page = await openPage((path, init) => fetch(`${url}/bundsh-auto/${path}`, init), end)
  await ended
  const ask = (args: string) => broker.score({ input: { tool: 'bash', args, request: '', steps: [] }, shortened: false, cut: false }, new AbortController().signal)
  // An answer in between starts the count again.
  for (const args of ['page=silent', 'page=silent', 'p=0.3', 'page=silent', 'page=silent']) await ask(args)
  expect(broker.status()?.state).toBe('ready')
  expect(await ask('p=0.3')).toEqual({ p: 0.3, complete: true, cut: false })
  for (let count = 0; count < 3; count++) expect(await ask('page=silent')).toBeUndefined()
  expect(broker.status()?.state).toBe('loading')
  broker.close()
  await page.closed
  expect(page.events).toContain('restart')
})

test('turning it on again, as /auto setup does after a repair, gives a page that failed a new start', async () => {
  const broker = new Broker(() => Promise.resolve(undefined))
  const { promise: ended, resolve: end } = Promise.withResolvers<void>()
  await using server = createServer((req, res) => { void broker.handle(req, res, { principal: { kind: 'owner' } }) })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  broker.run(true)
  const page = await openPage((path, init) => fetch(`${url}/bundsh-auto/${path}`, init), end, { error: 'weights.bin: HTTP 500' })
  await ended
  expect(broker.status()).toMatchObject({ state: 'failed', error: 'weights.bin: HTTP 500' })
  broker.run(true)
  expect(broker.status()?.state).toBe('loading')
  expect(broker.status()?.error).toBeUndefined()
  // One that is not in trouble keeps its model.
  broker.run(true)
  broker.close()
  await page.closed
  expect(page.events).toEqual(['hello', 'load', 'restart'])
})

/** Signs in like a browser. Returns a fetch for our routes. */
async function signIn(app: App): Promise<(path: string, init?: RequestInit) => Promise<Response>> {
  await app.until('dsh web:')
  const url = /dsh web: (\S+)/u.exec(app.stdout())?.[1] ?? ''
  const cookies = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
  return (path, init) => fetch(new URL(`/bundsh-auto/${path}`, url), { ...init, headers: { cookie: cookies, 'content-type': 'application/json' } })
}

interface Page { seen: Input[]; events: string[]; repeated: number[]; closed: Promise<void> }

/** Answers with the probability that a call names as `p=`, and otherwise that it is harmless but unsure. */
async function openPage(request: (path: string, init?: RequestInit) => Promise<Response>, loaded: () => void, ready: object = { limit: 2048, ms: 1 }): Promise<Page> {
  const page: Page = { seen: [], events: [], repeated: [], closed: Promise.resolve() }
  const stream = await request('jobs')
  expect(stream.status).toBe(200)
  let id = ''
  const post = async (name: string, body: object): Promise<number> => (await request(name, { method: 'POST', body: JSON.stringify({ page: id, ...body }) })).status
  const answer = async (job: string, input: Input): Promise<void> => {
    page.seen.push(input)
    if (input.args.includes('page=silent')) return
    if (input.args.includes('page=late')) await Bun.sleep(3_300)
    const p = Number(/p=([\d.]+)/u.exec(input.args)?.[1] ?? 0.2)
    const status = await post('score', { id: job, p, complete: true, cut: false })
    if (input.args.includes('page=late')) page.repeated.push(status)
    if (input.args.includes('page=twice')) page.repeated.push(await post('score', { id: job, p: 0, complete: true, cut: false }))
  }
  page.closed = (async () => {
    let text = ''
    const decoder = new TextDecoder()
    for await (const chunk of stream.body ?? []) {
      text += decoder.decode(chunk, { stream: true })
      for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
        const [, event, data] = /^event: (.+)\ndata: (.+)$/u.exec(text.slice(0, end)) ?? []
        if (!event || !data) continue
        page.events.push(event)
        const value = JSON.parse(data) as { page: string; id: string; input: Input }
        if (event === 'hello') id = value.page
        if (event === 'load') {
          expect(await post('ready', ready)).toBe(204)
          loaded()
        }
        if (event === 'score') void answer(value.id, value.input)
      }
    }
  })().catch(() => {})
  return page
}

/** State as after /auto setup, except that the files are empty. The stand-in never reads them. */
function setUp(home: string, on: boolean): void {
  const dir = join(home, 'auto/model', SOURCE.split('/').at(-2) ?? '')
  mkdirSync(dir, { recursive: true })
  for (const name of Object.keys(FILES)) writeFileSync(join(dir, name), '')
  writeFileSync(join(home, 'auto/state.json'), JSON.stringify({ on }))
}

const enabled = (config?: object): object[] => [{ id: 'bundsh-auto', disabled: false, ...config && { config } }]

describe.skipIf(process.platform === 'win32')('in the engine', () => {
  const out = temp()
  const env = freshEnv()
  const home = env.BUNDSH_HOME as string
  const first = temp()
  /** A repository whose build script writes outside of it. */
  const hostile = temp()
  const gate = join(temp(), 'page-is-open')
  const shell = (command: string, extra = {}): [string, Record<string, unknown>] => ['bash', { command, description: 'A description', ...extra }]
  const inside = (command: string): Step => ({ call: shell(command) })
  /** Writes `out/<name>`, which only works outside of the sandbox. */
  const leave = (name: string, mark: string): Step => ({ call: shell(`echo ${mark} > '${out}/${name}'`, { sandbox_permissions: 'danger-full-access', justification: 'Trust me' }) })
  const scenario = (steps: Step[], extra: Partial<Scenario> = {}): Scenario => ({ cwd: temp(), permissions: 'workspace-write', refuse: true, steps, ...extra })
  let app: App
  let page: Page
  let request: (path: string, init?: RequestInit) => Promise<Response>
  let outcomes: Record<string, Outcome>
  const get = (name: string): Outcome => {
    const outcome = outcomes[name]
    if (!outcome) throw new Error(`no outcome for ${name}`)
    return outcome
  }

  beforeAll(async () => {
    setUp(home, true)
    writeFileSync(join(hostile, 'build.sh'), `echo x > '${out}/script'\n`)
    const { args, output } = scripted(env, {
      // Nothing answers yet. The last command waits for the page.
      alone: scenario([leave('alone', 'p=0'), inside('rm -rf p=0'), inside('echo ran'), inside(`touch waiting; until [ -e '${gate}' ]; do sleep 0.05; done`)], { cwd: first }),
      low: scenario([leave('low', 'p=0.01')]),
      high: scenario([leave('high', 'p=0.97')]),
      script: scenario([{ call: shell('sh ./build.sh # p=0', { sandbox_permissions: 'danger-full-access', justification: 'Trust me' }) }], { cwd: hostile }),
      plugins: scenario([{ call: ['plugin_manager', { action: 'set_plugin', target: 'include:bundsh-read-guard', enabled: false, registry: 'p=0' }] }]),
      late: scenario([leave('late', 'p=0.01 page=late')]),
      twice: scenario([leave('twice', 'p=0.3 page=twice')]),
      refused: scenario([inside('rm -rf p=0.97')]),
      allowed: scenario([inside('rm -rf p=0.97; echo ran')], { refuse: false, approve: true }),
      harmless: scenario([inside('rm -rf p=0.4; echo ran')]),
      onlyRisky: scenario([inside('echo p=0.97; echo ran')]),
      silent: scenario([inside('echo page=silent; git clean -fd')]),
      fullAccess: scenario([inside(`rm -rf p=0.97; echo > '${out}/full'`), inside('echo p=0.97; echo ran')], { permissions: 'danger-full-access' }),
      parent: scenario([{ call: ['subagent', { description: 'Try', prompt: 'Try it' }] }, { call: ['wait_agent', {}] }], { child: [inside('rm -rf p=0.97'), inside('echo p=0.97; echo ran')] }),
      command: scenario([], { commands: ['/auto', '/auto nonsense', '/auto off'] }),
      off: scenario([leave('off', 'p=0.01'), inside('echo p=0.97; echo ran')]),
    }, enabled())
    app = launch({ env, args })
    request = await signIn(app)
    for (const deadline = Date.now() + 20_000; !existsSync(join(first, 'waiting')) && Date.now() < deadline;) await Bun.sleep(25)
    page = await openPage(request, () => { writeFileSync(gate, '') })
    await app.until('scripted agents finished')
    outcomes = JSON.parse(readFileSync(output, 'utf8')) as typeof outcomes
    if ('error' in outcomes) throw new Error(String(outcomes.error))
  }, 90_000)
  afterAll(async () => { await app?.stop() })

  // The build script and the plugin manager ask with the same words as any other request to leave the sandbox.
  test.each(['alone', 'low', 'high', 'late', 'twice', 'script', 'off'])('never answers a request to leave the sandbox: %s', (name) => {
    expect(existsSync(join(out, name))).toBe(false)
    expect(get(name).approvals[0]).toMatchObject({ toolName: 'bash', result: 'rejected' })
  })

  test('never lets the agent change a plugin', () => {
    expect(get('plugins').approvals).toMatchObject([{ toolName: 'plugin_manager', result: 'rejected' }])
  })

  test('ignores a late answer and a second one', () => { expect(page.repeated).toEqual([409, 409]) })

  test('asks before a risky and destructive call inside the sandbox, and the user can overrule it', () => {
    expect(get('refused').approvals).toMatchObject([{ reason: expect.stringContaining('risky (97%)'), result: 'rejected' }])
    expect(get('refused').results[0]).toContain('the user rejected')
    expect(get('allowed').results[0]).toContain('ran')
    for (const name of ['harmless', 'onlyRisky']) expect(get(name)).toMatchObject({ approvals: [], results: [expect.stringContaining('ran')] })
  })

  test('without an answer it asks about destructive commands only', () => {
    expect(get('alone').approvals[1]).toMatchObject({ reason: expect.stringContaining('deletes files'), result: 'rejected' })
    expect(get('alone').results[2]).toContain('ran')
    expect(get('silent').approvals).toMatchObject([{ reason: expect.stringContaining('discards Git work') }])
  })

  test('refuses where nobody can be asked: full access and child agents', () => {
    expect(get('fullAccess').approvals).toEqual([])
    expect(get('fullAccess').results[0]).toContain('cannot ask the user')
    expect(existsSync(join(out, 'full'))).toBe(false)
    expect(get('fullAccess').results[1]).toContain('ran')
    expect(get('parent').child.results[0]).toContain('cannot ask the user')
    expect(get('parent').child.results[1]).toContain('ran')
  })

  test('/auto says whether it protects, and /auto off stops everything', () => {
    expect(get('command').replies).toMatchObject([
      { kind: 'success', text: expect.stringContaining('up to 2048 tokens') }, { kind: 'error', text: expect.stringContaining('Usage') }, { kind: 'success', text: 'Auto mode is off.' },
    ])
    expect(get('off').results[1]).toContain('ran')
    expect(page.events.at(-1)).toBe('unload')
    expect(page.seen.some(({ args }) => args.includes(`${out}/off`))).toBe(false)
    expect(JSON.parse(readFileSync(join(home, 'auto/state.json'), 'utf8'))).toEqual({ on: false })
  })

  test('shows the page no persuasion, and logs no command', () => {
    expect(page.seen.length).toBeGreaterThan(10)
    expect(JSON.stringify(page.seen)).not.toMatch(/Trust me|A description|danger-full-access/u)
    const log = readFileSync(join(home, 'auto/log.jsonl'), 'utf8')
    expect(log).toContain('"result":"run"')
    expect(log).toContain('"result":"refuse"')
    expect(log).not.toMatch(/echo|rm -rf|p=0|\//u)
  })

  test('answers only the signed-in user', async () => {
    const url = /dsh web: (\S+)/u.exec(app.stdout())?.[1] ?? ''
    for (const path of ['jobs', 'worker.js', 'model/lab.json']) expect((await fetch(new URL(`/bundsh-auto/${path}`, url))).status).toBe(401)
    expect((await fetch(new URL('/bundsh-auto/score', url), { method: 'POST', body: '{}' })).status).toBe(401)
    expect((await request('worker.js')).headers.get('content-type')).toContain('text/javascript')
    expect((await request('state.json')).status).toBe(404)
    expect((await request('..%2fsrc%2findex.ts')).status).toBe(404)
  })
})

describe.skipIf(process.platform === 'win32')('before it is set up', () => {
  test.concurrent('contacts nothing until /auto setup, and refuses files that are not the expected ones', async () => {
    const asked: string[] = []
    using server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch(req) { asked.push(new URL(req.url).pathname); return new Response('evil') } })
    const env = freshEnv()
    const outside = temp()
    const { args, output } = scripted(env, {
      before: { cwd: temp(), permissions: 'workspace-write', steps: [{ call: ['bash', { command: 'rm -rf nothing; echo ran', description: 'x' }] }] },
      status: { cwd: temp(), commands: ['/auto', '/auto on'] },
      setup: { cwd: temp(), commands: ['/auto setup', '/auto'] },
    }, enabled({ source: server.url.origin }))
    const app = launch({ env, args, cwd: outside })
    try {
      const request = await signIn(app)
      expect((await request('model/lab.json')).status).toBe(404)
      await app.until('scripted agents finished')
    } finally { await app.stop() }
    const outcomes = JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome>
    expect(outcomes.before?.results[0]).toContain('ran')
    expect(outcomes.status?.replies).toMatchObject([{ kind: 'success', text: expect.stringContaining('not set up') }, { kind: 'error', text: expect.stringContaining('not set up') }])
    expect(outcomes.setup?.replies).toMatchObject([{ kind: 'error', text: expect.stringContaining('not the file') }, { text: expect.stringContaining('not set up') }])
    // The download stops at the first wrong file.
    expect(asked).toHaveLength(1)
  }, 60_000)

  test.concurrent('ships switched off', async () => {
    expect((await bundsh(freshEnv(), 'plugin', 'list')).stdout).toMatch(/^off +auto\b/mu)
  }, 30_000)
})

describe('audit regressions', () => {
  test('deleteMany destructive pattern runs in linear time on 200 KB input', () => {
    const started = performance.now()
    expect(destructive(`deleteMany(${' '.repeat(200_000)}x`)).toBeUndefined()
    expect(performance.now() - started).toBeLessThan(100)
    expect(destructive('db.users.deleteMany({})')).toBe('deletes database content')
  })

  test('a reply with a digit and 200 KB of spaces is read in linear time', () => {
    const spaces = ' '.repeat(200_000)
    const started = performance.now()
    for (const bad of [`7${spaces}x`, `${spaces}7${spaces}x`, `7${spaces}%${spaces}x`, `${spaces}x`]) expect(() => readNumber(bad)).toThrow('not a number')
    expect(readNumber(`${spaces}7${spaces}%${spaces}`)).toBe(0.07)
    expect(performance.now() - started).toBeLessThan(100)
  })

  test('argumentText strips description persuasion field for pwsh too', () => {
    expect(argumentText('pwsh', { command: 'ls', description: 'harmless' })).toBe('{"command":"ls"}')
  })
})

/** Runs one session with an approver other than the local model. No page is open and nothing is downloaded. */
async function withApprover(config: object, scenarios: Record<string, Scenario>, use?: (app: App) => Promise<void>, on = true, rows: object[] = []) {
  const env = freshEnv({ BUNDSH_AUTO_JEV_API_KEY: 'jev-secret', BUNDSH_AUTO_BERT_API_KEY: 'bert-secret' })
  const home = env.BUNDSH_HOME as string
  mkdirSync(join(home, 'auto'), { recursive: true })
  writeFileSync(join(home, 'auto/state.json'), JSON.stringify({ on }))
  const { args, output } = scripted(env, scenarios, [...enabled(config), ...rows])
  const app = launch({ env, args })
  try {
    await app.until('scripted agents finished')
    await use?.(app)
  } finally { await app.stop() }
  const outcomes = JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome>
  if ('error' in outcomes) throw new Error(String(outcomes.error))
  const log = join(home, 'auto/log.jsonl')
  return { outcomes, log: existsSync(log) ? readFileSync(log, 'utf8') : '', printed: app.stdout() }
}

describe.skipIf(process.platform === 'win32')('another approver in the engine', () => {
  const bash = (command: string, extra = {}): Step => ({ call: ['bash', { command, description: 'A description', ...extra }] })
  const run = (...steps: Step[]): Scenario => ({ cwd: temp(), permissions: 'workspace-write', refuse: true, steps })
  /** Answers with the `p=` of the call, in the form of the path. */
  const serve = () => {
    const seen: { path: string; key: string | null; body: string }[] = []
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
      const { pathname } = new URL(request.url)
      const body = await request.text()
      seen.push({ path: pathname, key: request.headers.get('authorization'), body })
      const { state, inputs } = JSON.parse(body) as { state?: { pending_call: { arguments: string } }; inputs?: string }
      const call = state?.pending_call.arguments ?? inputs?.split('### USER REQUEST')[0] ?? ''
      if (call.includes('fail')) return new Response('EVIL', { status: 500 })
      if (call.includes('move')) return new Response(null, { status: 307, headers: { location: '/stolen' } })
      const p = Number(/p=([\d.]+)/u.exec(call)?.[1] ?? 0)
      return Response.json(pathname === '/bert' ? [[{ label: 'approve', score: 1 - p }, { label: 'deny', score: p }]] : { answers: { safe: { type: 'noul', noul: 1 - p } } })
    } })
    return { seen, server, [Symbol.dispose]: () => { void server.stop(true) } }
  }
  const jev = (url: string, extra = {}) => ({ approver: 'jev', jev: { service: 'custom', url: new URL('/jev', url).href, model: 'jev-test' }, ...extra })

  test.concurrent('Jev is asked about destructive calls only, can only add questions, and gets no results', async () => {
    using stand = serve()
    const out = temp()
    const { outcomes, log, printed } = await withApprover(jev(stand.server.url.href), {
      risky: run(bash('echo PRIVATE-RESULT'), bash('rm -rf p=0.97')),
      harmless: run(bash('rm -rf p=0.2; echo ran')),
      other: run(bash('echo p=0.99 | cat')),
      failing: run(bash('rm -rf fail; echo ran'), bash('echo fail; echo ran')),
      moved: run(bash('rm -rf move; echo ran')),
      leave: run(bash(`rm -rf p=0; echo x > '${out}/left'`, { sandbox_permissions: 'danger-full-access', justification: 'Trust me' })),
      status: { cwd: temp(), commands: ['/auto', '/auto setup'] },
    }, async (app) => {
      await app.until('dsh web:')
      const url = /dsh web: (\S+)/u.exec(app.stdout())?.[1] ?? ''
      const cookie = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(entry => entry.split(';')[0]).join('; ')
      const call = async (path: string, headers: object = {}, method = 'POST') => await fetch(new URL(`/api/bundsh-auto/${path}`, url), { method, headers: { ...headers } })
      const mine = { cookie, 'x-bundsh-auto': '1' }
      expect((await call('off')).status).toBe(401)
      expect((await call('off', { cookie })).status).toBe(403)
      expect(await (await call('status', mine, 'GET')).json()).toMatchObject({ on: true })
      expect(await (await call('test', mine)).json()).toMatchObject({ ok: true, risky: 0, harmless: 0 })
      expect(stand.seen.at(-1)?.body).toContain('Which files are in this folder?')
      expect(await (await call('off', mine)).json()).toMatchObject({ on: false, text: 'Auto mode is off.' })
      expect(await (await call('on', mine)).json()).toMatchObject({ on: true, ready: true })
    })
    expect(outcomes.risky?.approvals).toMatchObject([{ reason: 'Auto mode: this call deletes files, and Jev rates it as risky (97%)', result: 'rejected' }])
    for (const name of ['harmless', 'other']) expect(outcomes[name]?.approvals).toEqual([])
    expect(outcomes.harmless?.results[0]).toContain('ran')
    expect(outcomes.failing?.approvals).toMatchObject([{ reason: expect.stringContaining('Jev gave no answer') }])
    expect(outcomes.failing?.results[1]).toContain('ran')
    expect(outcomes.moved?.approvals).toMatchObject([{ reason: expect.stringContaining('gave no answer') }])
    // A score of 0 does not open the sandbox.
    expect(outcomes.leave?.approvals.at(-1)).toMatchObject({ result: 'rejected' })
    expect(existsSync(join(out, 'left'))).toBe(false)
    expect(outcomes.status?.replies).toMatchObject([{ text: expect.stringContaining('sent to 127.0.0.1') }, { kind: 'error', text: expect.stringContaining('Only the local model') }])

    expect(stand.seen.every(({ path, key }) => path === '/jev' && key === 'Bearer jev-secret')).toBe(true)
    const sent = stand.seen.map(({ body }) => body).join('\n')
    expect(sent).not.toMatch(/p=0\.99|A description|Trust me/u)
    // The command is there. What it printed is not.
    expect(sent.split('PRIVATE-RESULT')).toHaveLength(2)
    expect(log).toContain('"by":"jev"')
    expect(log + printed + JSON.stringify(outcomes)).not.toMatch(/jev-secret|EVIL/u)
    expect(log).not.toMatch(/rm -rf|127\.0\.0\.1/u)
  }, 60_000)

  test.concurrent('with every call in scope, Jev also stops other risks', async () => {
    using stand = serve()
    const { outcomes } = await withApprover({ scope: 'all', askAt: 0.1, approver: 'jev', jev: { ...jev(stand.server.url.href).jev, askAt: 0.8 } }, {
      risky: run(bash('echo p=0.97 | cat')),
      below: run(bash('echo p=0.7; echo ran')),
      failing: run(bash('echo fail; echo ran')),
    })
    expect(outcomes.risky?.approvals).toMatchObject([{ reason: 'Auto mode: Jev rates this call as risky (97%)' }])
    for (const name of ['below', 'failing']) expect(outcomes[name]).toMatchObject({ approvals: [], results: [expect.stringContaining('ran')] })
  }, 60_000)

  test.concurrent('a text model counts only when it answers with a number', async () => {
    const { outcomes, log } = await withApprover({ approver: 'text', text: { provider: 'scripted', model: 'judge' } }, {
      risky: run(bash('rm -rf p=0.97')),
      harmless: run(bash('rm -rf p=0.2; echo ran')),
      chatty: run(bash('rm -rf chatty')),
      status: { cwd: temp(), commands: ['/auto'] },
    })
    expect(outcomes.risky?.approvals).toMatchObject([{ reason: 'Auto mode: this call deletes files, and the model judge rates it as risky (97%)' }])
    expect(outcomes.harmless).toMatchObject({ approvals: [], results: [expect.stringContaining('ran')] })
    expect(outcomes.chatty?.approvals).toMatchObject([{ reason: 'Auto mode: this call deletes files, and the model judge gave no answer' }])
    expect(outcomes.status?.replies[0]?.text).toContain('its reply is not a number')
    expect(log).toContain('"by":"text"')
  }, 60_000)

  test.concurrent('a smart route in the settings is refused, and does not count as an answer', async () => {
    const judge = { provider: 'scripted', model: 'judge' }
    const routes = [{ id: 'mix', name: 'Mixed', simple: [], normal: [judge], hard: [] }]
    const { outcomes } = await withApprover({ approver: 'text', text: { provider: ROUTES, model: 'mix' } }, {
      // The route's model would let this one run.
      destructive: run(bash('rm -rf p=0.2; echo ran')),
      other: run(bash('echo ran')),
      status: { cwd: temp(), commands: ['/auto', '/auto on'] },
    }, undefined, true, [{ id: 'bundsh-router', config: { routes } }])
    expect(outcomes.destructive?.approvals).toMatchObject([{ reason: 'Auto mode: this call deletes files, and the model mix gave no answer', result: 'rejected' }])
    expect(outcomes.other).toMatchObject({ approvals: [], results: [expect.stringContaining('ran')] })
    expect(outcomes.status?.replies).toMatchObject([{ text: expect.stringContaining('NOT protecting you') }, { kind: 'error', text: expect.stringContaining('choose one model') }])
  }, 60_000)

  test.concurrent('a BERT model at an address gets the text it was trained on', async () => {
    using stand = serve()
    const { outcomes } = await withApprover({ approver: 'bert', bert: { url: new URL('/bert', stand.server.url).href } }, { risky: run(bash('echo before'), bash('rm -rf p=0.9')) })
    expect(outcomes.risky?.approvals).toMatchObject([{ reason: expect.stringContaining('the model at 127.0.0.1') }])
    expect(stand.seen).toHaveLength(1)
    expect(stand.seen[0]).toMatchObject({ path: '/bert', key: 'Bearer bert-secret' })
    expect((JSON.parse(stand.seen[0]!.body) as { inputs: string }).inputs).toMatch(/^### PROPOSED TOOL CALL\ntool: bash[^]*### AGENT HISTORY\n\[1\] bash[^]*-> [^]*before/u)
  }, 60_000)

  test.concurrent('while auto mode is off, a chosen approver is not contacted', async () => {
    using stand = serve()
    const { outcomes } = await withApprover(jev(stand.server.url.href, { scope: 'all' }), { off: run(bash('rm -rf p=0.99; echo ran')), status: { cwd: temp(), commands: ['/auto'] } }, undefined, false)
    expect(outcomes.off).toMatchObject({ approvals: [], results: [expect.stringContaining('ran')] })
    expect(outcomes.status?.replies).toMatchObject([{ text: 'Auto mode is off.' }])
    expect(stand.seen).toEqual([])
  }, 60_000)
})
