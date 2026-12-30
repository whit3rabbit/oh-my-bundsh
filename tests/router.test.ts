import { describe, expect, test, spyOn } from 'bun:test'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RouterAdapter } from '../packages/router/src/adapter.ts'
import { EASIER_MESSAGES, nextLevel, order, targetsFor, type Need } from '../packages/router/src/choose.ts'
import { classify } from '../packages/router/src/classify.ts'
import { Health, canFallBack } from '../packages/router/src/health.ts'
import { STATUS_ROUTE, keyOf, readRoutes, type Route, type Target } from '../packages/router/src/shared.ts'
import { freshEnv, launch, open, temp } from './helpers.ts'

const target = (name: string): Target => ({ provider: name.split('/')[0]!, model: name.split('/')[1]! })
const route = (levels: Partial<Record<'simple' | 'normal' | 'hard', string[]>>, id = 'mix'): Route =>
  ({ id, name: `Route ${id}`, simple: [], normal: [], hard: [], ...Object.fromEntries(Object.entries(levels).map(([level, names]) => [level, names.map(target)])) })
const names = (targets: readonly Target[]): string[] => targets.map(({ provider, model }) => `${provider}/${model}`)

describe('the level of a message', () => {
  test.each([
    ['fix the typo in the title', 'simple'],
    ['What is this function for?', 'simple'],
    ['Refactor the session store so that it survives a restart', 'hard'],
    ['Investigate and debug why does the build hang', 'hard'],
    ['Traceback (most recent call last):\n  File "a.py", line 3\nplease debug it', 'hard'],
    ['Implement the export button', 'normal'],
    ['Make the header in the settings page a little larger than it is today, and give it the same color as the sidebar.', 'normal'],
    ['Yes, do that', undefined],
    ['weiter', undefined],
  ] as const)('%s', (message, level) => { expect(classify(message).level).toBe(level) })

  test('takes no time for a line of 200 KB', () => {
    for (const piece of ['a', ' ', '\t', 'a.', '-', '1', 'at ', '`', 'why ', 'architect']) {
      const start = performance.now()
      classify(piece.repeat(Math.ceil(200_000 / piece.length)))
      expect(performance.now() - start).toBeLessThan(100)
    }
  })
})

describe('the choice of a level', () => {
  const after = (first: 'simple' | 'normal' | 'hard', ...asked: Parameters<typeof nextLevel>[1][]) =>
    asked.reduce((held, level) => nextLevel(held, level), { level: first, easier: 0 } as ReturnType<typeof nextLevel>).level

  test('goes up at once, and down only after some easier messages in a row', () => {
    expect(nextLevel(undefined, undefined).level).toBe('normal')
    expect(after('simple', 'hard')).toBe('hard')
    expect(after('hard', ...Array<'simple'>(EASIER_MESSAGES - 1).fill('simple'))).toBe('hard')
    expect(after('hard', ...Array<'simple'>(EASIER_MESSAGES).fill('simple'))).toBe('simple')
    expect(after('hard', 'simple', 'simple', 'hard', 'simple', 'simple')).toBe('hard')
    // "Yes, go on" says nothing, so it neither counts nor starts over.
    expect(after('hard', 'simple', undefined, 'simple', undefined, 'simple')).toBe('simple')
  })

  test('an empty level uses the next harder one, then easier ones, and no model twice', () => {
    const mix = route({ simple: ['a/small'], hard: ['b/big', 'a/small'] })
    expect(names(targetsFor(mix, 'normal'))).toEqual(['b/big', 'a/small'])
    expect(names(targetsFor(mix, 'simple'))).toEqual(['a/small', 'b/big'])
  })
})

describe('the order of models', () => {
  const need = (more: Partial<Need> = {}): Need => ({ tokens: 1_000, images: false, window: () => 100_000, seesImages: () => true, cooling: () => false, ...more })
  const all = ['a/1', 'b/2', 'c/3'].map(target)

  test('is the order of the user, with the model that already works on the message first', () => {
    expect(names(order(all, need()))).toEqual(['a/1', 'b/2', 'c/3'])
    expect(names(order(all, need({ held: keyOf(all[2]!) })))).toEqual(['c/3', 'a/1', 'b/2'])
  })

  test('puts a model that failed last, but does not drop it', () => {
    expect(names(order(all, need({ held: keyOf(all[0]!), cooling: ({ provider }) => provider === 'a' })))).toEqual(['b/2', 'c/3', 'a/1'])
    expect(order(all, need({ cooling: () => true }))).toHaveLength(3)
  })

  test('leaves out models that are too small, unless all are', () => {
    const window = ({ provider }: Target): number => provider === 'a' ? 8_000 : 200_000
    expect(names(order(all, need({ tokens: 20_000, window })))).toEqual(['b/2', 'c/3'])
    expect(order(all, need({ tokens: 900_000, window }))).toHaveLength(3)
  })

  test('prefers a model that reads images when there is one to read', () => {
    const seesImages = ({ provider }: Target): boolean => provider === 'b'
    expect(names(order(all, need({ images: true, seesImages })))[0]).toBe('b/2')
    expect(names(order(all, need({ seesImages })))[0]).toBe('a/1')
  })
})

test('a model rests after a failure, and a refused key rests the whole provider', () => {
  let now = 0
  const health = new Health(() => now)
  const [one, two] = [target('a/1'), target('a/2')]
  health.failed(one, { code: 'RATE_LIMIT', providerRetryAfterMs: 5_000 })
  expect([health.cooling(one), health.cooling(two)]).toEqual([true, false])
  now = 5_001
  expect(health.cooling(one)).toBe(false)
  health.failed(one, { code: 'AUTH' })
  expect(health.cooling(two)).toBe(true)
  health.worked(two)
  expect(health.cooling(one)).toBe(false)
  health.failed(one, { code: 'CONTENT_REFUSED' })
  expect(health.cooling(one)).toBe(false)
  expect(['CONTENT_REFUSED', 'INVALID_REQUEST', 'ABORTED'].filter(canFallBack)).toEqual([])
})

test('settings that a person broke by hand leave the routes that work', () => {
  const good = { provider: 'a', model: '1' }
  expect(readRoutes(undefined)).toEqual([])
  expect(readRoutes([
    null, { id: '' }, { id: 'empty', name: 'x', simple: [], normal: [], hard: [] },
    { id: 'loop', normal: [{ provider: 'bundsh-router', model: 'loop' }] },
    { id: 'ok', normal: [good, good, { provider: 'a' }, null], hard: 'no' },
    { id: 'ok', name: 'Second with the same id', normal: [good] },
  ])).toEqual([{ id: 'ok', name: 'ok', simple: [], normal: [good], hard: [] }])
})

describe('the adapter without an engine', () => {
  // The tests cannot import the engine's types by name.
  type GenerateOptions = Parameters<RouterAdapter['stream']>[0]
  type StreamChunk = ReturnType<RouterAdapter['stream']> extends AsyncIterable<infer Chunk> ? Chunk : never
  type Reply = StreamChunk[]
  const finish = (failure?: string): StreamChunk => ({ type: 'finish', reason: failure ? { kind: 'error', failure: { code: failure, message: failure } } : { kind: 'stop' } }) as StreamChunk
  const make = (routes: Route[], replies: Record<string, Reply[]> = {}, windows: Record<string, number> = {}) => {
    const sent: string[] = []
    const llm = {
      resolveModelInfo: (provider: string, model: string) => Promise.resolve({ provider, id: model, name: model, context: { contextWindow: windows[model] ?? 100_000 } }),
      async* stream({ provider, model }: GenerateOptions) { sent.push(`${provider}/${model}`); yield* replies[model]?.shift() ?? [finish()] },
    }
    const adapter = new RouterAdapter({ llm } as never, () => routes)
    const ask = async (messages: object[]): Promise<StreamChunk[]> => Array.fromAsync(adapter.stream({ provider: 'bundsh-router', model: 'mix', messages, sessionId: 's' } as unknown as GenerateOptions))
    return { sent, ask }
  }
  const user = (id: string, text: string) => ({ id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
  const mix = route({ simple: ['a/small'], normal: ['a/small', 'c/spare'], hard: ['b/big'] })

  test('goes on with the same model after a restart, as the history says', async () => {
    const before = make([mix], { small: [[finish('RATE_LIMIT')]] })
    const last = (await before.ask([user('1', 'Implement it')])).at(-1) as Extract<StreamChunk, { type: 'finish' }>
    expect(before.sent).toEqual(['a/small', 'c/spare'])
    const answer = { id: '2', role: 'assistant', source: { kind: 'model', provider: 'bundsh-router', model: 'mix', replayState: last.replayState }, content: [] }
    const after = make([mix])
    await after.ask([user('1', 'Implement it'), answer])
    expect(after.sent).toEqual(['c/spare'])
  })

  test('after a failure, the next message goes back to the first model, also one that keeps the level', async () => {
    const now = spyOn(Date, 'now')
    try {
      const { sent, ask } = make([mix], { small: [[finish('RATE_LIMIT')]] })
      const start = Date.now()
      const messages = [user('1', 'Implement it')]
      await ask(messages)
      expect(sent.splice(0)).toEqual(['a/small', 'c/spare'])
      // Long after the first model's rest.
      now.mockReturnValue(start + 3_600_000)
      await ask([...messages, user('2', 'yes, go on')])
      expect(sent).toEqual(['a/small'])
    } finally {
      now.mockRestore()
    }
  })

  test('after an overflow asks only larger models, and tells the engine when there is none', async () => {
    const windows = { small: 50_000, spare: 50_000, big: 90_000 }
    const some = make([mix], { small: [[finish('CONTEXT_WINDOW_EXCEEDED')]] }, windows)
    await some.ask([user('1', 'Implement it')])
    expect(some.sent).toEqual(['a/small', 'b/big'])
    const none = make([mix], { big: [[finish('CONTEXT_WINDOW_EXCEEDED')]] }, windows)
    expect((await none.ask([user('1', 'Refactor it')])).at(-1)).toMatchObject({ reason: { kind: 'error', failure: { code: 'CONTEXT_WINDOW_EXCEEDED' } } })
    expect(none.sent).toEqual(['b/big'])
  })

  test('a deleted route says so', async () => {
    expect(make([]).ask([user('1', 'Hi')])).rejects.toThrow('no longer exists')
  })
})

interface Request { to: string; purpose?: string; effort?: string; maxTokens?: number; heard: string; authors: { by: string; state?: { response: unknown; blocks: unknown[] } }[] }
interface Report { error?: string; providers: string[]; conversations: Record<string, { info: Record<string, unknown>; failures: { code: string; message: string }[]; requests: Request[] }> }
type Plan = { fail?: string; late?: boolean; wait?: number; call?: [string, object]; say?: string; cached?: number }

const models = {
  small: { fast: { context: { contextWindow: 32_000 }, defaultMaxTokens: 4_000 }, tiny: { context: { contextWindow: 2_000 } } },
  big: { deep: { context: { contextWindow: 200_000 }, defaultMaxTokens: 32_000, reasoning: { efforts: [{ id: 'high', name: 'High' }] } }, other: {} },
}

function prepare(routes: unknown[], plans: Record<string, Plan[]>, conversations: Record<string, { route: string; messages: string[]; provider?: string; stays?: boolean; until?: string }>) {
  const env = freshEnv()
  const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/router-models')
  mkdirSync(plugin, { recursive: true })
  copyFileSync(join(import.meta.dir, 'fixtures/router-models.js'), join(plugin, 'index.js'))
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/router-models", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  const files = temp()
  const [output, patch] = [join(files, 'out.json'), join(files, 'patch.yml')]
  const cwd = temp()
  writeFileSync(patch, JSON.stringify([
    { id: 'bundsh-router', config: { routes } },
    { insert: [{ id: 'router-models', name: '@fixture/router-models', config: { models, plans, output, conversations: Object.fromEntries(Object.entries(conversations).map(([id, more]) => [id, { cwd, ...more }])) } }] },
  ]))
  return { env, args: ['--patch', patch], output }
}

async function talk(...given: Parameters<typeof prepare>): Promise<Report> {
  const { env, args, output } = prepare(...given)
  const app = launch({ env, args })
  try {
    await app.until('router conversations finished')
  } finally {
    await app.stop()
  }
  const report = JSON.parse(readFileSync(output, 'utf8')) as Report
  if (report.error) throw new Error(report.error)
  return report
}
/** The models that were asked, without titles and other side work. */
const asked = (report: Report, id: string): string[] => report.conversations[id]!.requests.filter(request => request.purpose === undefined).map(({ to }) => to)

describe('in the real engine', () => {
  const mix = route({ simple: ['small/fast'], normal: ['small/fast'], hard: ['big/deep'] })
  const hard = 'Refactor the store'

  test.concurrent('chooses a model for each message, and keeps it for every step', async () => {
    const report = await talk([mix], {
      'small/fast': [{ say: 'Hello', cached: 500 }],
      'big/deep': [{ call: ['bash', { command: 'true', description: 'x' }] }, { call: ['bash', { command: 'true', description: 'x' }] }],
    }, { it: { route: 'mix', messages: ['Implement the button', hard, 'Rename it'] } })
    expect(asked(report, 'it')).toEqual(['small/fast', 'big/deep', 'big/deep', 'big/deep', 'big/deep'])
  }, 60_000)

  test.concurrent('gives each past answer back to the model that wrote it, with its private data', async () => {
    const report = await talk([mix], {}, { it: { route: 'mix', messages: ['Implement the button', hard, 'Rename it'] } })
    const requests = report.conversations.it!.requests.filter(request => request.purpose === undefined)
    const small = { by: 'small/fast', state: { response: { secret: 'small/fast' }, blocks: [{ of: 'small/fast' }] } }
    const big = { by: 'big/deep', state: { response: { secret: 'big/deep' }, blocks: [{ of: 'big/deep' }] } }
    expect(requests[2]!.authors).toEqual([small, big])
  }, 60_000)

  test.concurrent('takes the next model before the user sees anything, and avoids the one that failed', async () => {
    const pair = route({ normal: ['small/fast', 'big/deep'] })
    const report = await talk([pair], { 'small/fast': [{ fail: 'RATE_LIMIT' }] }, { it: { route: 'mix', messages: ['Implement the button', 'Implement another button'] } })
    expect(asked(report, 'it')).toEqual(['small/fast', 'big/deep', 'big/deep'])
    expect(report.conversations.it!.failures).toEqual([])
  }, 60_000)

  test.concurrent('lets the engine repeat a step that broke in the middle, with the next model', async () => {
    const pair = route({ normal: ['small/fast', 'big/deep'] })
    const report = await talk([pair], { 'small/fast': [{ fail: 'TRANSPORT', late: true }] }, { it: { route: 'mix', messages: ['Implement the button'] } })
    expect(asked(report, 'it')).toEqual(['small/fast', 'big/deep'])
    expect(report.conversations.it!.failures.map(({ code }) => code)).toEqual(['TRANSPORT'])
  }, 60_000)

  test.concurrent('does not look for another model after a refusal, and names all when all fail', async () => {
    const pair = route({ normal: ['small/fast', 'big/deep'] })
    const report = await talk([pair, route({ normal: ['big/other', 'big/deep'] }, 'broken')], {
      'small/fast': [{ fail: 'CONTENT_REFUSED' }],
      'big/other': [{ fail: 'QUOTA' }], 'big/deep': [{ fail: 'UNKNOWN_MODEL' }],
    }, { refused: { route: 'mix', messages: ['Implement the button'] }, broken: { route: 'broken', messages: ['Hi'] } })
    expect(asked(report, 'refused')).toEqual(['small/fast'])
    expect(report.conversations.refused!.failures.map(({ code }) => code)).toEqual(['CONTENT_REFUSED'])
    expect(asked(report, 'broken')).toEqual(['big/other', 'big/deep'])
    expect(report.conversations.broken!.failures[0]!.message).toContain('the other models of this route failed too')
  }, 60_000)

  test.concurrent('tells the engine the largest window, passes over a model that is too small, and sends each its own limits', async () => {
    const report = await talk([{ ...mix, simple: [target('small/tiny')], normal: [target('small/tiny'), { ...target('big/deep'), reasoningEffort: 'high' }] }], {}, { it: { route: 'mix', messages: ['Rename it'] } })
    expect(report.conversations.it!.info).toMatchObject({ name: 'Route mix', context: { contextWindow: 200_000 }, defaultMaxTokens: 32_000 })
    const request = report.conversations.it!.requests.find(({ purpose }) => purpose === undefined)!
    expect(request).toMatchObject({ to: 'big/deep', effort: 'high', maxTokens: 32_000 })
  }, 60_000)

  test.concurrent('a child agent works on a route too, by the task it was given', async () => {
    const report = await talk([mix], {
      'small/fast': [{ call: ['subagent', { description: 'x', prompt: hard }] }],
    }, { it: { route: 'mix', messages: ['Implement the button'], until: hard } })
    const child = report.conversations.it!.requests.find(({ heard, purpose }) => purpose === undefined && heard.includes(hard))
    expect(child?.to).toBe('big/deep')
  }, 60_000)

  test.concurrent('is absent without a route', async () => {
    const report = await talk([], {}, { it: { route: 'fast', provider: 'small', messages: ['Hi'] } })
    expect(report.providers).toContain('small')
    expect(report.providers).not.toContain('bundsh-router')
  }, 60_000)

  test.concurrent('tells the page which model answers and what a switch cost, without any text', async () => {
    const { env, args } = prepare([mix], { 'small/fast': [{ cached: 84_000 }] }, { it: { route: 'mix', messages: ['Implement the button', hard], stays: true } })
    await open(env, async (_page, get) => {
      const read = async (): Promise<unknown> => (await get(`${STATUS_ROUTE}?session=router-it`)).json()
      for (let left = 100; left > 0 && (await read() as { level?: string } | null)?.level !== 'hard'; left--) await Bun.sleep(100)
      expect(await read()).toEqual({
        route: 'mix', provider: 'big', model: 'deep', name: 'big deep', level: 'hard', reasons: ['refactor'], failed: [],
        cacheLost: { id: 1, from: 'small fast', tokens: 84_000 },
      })
      expect(await (await get(`${STATUS_ROUTE}?session=none`)).json()).toBeNull()
    }, args)
  }, 60_000)
})
