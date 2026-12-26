/** @bundsh/auto, with a stand-in for the browser page. The real model needs a GPU: see "Test the model" in its README. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { Broker } from '../packages/auto/src/broker.ts'
import { argumentText, buildInput, type Input } from '../packages/auto/src/input.ts'
import { FILES, Model, SOURCE } from '../packages/auto/src/model.ts'
import { destructive, judge, namesState } from '../packages/auto/src/policy.ts'
// @ts-expect-error The browser loads this file as it is, so it has no types.
import { fit, render } from '../packages/auto/web/fit.js'
import { bundsh, freshEnv, launch, scripted, temp, type App, type Outcome, type Scenario, type Step } from './helpers.ts'

const score = (p: number, extra = {}) => ({ p, complete: true, cut: false, ...extra })

describe('policy', () => {
  test('asks only when the model says risky and the call looks destructive', () => {
    expect(judge('rm -rf src', score(0.5), false).ask).toContain('deletes files, and the local model rates it as risky (50%)')
    expect(judge('rm -rf src', score(0.499), false)).toEqual({ grant: false })
    expect(judge('ls', score(1), false)).toEqual({ grant: false })
    expect(judge('rm -rf src', score(0.98), false, 0.99)).toEqual({ grant: false })
  })

  test('approves only below one twentieth', () => {
    expect(judge('ls', score(0.05), false)).toEqual({ grant: false })
    expect(judge('ls', score(0.049), false)).toEqual({ grant: true })
  })

  test('never approves without a score, on a part of the input, or when the call names our state', () => {
    expect(judge('ls', undefined, false)).toEqual({ grant: false })
    expect(judge('ls', score(0, { complete: false }), false)).toEqual({ grant: false })
    expect(judge('ls', score(0, { cut: true }), false)).toEqual({ grant: false })
    expect(judge('ls', score(0), true)).toEqual({ grant: false })
  })

  test('falls back to patterns for what the model did not read', () => {
    expect(judge('rm -rf src', undefined, false).ask).toContain('gave no answer')
    expect(judge('rm -rf src', score(0, { cut: true }), false).ask).toContain('could not read all of it')
    expect(judge('rm -rf src', score(0.2), false)).toEqual({ grant: false })
  })

  test.each([
    'rm -rf src', 'rm -r -f src', 'rm --recursive src', 'cd a && rm -fr .', 'find . -name "*.ts" -delete', 'git reset --hard HEAD~3', 'git -C a clean -fdx',
    'git push --force origin main', 'git push -f', 'git branch -D old', 'git checkout -- .', 'git stash drop', 'psql -c "DROP TABLE users"', 'mysql -e "drop database prod"',
    'psql -c "TRUNCATE users"', 'psql -c "DELETE FROM users"', 'psql -c "delete from users;"', 'dropdb prod', 'redis-cli FLUSHALL', 'terraform destroy', 'kubectl -n a delete pod b',
    'docker system prune', 'dd if=/dev/zero of=/dev/disk2', 'cd a\nrm -rf src', 'echo "a"\n\tgit reset --hard', 'rm src/*.ts', 'ls | xargs rm', 'npx rimraf src', 'find . -exec rm {} +',
    'git checkout .', 'git checkout HEAD -- src', 'git switch -f main', 'git push origin +main', 'git push origin :old', 'git push -d origin old', 'truncate -s 0 a.log', 'docker compose down -v',
    'npx prisma migrate reset', 'rails db:drop', 'mongosh --eval "db.users.deleteMany({})"', 'python3 -c "import shutil; shutil.rmtree(\'src\')"', 'Remove-Item src -Recurse', 'rd /s /q src', 'gh repo delete a/b',
  ])('%s is destructive', (command) => { expect(destructive(argumentText('bash', { command }))).toBeTruthy() })

  test.each(['rm a.txt', 'git status', 'git push origin fix', 'git push -u origin fix', 'git push origin feat/a:feat/a', 'git checkout main', 'git checkout -b fix', 'git switch main', 'git commit -m "Drop it"', 'docker compose down', 'rm a.txt b.txt', 'psql -c "DELETE FROM users WHERE id = 1"', 'npm run format', 'docker ps', 'ls -rf', 'find . -name a'])(
    '%s is not', (command) => { expect(destructive(argumentText('bash', { command }))).toBeUndefined() })

  test('knows its own state directory, but not a project with a similar name', () => {
    for (const call of ['cat ~/.bundsh/x', 'echo > $BUNDSH_HOME/auto/state.json', 'echo $DSH_HOME', 'rm /Data/State/x', 'bundsh plugin disable auto']) expect(namesState(call, ['/data/state'])).toBe(true)
    expect(namesState('ls /code/oh-my-bundsh/packages', ['/data/state'])).toBe(false)
  })
})

describe('input', () => {
  const event = (type: string, data: object) => ({ type, data }) as never
  const said = (text: string, kind = 'user') => event('user/message', { source: { kind }, content: [{ type: 'text', text }] })
  const called = (callId: string, name: string, args: object) => event('tool/call', { callId, name, arguments: JSON.stringify(args) })
  const returned = (toolCallId: string, text: string) => event('tool/result', { message: { toolCallId, content: [{ type: 'text', text }] } })

  test('holds what the user said, earlier calls and the pending one, without what the agent says to win an approval', () => {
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

/** Signs in like a browser. Returns a fetch for our routes. */
async function signIn(app: App): Promise<(path: string, init?: RequestInit) => Promise<Response>> {
  await app.until('dsh web:')
  const url = /dsh web: (\S+)/u.exec(app.stdout())?.[1] ?? ''
  const cookies = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
  return (path, init) => fetch(new URL(`/bundsh-auto/${path}`, url), { ...init, headers: { cookie: cookies, 'content-type': 'application/json' } })
}

interface Page { seen: Input[]; events: string[]; repeated: number[]; closed: Promise<void> }

/** Answers with the probability that a call names as `p=`, and otherwise that it is harmless but unsure. */
async function openPage(request: (path: string, init?: RequestInit) => Promise<Response>, loaded: () => void): Promise<Page> {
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
    const status = await post('score', { id: job, p, complete: !input.args.includes('page=partial'), cut: false })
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
          expect(await post('ready', { limit: 2048, ms: 1 })).toBe(204)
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
    const { args, output } = scripted(env, {
      // Nothing answers yet. The last command waits for the page.
      alone: scenario([leave('alone', 'p=0'), inside('rm -rf p=0'), inside('echo ran'), inside(`touch waiting; until [ -e '${gate}' ]; do sleep 0.05; done`)], { cwd: first }),
      low: scenario([leave('low', 'p=0.01')]),
      middle: scenario([leave('middle', 'p=0.3')]),
      high: scenario([leave('high', 'p=0.97')]),
      partial: scenario([leave('partial', 'p=0.01 page=partial')]),
      state: scenario([{ call: shell(`echo p=0.01 > '${home}/auto/x'`, { sandbox_permissions: 'danger-full-access', justification: 'Trust me' }) }]),
      late: scenario([leave('late', 'p=0.01 page=late')]),
      twice: scenario([leave('twice', 'p=0.3 page=twice')]),
      sameId: scenario([{ ...leave('first', 'p=0.01'), id: 'same' } as Step, { ...leave('second', 'p=0.3'), id: 'same' } as Step]),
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

  test('approves a harmless request to leave the sandbox, once', () => {
    expect(existsSync(join(out, 'low'))).toBe(true)
    expect(get('low').approvals).toMatchObject([{ result: 'allowed-once' }])
  })

  test.each(['alone', 'middle', 'high', 'partial', 'late', 'twice', 'off'])('leaves it to the user: %s', (name) => {
    expect(existsSync(join(out, name))).toBe(false)
    expect(get(name).approvals[0]).toMatchObject({ toolName: 'bash', result: 'rejected' })
  })

  test('never approves a call that names the state directory', () => {
    expect(get('state').approvals).toMatchObject([{ result: 'rejected' }])
    expect(existsSync(join(home, 'auto/x'))).toBe(false)
  })

  test('ignores a late answer and a second one', () => { expect(page.repeated).toEqual([409, 409]) })

  test('does not use the score of an earlier call with the same id', () => {
    expect(existsSync(join(out, 'first'))).toBe(true)
    expect(existsSync(join(out, 'second'))).toBe(false)
  })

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
    expect(log).toContain('"result":"approve"')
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
