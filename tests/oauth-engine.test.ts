/** Uses the subscription sign-ins in the real engine. No provider is contacted: a test plugin answers every request. */
import { expect, test } from 'bun:test'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { freshEnv, launch, open, temp } from './helpers.ts'

interface Step {
  store?: object
  forget?: true
  renewal?: { wait?: number; refuse?: true }
  wait?: number
  ask?: { provider: string; model: string; stopAfter?: number }
  times?: number
}
interface Answer {
  results: { end: string; failure?: string }[]
  sent: { url: string; authorization: string | null; title: string | null; referer: string | null; body: string }[]
  stored?: { accessToken: string; refreshToken?: string }
}

const CLINE = 'https://api.cline.bot/api/v1'
const ask = { provider: 'cline', model: 'm' }

async function run(steps: Step[], baseURL = CLINE): Promise<Answer[]> {
  const env = freshEnv(), folder = temp()
  const plugin = join(env.BUNDSH_HOME!, 'profiles/bundsh/node_modules/@fixture/subscription')
  mkdirSync(plugin, { recursive: true })
  cpSync(join(import.meta.dir, 'fixtures/subscription.js'), join(plugin, 'index.js'))
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/subscription", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  const output = join(folder, 'answers.json'), patch = join(folder, 'patch.yml')
  writeFileSync(patch, JSON.stringify([
    { id: 'llm-pi-ai', config: { providers: { cline: { api: 'openai-completions', baseURL, models: [{ id: 'm', contextWindow: 65_536 }] } } } },
    { insert: [{ id: 'subscription', name: '@fixture/subscription', config: { steps, output } }] },
  ]))
  const app = launch({ env, args: ['--patch', patch] })
  try { await app.until('subscription written') } finally { await app.stop() }
  const answers = JSON.parse(readFileSync(output, 'utf8')) as Answer[] | { error: string }
  if ('error' in answers) throw new Error(answers.error)
  return answers
}

test.concurrent('a message carries the sign-in, and the first one after its expiry the renewed one', async () => {
  const [none, fresh, idle, late, after, gone] = await run([
    { ask },
    { store: { accessToken: 'first', refreshToken: 'one', expiresIn: 3_600_000 }, ask },
    { store: { accessToken: 'first', refreshToken: 'one', expiresIn: -1 }, wait: 1_000 },
    // Several sessions at once share one renewal: a refresh token often works only once.
    { renewal: { wait: 200 }, ask, times: 3 },
    { ask },
    { forget: true, ask },
  ]) as [Answer, Answer, Answer, Answer, Answer, Answer]

  expect(none.sent).toEqual([])
  expect(none.results[0]!.failure).toContain('You are not signed in to Cline')

  expect(fresh.results).toEqual([{ end: 'stop' }])
  // Nothing in the request poses as Cline's own app.
  expect(fresh.sent).toEqual([{ url: `${CLINE}/chat/completions`, authorization: 'Bearer workos:first', title: null, referer: null, body: '' }])

  // A sign-in that ran out is not renewed on its own.
  expect(idle.sent).toEqual([])

  expect(late.results).toEqual([{ end: 'stop' }, { end: 'stop' }, { end: 'stop' }])
  expect(late.sent.map(({ url }) => url)).toEqual([`${CLINE}/auth/refresh`, ...Array<string>(3).fill(`${CLINE}/chat/completions`)])
  expect(JSON.parse(late.sent[0]!.body)).toMatchObject({ refreshToken: 'one' })
  expect(late.sent.slice(1).map(({ authorization }) => authorization)).toEqual(Array(3).fill('Bearer workos:renewed'))
  expect(late.stored).toMatchObject({ accessToken: 'renewed', refreshToken: 'second' })

  expect(after.sent.map(({ url }) => url)).toEqual([`${CLINE}/chat/completions`])
  expect(gone.sent).toEqual([])
  expect(gone.results[0]!.failure).toContain('not signed in')
}, 60_000)

test.concurrent('a renewal that fails is only a problem once the sign-in has run out', async () => {
  const [early, again, over, stopped, later] = await run([
    { renewal: { refuse: true }, store: { accessToken: 'first', refreshToken: 'one', expiresIn: 30_000 }, ask },
    { ask },
    { store: { accessToken: 'first', refreshToken: 'one', expiresIn: -1 }, ask },
    // Stop does not wait for the provider, but the new tokens are still stored.
    { renewal: { wait: 1_500 }, ask: { ...ask, stopAfter: 200 } },
    { wait: 2_000 },
  ]) as [Answer, Answer, Answer, Answer, Answer]
  expect(early.results).toEqual([{ end: 'stop' }])
  expect(early.sent.map(({ authorization }) => authorization)).toEqual([null, 'Bearer workos:first'])
  // It is not tried again for every message.
  expect(again.sent.map(({ url }) => url)).toEqual([`${CLINE}/chat/completions`])
  expect(over.results[0]!.failure).toContain('has expired and could not be renewed')
  expect(over.sent.every(({ url }) => url.endsWith('/auth/refresh'))).toBe(true)
  expect(over.stored).toMatchObject({ refreshToken: 'one' })
  expect(stopped.results[0]!.end).toBe('aborted')
  expect(later.stored).toMatchObject({ accessToken: 'renewed', refreshToken: 'second' })
}, 60_000)

test.concurrent('a sign-in is never sent to another server', async () => {
  const [answer] = await run([{ store: { accessToken: 'first', expiresIn: 3_600_000 }, ask }], 'https://api.cline.bot.example.com/api/v1') as [Answer]
  expect(answer.sent).toEqual([])
  expect(answer.results[0]!.failure).toContain('only sent to https://api.cline.bot.')
}, 60_000)

test.concurrent('the page can cancel, start again, sign in and sign out', async () => {
  await open(freshEnv(), async (_page, get) => {
    const post = async (route: string, body: object) => {
      const answer = await get(`/api/bundsh-providers/oauth/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      return { code: answer.status, ...await answer.json() as { attemptId: string; status: Record<string, object>; error?: string } }
    }
    const attempt = async (id: string, ready: (view: { outcome: string; prompt?: object; error?: string }) => boolean) => {
      for (let tries = 0; tries < 100; tries++) {
        const view = (await (await get(`/api/bundsh-providers/oauth/attempt?id=${id}`)).json() as { attempt: { outcome: string; prompt?: object; error?: string } }).attempt
        if (ready(view)) return view
        await Bun.sleep(50)
      }
      throw new Error(`The attempt did not get there: ${id}`)
    }
    const over = ({ outcome }: { outcome: string }) => outcome !== 'running'
    const asks = ({ prompt }: { prompt?: object }) => prompt !== undefined

    // Cline's sign-in asks for a code, and contacts nobody before it has one.
    const first = await post('start', { provider: 'cline' })
    await attempt(first.attemptId, asks)
    // A page that was reloaded left the first one behind.
    const second = await post('start', { provider: 'cline' })
    expect(await attempt(first.attemptId, over)).toMatchObject({ outcome: 'cancelled' })
    await attempt(second.attemptId, asks)
    await post('cancel', { id: second.attemptId })
    expect(await attempt(second.attemptId, over)).toMatchObject({ outcome: 'cancelled' })
    expect((await post('status', {})).status.cline).toEqual({ signedIn: false })

    const declined = await post('start', { provider: 'cline' })
    await attempt(declined.attemptId, asks)
    await post('answer', { id: declined.attemptId, decline: true })
    expect(await attempt(declined.attemptId, over)).toMatchObject({ outcome: 'cancelled' })

    const third = await post('start', { provider: 'cline' })
    await attempt(third.attemptId, asks)
    const code = Buffer.from(JSON.stringify({ accessToken: 'token-of-a-test', refreshToken: 'r', email: 'ada@example.com' })).toString('base64')
    await post('answer', { id: third.attemptId, value: code })
    expect(await attempt(third.attemptId, over)).toMatchObject({ outcome: 'authorized' })
    const { status } = await post('status', {})
    expect(status.cline).toEqual({ signedIn: true, account: 'ada@example.com' })
    expect(JSON.stringify(status)).not.toContain('token-of-a-test')
    // The engine's own sign-ins are in the list too.
    expect(status['openai-codex']).toEqual({ signedIn: false })

    expect((await post('signout', { provider: 'cline' })).code).toBe(200)
    expect((await post('status', {})).status.cline).toEqual({ signedIn: false })
    expect((await post('start', { provider: 'openai' })).code).toBe(409)
    expect((await post('signout', { provider: 'openai' })).code).toBe(404)
    // This provider has no way to check a pasted token.
    expect((await post('import', { provider: 'cline', value: 'x'.repeat(40) })).code).toBe(404)
  })
}, 60_000)
