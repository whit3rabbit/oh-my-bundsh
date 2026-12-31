import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createServer, type Server, type Socket } from 'node:net'
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { engineDir } from '../packages/launcher/src/engine.ts'
import { apply } from '../packages/herdr/src/index.ts'
import { Keyboard } from '../packages/herdr/src/keyboard.ts'
import { cli, engine, freshEnv, launch, launchInTerminal, runAgents, scripted, temp, type Outcome } from './helpers.ts'

interface Request { method: string; params: { pane_id: string; source: string; agent: string; seq: number; state?: string; resume_argv?: string[] } }

/** From the first agent to the last. Whether `idle` is sent before and after them depends on how long bundsh takes to start and stop. */
function ofAgents(states: string[]): string[] {
  const kept = [...states]
  if (kept[0] === 'idle') kept.shift()
  if (kept.at(-2) === 'idle') kept.splice(-2, 1)
  return kept
}

/** Stands in for Herdr's server. `answer` replaces the usual reply. */
async function herdr(answer = (socket: Socket, _count: number): void => { socket.end('{"id":"","result":{"type":"ok"}}\n') }) {
  const path = process.platform === 'win32' ? `bundsh-test-${crypto.randomUUID()}` : join(temp(), 'herdr.sock')
  const requests: Request[] = []
  let count = 0
  const server: Server = createServer((socket) => {
    let text = ''
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      text += String(chunk)
      if (!text.endsWith('\n')) return
      requests.push(JSON.parse(text) as Request)
      answer(socket, ++count)
    })
  })
  await new Promise<void>(resolve => { server.listen(process.platform === 'win32' ? `\\\\.\\pipe\\${path}` : path, resolve) })
  servers.push(server)
  return {
    env: { HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', HERDR_SOCKET_PATH: path },
    requests,
    states: () => requests.map(({ method, params }) => params.state ?? method),
    /** Without repeats: on a slow computer an answer can take more than the second that the plugin waits, and then it sends the state again. */
    statesOnce(): string[] { return this.states().filter((state, index, all) => state !== all[index - 1]) },
    statesOfAgents(): string[] { return ofAgents(this.statesOnce()) },
  }
}
const servers: Server[] = []
afterAll(() => { for (const server of servers) server.close() })

const RELEASE = 'pane.release_agent'
const pause = (seconds: number): [string, Record<string, unknown>] => ['bash', { command: `sleep ${seconds}`, description: 'Wait' }]

async function start(env: Record<string, string | undefined>, args: string[] = []): Promise<void> {
  const app = launch({ env, args })
  await app.until('dsh web:')
  await Bun.sleep(300)
  expect(await app.stop()).toBe(0)
  expect(app.stderr()).not.toMatch(/^bundsh-/mu)
}

test.concurrent('claims its pane before there is a session, and gives it back at the end', async () => {
  const pane = await herdr()
  await start(freshEnv(pane.env))
  expect(pane.statesOnce()).toEqual(['idle', RELEASE])
  for (const { params } of pane.requests) expect(params).toMatchObject({ pane_id: 'w1:p1', source: 'bundsh', agent: 'bundsh' })
  // Herdr would ignore a second bundsh in the same pane if its numbers started lower.
  await start(freshEnv(pane.env))
  expect(pane.statesOnce()).toEqual(['idle', RELEASE, 'idle', RELEASE])
  const numbers = pane.requests.map(({ params }) => params.seq)
  expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b))
}, 60_000)

test.concurrent('contacts nothing outside a Herdr pane', async () => {
  const pane = await herdr()
  await start(freshEnv({ ...pane.env, HERDR_ENV: '' }))
  await start(freshEnv({ ...pane.env, HERDR_PANE_ID: '' }))
  expect(pane.requests).toEqual([])
}, 60_000)

test.concurrent('starts and stops as usual when Herdr is gone, hangs or fails once', async () => {
  await start(freshEnv({ HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', HERDR_SOCKET_PATH: join(temp(), 'none.sock') }))
  await start(freshEnv((await herdr(() => {})).env))
  const flaky = await herdr((socket, count) => { socket.end(count === 1 ? '' : '{"id":"","result":{"type":"ok"}}\n') })
  await start(freshEnv(flaky.env))
  expect(flaky.states()).toEqual(['idle', 'idle', RELEASE])
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('tells Herdr how to start it again only if that opens the same bundsh', async () => {
  const [home, bin] = [temp(), temp()]
  for (const state of ['.bundsh', 'other']) {
    const installed = engineDir(join(home, state))
    mkdirSync(installed, { recursive: true })
    symlinkSync(engine, join(installed, 'dsh'))
  }
  const command = join(bin, 'bundsh')
  writeFileSync(command, '')
  chmodSync(command, 0o755)
  const resume = async (extra: Record<string, string>, args: string[] = []): Promise<unknown> => {
    const pane = await herdr()
    await start(freshEnv({ ...pane.env, HOME: home, PATH: `${bin}${delimiter}${process.env.PATH}`, BUNDSH_HOME: '', BUNDSH_DSH_BIN: '', ...extra }), args)
    expect(pane.states()).toEqual(['idle', RELEASE])
    return pane.requests[0]?.params.resume_argv
  }
  expect(await resume({}, ['--public-url', 'http://localhost/a'])).toEqual(['bundsh', '--public-url', 'http://localhost/a', '--no-open', '--port', '0'])
  // Herdr's limits: 64 parts, and 8192 bytes.
  expect(await resume({}, Array.from({ length: 32 }, () => ['--public-url', 'http://localhost/a']).flat())).toBeUndefined()
  expect(await resume({}, ['--public-url', `http://localhost/${'a'.repeat(8192)}`])).toBeUndefined()
  // Herdr refuses an apostrophe, and the state with it.
  expect(await resume({}, ['--public-url', "http://localhost/it's"])).toBeUndefined()
  expect(await resume({ BUNDSH_HOME: join(home, 'other') })).toBeUndefined()
  expect(await resume({ BUNDSH_DSH_BIN: engine })).toBeUndefined()
}, 60_000)

test.concurrent('shows working, and blocked while the user has to answer or approve', async () => {
  const ask = (id: string): [string, Record<string, unknown>] => ['ask_user_question', { questions: [{ id, header: 'Pick', question: 'Which?', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }] }]
  const pane = await herdr()
  const outcomes: Record<string, Outcome> = await runAgents({
    question: { cwd: temp(), thinks: 400, answers: ['A'], steps: [{ call: pause(0.4) }, { call: ask('one') }, { call: pause(0.4) }, { say: 'Done' }] },
    approval: { cwd: temp(), thinks: 400, approve: true, steps: [{ call: pause(0.4) }, { call: ['bash', { command: 'sleep 0.4', description: 'Wait', sandbox_permissions: 'danger-full-access', justification: 'Test' }] }, { say: 'Done' }] },
    instant: { cwd: temp(), answers: ['B'], steps: [{ call: pause(0.4) }, { call: ask('two') }, { call: pause(0.4) }, { say: 'Done' }] },
  }, pane.env)
  expect(outcomes.question?.asked).toHaveLength(1)
  expect(outcomes.instant?.asked).toHaveLength(1)
  // Nobody waited for the instant answer. No agent runs between two sessions, so a slow computer also reports `idle` there.
  expect(pane.statesOfAgents().join(' ')).toMatch(/^working blocked working( idle working)? blocked working( idle working)? pane\.release_agent$/u)
}, 60_000)

test.concurrent('keeps showing working while only a child agent is busy, until its parent has replied', async () => {
  const pane = await herdr()
  const { review } = await runAgents({
    review: {
      cwd: temp(),
      // As on a slow computer: both take longer than the plugin waits before it reports a state.
      closes: 500,
      // Also longer than the parent's reply, so /review-status has to wait for the report.
      saves: 1500,
      commands: ['/review Look at it', { until: 'child' }, { until: 'agent' }, '/review-status'],
      child: [{ call: pause(1) }, { say: 'Looks good' }],
      steps: [{ call: pause(0.4) }, { say: 'Done' }],
    },
  }, pane.env)
  expect(review?.child.results).toHaveLength(1)
  expect(review?.results).toHaveLength(1)
  expect(review?.replies.at(-1)?.text).toContain('Looks good')
  expect(pane.statesOfAgents()).toEqual(['working', RELEASE])
}, 60_000)

test.concurrent('keeps showing working while a dispatched task runs and closes, until its parent has replied', async () => {
  const pane = await herdr()
  const { task } = await runAgents({
    task: {
      cwd: temp(),
      closes: 500,
      commands: [{ send: 'Go' }, { until: 'agent' }, { until: 'agent' }],
      child: [{ call: pause(0.4) }, { say: 'Found it' }],
      steps: [{ call: ['dispatch_task', { title: 'Look', prompt: 'Look at it' }] }, { say: 'Waiting' }, { call: pause(0.4) }, { say: 'Done' }],
    },
  }, pane.env)
  expect(task?.child.results).toHaveLength(1)
  expect(task?.results).toHaveLength(2)
  expect(pane.statesOfAgents()).toEqual(['working', RELEASE])
}, 60_000)

test.concurrent('shows idle while a child agent has stopped with a message left, because nothing runs until it is woken', async () => {
  const pane = await herdr()
  const { review } = await runAgents({
    review: { cwd: temp(), parks: 500, commands: ['/review Look at it', { until: 'child' }, { until: 'agent' }], child: [{ call: pause(0.4) }, { say: 'Wait' }, { call: pause(0.4) }, { say: 'Looks good' }] },
  }, pane.env)
  expect(review?.child.heard).toHaveLength(2)
  expect(pane.statesOfAgents()).toEqual(['working', 'idle', 'working', RELEASE])
}, 60_000)

/** A terminal whose sessions repeat what they are told. */
function inTerminal(env: Record<string, string>, cwd = temp(), model = 'scripted') {
  const fresh = freshEnv(env)
  const { args } = scripted(fresh, {}, [{ id: 'agent-default-model', config: { provider: model, model } }])
  return launchInTerminal({ env: fresh, cwd, args })
}
/** The states that the desktop app read from the terminal's output. */
const programStatus = (output: string): string[] => [...output.matchAll(/\u001B\]7501;state=(\w+):app=bundsh\u001B\\/gu)].map(([, state]) => state as string)
const HINT = 'Type a message here'

test.concurrent.skipIf(process.platform === 'win32')('works on what is typed into its terminal, and replies there', async () => {
  const [pane, cwd] = [await herdr(), temp()]
  const app = inTerminal({ ...pane.env, HC_TERMINAL_ID: 't1' }, cwd)
  await app.until(HINT)
  await app.until('state=idle')
  // Both Herdrs send a message as a paste, then Enter.
  app.type('\u001B[200~<hc from="t2">Two\nlines</hc>\u001B[201~')
  app.type('\r')
  await app.until('You said <hc from="t2">Two\r\nlines</hc>')
  // The second message arrives while the first is worked on. Each gets its own turn, in the same session.
  app.type(`${JSON.stringify(pause(1))}\r`)
  await Bun.sleep(400)
  app.type('where\r')
  await app.until('You said where')
  app.type(`${JSON.stringify(['bash', { command: 'pwd > place', description: 'Look' }])}\r`)
  await app.until('You said ["bash",{"command":"pwd')
  expect(await Bun.file(join(cwd, 'place')).text()).toBe(`${cwd}\n`)
  app.type(`${JSON.stringify(['ask_user_question', { questions: [{ id: 'a', header: 'Pick', question: 'Which?', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }] }])}\r`)
  await app.until('Waiting for an answer in the Web UI.')
  await Bun.sleep(300)
  // Ctrl+C has to work although bundsh reads the keys itself.
  app.type('\u0003')
  expect(await app.exited).toBe(130)
  expect(app.restored()).toBe(true)
  const states = programStatus(app.stdout())
  expect(states[0]).toBe('idle')
  // A slow computer also shows `idle` between two turns, and then may skip the moment of work before the question.
  // Each display has its own timer, so only one of them may show it.
  const expected = /^working( idle working)*( idle)? blocked (clear|pane\.release_agent)$/u
  expect(ofAgents(states).join(' ')).toMatch(expected)
  expect(pane.statesOfAgents().join(' ')).toMatch(expected)
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('takes messages and writes its state to the terminal in a container, which has no socket', async () => {
  const app = inTerminal({ HERDR_ENV: '1' })
  await app.until(HINT)
  // Long enough to be shown: the reporter skips a state that ends within a moment.
  app.type(`${JSON.stringify(pause(1))}\r`)
  await app.until('You said ["bash",')
  await Bun.sleep(300)
  expect(await app.stop()).toBe(0)
  expect(programStatus(app.stdout())).toEqual(['idle', 'working', 'idle', 'clear'])
}, 60_000)

test.concurrent('sends a state again that Herdr did not take, although nothing changes', async () => {
  const pane = await herdr((socket, count) => { socket.end(count <= 2 ? '' : '{"id":"","result":{"type":"ok"}}\n') })
  const app = launch({ env: freshEnv(pane.env) })
  await app.until('dsh web:')
  for (const deadline = Date.now() + 20_000; pane.requests.length < 3 && Date.now() < deadline;) await Bun.sleep(50)
  expect(await app.stop()).toBe(0)
  expect(pane.states()).toEqual(['idle', 'idle', 'idle', RELEASE])
}, 60_000)

test('stays blocked until every question is answered or its agent is closed', async () => {
  const pane = await herdr()
  const listeners = new Map<string, (payload: object) => void>()
  let release: (() => Promise<void>) | undefined
  const agent = (id: string) => ({ id, status: 'running', inbox: { nextTurn: [], nextStep: [] } })
  const [one, two] = [agent('one'), agent('two')]
  const ctx = {
    agents: { list: () => [one, two] },
    get: () => undefined,
    inject: () => {},
    on: (name: string, listener: (payload: object) => void) => { listeners.set(name, listener) },
    effect: (setUp: () => () => Promise<void>) => { release = setUp() },
  }
  const usual = { ...process.env }
  Object.assign(process.env, pane.env)
  try {
    apply(ctx as never)
  } finally {
    for (const key of Object.keys(pane.env)) delete process.env[key]
    Object.assign(process.env, usual)
  }
  const emit = async (name: string, payload: object): Promise<void> => {
    listeners.get(name)?.(payload)
    await Bun.sleep(400)
  }
  await emit('agent/paused', { agent: one, id: 'a' })
  await emit('agent/paused', { agent: two, id: 'b' })
  await emit('agent/resumed', { agent: one, id: 'a' })
  expect(pane.states()).toEqual(['blocked'])
  await emit('agent/disposed', { agent: one })
  expect(pane.states()).toEqual(['blocked'])
  await emit('agent/disposed', { agent: two })
  expect(pane.states()).toEqual(['blocked', 'working'])
  await release?.()
  expect(pane.states()).toEqual(['blocked', 'working', RELEASE])
})

test.concurrent.skipIf(process.platform === 'win32')('starts a new session after the user archived the last one', async () => {
  const app = inTerminal({ HC_TERMINAL_ID: 't1' })
  await app.until(HINT)
  const ids: string[] = []
  for (const count of [1, 2]) {
    app.type('Archive this\r')
    const archived = (): string[] => [...app.stdout().matchAll(/archived (\S+)/gu)].map(([, id]) => id as string)
    for (const deadline = Date.now() + 20_000; archived().length < count && Date.now() < deadline;) await Bun.sleep(25)
    ids.splice(0, ids.length, ...archived())
    expect(ids).toHaveLength(count)
    expect(app.stdout()).toContain(`This is ${ids.at(-1)}.`)
  }
  expect(ids[0]).not.toBe(ids[1])
  expect(await app.stop()).toBe(0)
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('says so in the terminal when a message is not delivered, and delivers the next', async () => {
  const app = inTerminal({ HC_TERMINAL_ID: 't1' })
  await app.until(HINT)
  app.type('Refuse this\r')
  await app.until('Not delivered: The engine refused it')
  app.type('Again\r')
  await app.until('You said Again')
  expect(await app.stop()).toBe(0)
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('can be used and stopped after a key that looks like the start of another', async () => {
  const app = inTerminal({ HC_TERMINAL_ID: 't1' })
  await app.until(HINT)
  for (const keys of ['\u001B[', '\r', 'Hello\r']) {
    app.type(keys)
    await Bun.sleep(100)
  }
  await app.until('You said Hello')
  app.type('\u0003')
  expect(await Promise.race([app.exited, Bun.sleep(10_000)])).toBe(130)
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('says so in the terminal when a message cannot be worked on', async () => {
  const app = inTerminal({ HC_TERMINAL_ID: 't1' }, temp(), '')
  await app.until(HINT)
  app.type('Hello\r')
  await app.until('The turn failed:')
  expect(await app.stop()).toBe(0)
  expect(app.restored()).toBe(true)
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('leaves the terminal alone outside Herdr, in the background and when it is piped', async () => {
  const usual = inTerminal({})
  await usual.until('dsh web:')
  usual.type('Hello\r')
  await Bun.sleep(500)
  expect(await usual.stop()).toBe(0)
  expect(usual.stdout()).not.toMatch(/You said|7501|2004|Type a message/u)

  // The system suspends a background process that changes the settings of the terminal. Only an interactive shell starts a real one.
  const env = freshEnv({ HC_TERMINAL_ID: 't1' })
  let output = ''
  const shell = Bun.spawn(['/bin/bash', '--norc', '--noprofile', '-ic', `${cli} --no-open --port 0 & child=$!; read stop; kill $child; wait $child; echo "ended $?"`], {
    cwd: temp(), env, terminal: { data: (_, data) => { output += new TextDecoder().decode(data) } },
  })
  for (const deadline = Date.now() + 20_000; !output.includes('dsh web:') && Date.now() < deadline;) await Bun.sleep(25)
  await Bun.sleep(300)
  shell.terminal?.write('\n')
  await shell.exited
  expect(output).toContain('ended 0')
  expect(output).not.toContain(HINT)
  expect(programStatus(output)).toEqual(['idle', 'clear'])

  const piped = launch({ env: freshEnv({ HC_TERMINAL_ID: 't1' }) })
  await piped.until('dsh web:')
  await Bun.sleep(300)
  expect(await piped.stop()).toBe(0)
  expect(piped.stdout()).not.toContain('\u001B')
}, 60_000)

test('reads keys and pastes however they are cut up, and shows no control characters', () => {
  const read = (...chunks: string[]) => {
    const seen = { messages: [] as string[], echo: '', interrupts: 0 }
    const keyboard = new Keyboard({
      submit: (message) => { seen.messages.push(message) },
      echo: (text) => { seen.echo += text },
      interrupt: () => { seen.interrupts++ },
    })
    for (const chunk of chunks) keyboard.feed(chunk)
    return seen
  }
  const paste = '\u001B[200~a\r\nb\rc\u001B]0;title\u0007\u001B[201~\r'
  expect(read(paste)).toEqual({ messages: ['a\nb\nc\u001B]0;title\u0007'], echo: 'a\nb\nc]0;title\n', interrupts: 0 })
  expect(read(...paste).messages).toEqual(read(paste).messages)
  expect(read('one\rtwo\r', '\r', '  \r').messages).toEqual(['one', 'two'])
  expect(read('né\u{1F600}\u007F\u007Fo\r').messages).toEqual(['no'])
  // Arrows, Alt+x, a function key and Escape before a key are not text.
  expect(read('a\u001B[D\u001B[1;5C\u001Bx\u001BOP\u001B\u001B[Ab\r').messages).toEqual(['ab'])
  expect(read('a\u0003').interrupts).toBe(1)
  // Escape, Alt+[ and Alt+O are also the start of other keys. What follows them must not be lost.
  for (const start of ['\u001B', '\u001B[', '\u001B[1;', '\u001BO']) {
    expect(read(`a${start}`, '\r', 'b\r').messages).toEqual(['a', 'b'])
    expect(read(`a${start}`, '\u0003').interrupts).toBe(1)
  }
  // The end of this paste never comes. Ctrl+C inside a paste is text.
  expect(read('\u001B[200~a', '\u0003').interrupts).toBe(1)
  expect(read('\u001B[200~a\u0003b\u001B[201~').interrupts).toBe(0)
  const started = performance.now()
  read('\u{1F600}'.repeat(100_000), '\u007F'.repeat(100_000))
  expect(performance.now() - started).toBeLessThan(2_000)
})
