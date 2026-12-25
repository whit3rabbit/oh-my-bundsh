import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createServer, type Server, type Socket } from 'node:net'
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { engineDir } from '../packages/launcher/src/engine.ts'
import { engine, freshEnv, launch, runAgents, temp, type Outcome } from './helpers.ts'

interface Request { method: string; params: { pane_id: string; source: string; agent: string; seq: number; state?: string; resume_argv?: string[] } }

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
  expect(pane.states()).toEqual(['idle', RELEASE])
  for (const { params } of pane.requests) expect(params).toMatchObject({ pane_id: 'w1:p1', source: 'bundsh', agent: 'bundsh' })
  // Herdr would ignore a second bundsh in the same pane if its numbers started lower.
  await start(freshEnv(pane.env))
  const numbers = pane.requests.map(({ params }) => params.seq)
  expect(numbers).toHaveLength(4)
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
    symlinkSync(engine, join(installed, 'dsh-bun'))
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
  // Nobody waited for the instant answer, and the user is not told that bundsh is ready between two sessions.
  expect(pane.states()).toEqual(['working', 'blocked', 'working', 'blocked', 'working', RELEASE])
}, 60_000)

test.concurrent('keeps showing working while only a child agent is busy, until its parent has replied', async () => {
  const pane = await herdr()
  const { review } = await runAgents({
    review: {
      cwd: temp(),
      commands: ['/review Look at it', { until: 'child' }, { until: 'agent' }],
      child: [{ call: pause(1) }, { say: 'Looks good' }],
      steps: [{ call: pause(0.4) }, { say: 'Done' }],
    },
  }, pane.env)
  expect(review?.child.results).toHaveLength(1)
  expect(review?.results).toHaveLength(1)
  expect(pane.states()).toEqual(['working', RELEASE])
}, 60_000)
