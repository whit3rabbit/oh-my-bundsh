import { describe, expect, test } from 'bun:test'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compact, costText, dollars, duration, estimate, indented, percent } from '../packages/session-info/src/format.ts'
import { contextOf, INFO_ROUTE, type Detail, type Entry, type Inside, type Network, type NetworkEvent, type Overview, type Page, type Price, type PriceStatus, type State, type Usage } from '../packages/session-info/src/shared.ts'
import { endOf, isFailed, keyOf, lanesOf, marksOf, networkOf, outcomeOf, placeAll, subagentOf } from '../packages/session-info/src/network.ts'
import { addressesOf } from '../packages/session-info/src/index.ts'
import { PriceStore } from '../packages/session-info/src/price-store.ts'
import { costOf, factsIn, priceIn, providerIn, readList } from '../packages/session-info/src/prices.ts'
import { entryOf, indexOf, type Seen } from '../packages/session-info/src/host.ts'
import { traceOf } from '../packages/session-info/src/trace.ts'
import { buildClient } from '../scripts/build-session-info.ts'
import { bundsh, freshEnv, launch, open, packages, scripted, temp, type Step } from './helpers.ts'

const lib = join(packages, 'session-info/lib')
const clientBundle = readFileSync(join(lib, 'client.js'), 'utf8')

const usage = (extra: Partial<Usage> = {}): Usage => ({ input: 10, output: 5, cacheRead: 90, cacheWrite: 0, reasoning: null, ...extra })

/** Entries as the host summarizes them, for the trace to build from. */
const entries = {
  start: (seq: number, time: number, turn = 1): Entry => ({ kind: 'turn-start', seq, time, type: 'turn/start', turn }),
  end: (seq: number, time: number, turn = 1, reason = 'completed'): Entry => ({ kind: 'turn-end', seq, time, type: 'turn/end', turn, reason, failed: reason === 'error' || reason === 'interrupted' || reason === 'blocked' }),
  input: (seq: number, time: number, preview: string, fromUser = true): Entry => ({ kind: 'input', seq, time, type: 'user/message', fromUser, preview, chars: preview.length, images: 0 }),
  model: (seq: number, time: number, extra: Partial<Extract<Entry, { kind: 'model' }>> = {}): Entry => ({
    kind: 'model', seq, time, type: 'assistant/message', turn: 1, step: 1, provider: 'p', model: 'm', durationMs: 1000, firstTokenMs: 200,
    usage: usage(), cost: null, stopReason: 'tool-calls', error: null, textChars: 0, thinkingChars: 0, calls: [], preview: '', attempt: false, ...extra,
  }),
  call: (seq: number, time: number, callId: string, name = 'read'): Entry => ({ kind: 'tool-call', seq, time, type: 'tool/call', callId, name, bytes: 12 }),
  result: (seq: number, time: number, callId: string, extra: Partial<Extract<Entry, { kind: 'tool-result' }>> = {}): Entry => ({
    kind: 'tool-result', seq, time, type: 'tool/result', callId, name: 'read', durationMs: 100, argumentBytes: 12, isError: false, error: null, chars: 50, images: 0, preview: 'ok', ...extra,
  }),
  subCall: (seq: number, time: number, callId: string): Entry => ({ kind: 'sub-call', seq, time, type: 'tool/ptc-dispatch-start', callId, parent: 'c1', name: 'grep' }),
  subResult: (seq: number, time: number, callId: string): Entry => ({ kind: 'sub-result', seq, time, type: 'tool/ptc-dispatch', callId, name: 'grep', durationMs: 40, isError: false, error: null }),
  compaction: (seq: number, time: number, cost: number | null = null): Entry => ({ kind: 'compaction', seq, time, type: 'compaction/summary', shadowedTokens: 1200, usage: usage(), cost }),
  other: (seq: number, time: number, type: string): Entry => ({ kind: 'other', seq, time, type }),
  prompt: (seq: number, time: number): Entry => ({ kind: 'prompt', seq, time, type: 'system/message', set: ['harness:identity'], retired: [], contentChars: 40 }),
}

test('a duration is rounded before its unit is chosen', () => {
  expect([999.6, 59_940, 59_980, 119_400, 119_600].map((each) => duration(each))).toEqual(['1 s', '59.9 s', '1 min 0 s', '1 min 59 s', '2 min 0 s'])
})

test('a fork counts its own work, and not what it copied from its parent', () => {
  const turn = (seq: number, child: string): Seen[] => [
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'assistant/message', data: { usage: { inputTokens: 10, outputTokens: 5 }, message: { role: 'assistant', content: [], source: { provider: 'p', model: 'm' } } } },
    { type: 'subagent/catalog', data: { childId: child } },
    { type: 'tool/result', data: { message: { role: 'tool', content: [], isError: true } } },
  ].map((event, at) => ({ ...event, seq: seq + at, time: seq + at }))
  // What the engine adds to close the turn that the fork was cut out of.
  const closers = [{ type: 'tool/result', data: { message: { role: 'tool', content: [], isError: true } } }, { type: 'turn/end', data: { reason: { kind: 'interrupted' } } }].map((event, at) => ({ ...event, seq: 4 + at, time: 4 + at }))
  const none = (): undefined => undefined
  const fork = indexOf([...turn(0, 'parents'), ...closers], none, 4)
  expect(fork).toMatchObject({ turns: 0, totals: { modelCalls: 0, toolCalls: 0, errors: 0 } })
  expect([fork.models.size, fork.children.size]).toEqual([0, 0])
  // The context that is in use came from the parent.
  expect(fork.last).not.toBeNull()
  const later = indexOf([...turn(0, 'parents'), ...closers, ...turn(6, 'own')], none, 4)
  expect(later).toMatchObject({ turns: 1, totals: { modelCalls: 1, toolCalls: 1, errors: 1 } })
  expect([...later.children.keys()]).toEqual(['own'])
  expect(indexOf([...turn(0, 'a'), ...turn(4, 'b')], none)).toMatchObject({ turns: 2, totals: { modelCalls: 2, toolCalls: 2 } })
})

test('the summary of a compaction is a model call with tokens and a cost', () => {
  const price: Price = { input: 1, output: 2, cacheRead: null, cacheWrite: null, larger: [], from: 'own' }
  const priceOf = (_: string, model: string) => model === 'known' ? price : undefined
  const reply = (seq: number): Seen => ({ seq, time: seq, type: 'assistant/message', data: { usage: { inputTokens: 1_000_000, outputTokens: 0 }, message: { role: 'assistant', content: [], source: { provider: 'p', model: 'known' } } } })
  const summary = (seq: number, model: string, usage?: object): Seen => ({ seq, time: seq, type: 'compaction/summary', data: { provider: 'p', model, usage, shadowedTokenCount: 9 } })
  const spent = { inputTokens: 1_000_000, outputTokens: 500_000 }
  const both = [reply(0), summary(1, 'known', spent)]
  const index = indexOf(both, priceOf)
  expect(index.totals).toMatchObject({ modelCalls: 2, usage: { input: 2_000_000, output: 500_000 }, cost: { usd: 3, unknown: 0 } })
  expect(index.models.get('p/known')).toMatchObject({ calls: 2, cost: { usd: 3, unknown: 0 } })
  // The context in use is that of the last reply, not of the summary.
  expect(index.last).toMatchObject({ at: 0 })
  // Without a price or tokens it is unknown, and the rest of the cost is still shown.
  for (const unknown of [summary(1, 'other', spent), summary(1, 'known')]) {
    const { totals } = indexOf([reply(0), unknown], priceOf)
    expect(totals).toMatchObject({ modelCalls: 2, cost: { usd: 1, unknown: 1 } })
    expect(costText(totals.cost, totals.modelCalls)).toStartWith('over ~$1')
  }
  // A fork did not write its parent's summary, but may write one before its first turn.
  expect(indexOf(both, priceOf, 2).totals.modelCalls).toBe(0)
  expect(indexOf([...both, summary(2, 'known', spent)], priceOf, 2).totals).toMatchObject({ modelCalls: 1, cost: { usd: 2 } })
  const trace = traceOf([entries.start(0, 0), ...both.map(event => entryOf(event, index, priceOf))])
  expect(trace.totals).toMatchObject({ modelCalls: 2, cost: { usd: 3, unknown: 0 } })
  expect(trace.requests).toHaveLength(1)
})

describe('the trace', () => {
  test('makes one run of a turn, with its rows in time order', () => {
    const trace = traceOf([
      entries.start(1, 0), entries.input(2, 1, 'hi there'),
      // The reply's bar starts at the step's start, before the reply was written.
      entries.model(3, 1000, { calls: [{ id: 'c1', name: 'read', bytes: 12 }] }), entries.call(4, 1010, 'c1'),
      entries.result(5, 1110, 'c1'), entries.end(6, 1120),
    ])
    expect(trace.runs).toHaveLength(1)
    const [run] = trace.runs
    expect(run).toMatchObject({ entry: 1, turn: 1, input: 'hi there', start: 0, end: 1120, ended: true, failed: false, reason: 'completed' })
    expect(run!.spans.map((span) => [span.kind, span.entry, span.kind === 'marker' ? span.at : span.start])).toEqual([['model', 3, 0], ['tool', 5, 1010]])
    expect(run!.totals).toEqual({ modelCalls: 1, toolCalls: 1, errors: 0, usage: usage(), cost: { usd: 0, unknown: 1 } })
    expect(trace.totals).toEqual(run!.totals)
    expect(trace.requests).toEqual([{ entry: 3, context: 100, cacheRead: 90, cacheWrite: 0, after: null, error: false }])
  })

  test('counts a failed reply and a failed tool, and shows why a turn ended', () => {
    const trace = traceOf([
      entries.start(1, 0), entries.input(2, 1, 'go'),
      entries.model(3, 900, { error: 'The provider refused.', stopReason: 'error', attempt: true }),
      entries.model(4, 1900, { calls: [{ id: 'c1', name: 'read', bytes: 12 }] }), entries.call(5, 1910, 'c1'),
      entries.result(6, 2010, 'c1', { isError: true, error: 'No such file' }),
      entries.end(7, 2020, 1, 'error'),
    ])
    expect(trace.runs[0]).toMatchObject({ failed: true, reason: 'error' })
    expect(trace.totals).toMatchObject({ modelCalls: 2, toolCalls: 1, errors: 2 })
    expect(trace.requests.map((request) => request.error)).toEqual([true, false])
  })

  test('lets a call with no result wait on to the end of its run, and a tool that was not answered is not also a result', () => {
    const open = traceOf([entries.start(1, 0), entries.model(2, 1000), entries.call(3, 1010, 'c1'), entries.call(4, 1011, 'c2', 'write')])
    expect(open.runs[0]).toMatchObject({ ended: false, end: 1011 })
    expect(open.runs[0]!.spans.filter((span) => span.kind === 'waiting').map((span) => span.kind === 'waiting' && [span.name, span.callId, span.start, span.end])).toEqual([['read', 'c1', 1010, 1011], ['write', 'c2', 1011, 1011]])
    // A sub-call without its result is a waiting row of its own kind.
    const sub = traceOf([entries.start(1, 0), entries.subCall(2, 10, 's1')])
    expect(sub.runs[0]!.spans).toMatchObject([{ kind: 'waiting', name: 'grep', sub: true }])
  })

  test('makes a run of what came before the loaded entries, with no turn of its own', () => {
    // Without its call, a result has no length known: it stands at the moment it was written.
    const trace = traceOf([entries.result(9, 500, 'c1', { durationMs: null, argumentBytes: null }), entries.model(10, 1500), entries.end(11, 1510)])
    expect(trace.runs).toHaveLength(1)
    expect(trace.runs[0]).toMatchObject({ entry: null, turn: null, input: null, start: 500, end: 1510 })
  })

  test('marks the first model call after a compaction', () => {
    // A compaction sits between two steps, so the next call's bar starts after it.
    const trace = traceOf([entries.start(1, 0), entries.model(2, 500, { durationMs: 500 }), entries.compaction(3, 600), entries.model(4, 1500, { durationMs: 500 }), entries.model(5, 2600, { durationMs: 600 })])
    expect(trace.requests.map((request) => request.after)).toEqual([null, 'compaction', null])
    expect(trace.runs[0]!.spans.map((span) => span.kind)).toEqual(['model', 'marker', 'model', 'model'])
  })

  test('draws a row for a notice, a sub-call and an unknown event, but not for the log\'s scaffolding', () => {
    const trace = traceOf([
      entries.start(1, 0), entries.input(2, 1, 'go'), entries.other(3, 2, 'step/start'), entries.other(4, 3, 'request/header'),
      entries.input(5, 4, 'a file changed', false), entries.call(6, 1000, 'c1'), entries.subCall(7, 1010, 's1'), entries.subResult(8, 1050, 's1'),
      entries.result(9, 1110, 'c1'), entries.other(10, 1115, 'plugin:mine/notice'), entries.end(11, 1120),
    ])
    const markers = trace.runs[0]!.spans.filter((span) => span.kind === 'marker').map((span) => span.kind === 'marker' && span.marker)
    expect(markers).toMatchObject([{ kind: 'input', preview: 'a file changed' }, { kind: 'other', type: 'plugin:mine/notice' }])
    expect(trace.runs[0]!.spans.map((span) => span.kind)).toEqual(['marker', 'tool', 'sub', 'marker'])
    expect(trace.runs[0]).toMatchObject({ input: 'go' })
  })

  test('keeps the markers before any run for the run that work opens, and drops them when no work does', () => {
    // A page that starts mid-session, between two turns.
    const held = traceOf([entries.compaction(1, 0), entries.result(2, 500, 'c1', { durationMs: 100 }), entries.end(3, 510)])
    expect(held.runs[0]!.spans.map((span) => span.kind)).toEqual(['marker', 'tool'])
    // What sets a session up is nobody's run, however many of it there is.
    const none = traceOf([entries.other(0, 0, 'permission/preset'), entries.other(1, 1, 'sandbox/mode'), entries.other(2, 2, 'session/title'), entries.other(3, 3, 'session/title-llm-request'), entries.prompt(4, 4)])
    expect(none.runs).toEqual([])
  })

  test('adds usage, and loses a reasoning count that one side lacks', () => {
    const trace = traceOf([
      entries.start(1, 0),
      entries.model(2, 1000, { usage: usage({ reasoning: 3, cacheWrite: 7 }) }),
      entries.model(3, 2000, { usage: usage({ input: 1, output: 2, cacheRead: 3 }) }),
    ])
    expect(trace.totals.usage).toEqual({ input: 11, output: 7, cacheRead: 93, cacheWrite: 7, reasoning: null })
    expect(contextOf(trace.totals.usage)).toBe(111)
  })
})

describe('the figures', () => {
  test('are short, as the trace writes them', () => {
    expect([900, 999_950, 20_200, 1_000_000].map(compact)).toEqual(['900', '1M', '20.2K', '1M'])
    expect([840, 2400, 192_000].map((each) => duration(each))).toEqual(['840 ms', '2.4 s', '3 min 12 s'])
    expect(estimate(8000)).toBe('~2K tokens')
    expect([percent(6200, 10_000), percent(0, 0)]).toEqual(['62%', '—'])
  })
})

describe('prices', () => {
  const answer = {
    openai: { models: { gpt: { cost: { input: 2, output: 8, cache_read: 0.5, tiers: [{ input: 4, output: 12, cache_read: 1, tier: { type: 'context', size: 1000 } }] } } } },
    zai: { api: 'https://api.z.ai/api/paas/v4', models: { glm: { cost: { input: 1, output: 2 } } } },
    'zai-coding-plan': { api: 'https://api.z.ai/api/coding/paas/v4', models: { glm: { cost: { input: 0, output: 0 } } } },
    deepseek: { api: 'https://api.deepseek.com', models: { chat: { cost: { input: 0.15, output: 0.6, cache_read: 0.003 } } } },
    bad: { api: 'not an address', models: { a: { cost: { input: -1, output: 1 } }, b: { cost: { input: '1', output: 1 } }, c: { cost: { input: 1e9, output: 1 } }, d: {}, e: null } },
    none: null,
  }
  const list = readList(answer, '2026-12-28')
  const gpt = priceIn(list, 'openai', undefined, 'gpt')

  test('are read from the list, and what is no price is left out', () => {
    expect(Object.keys(list.providers)).toEqual(['openai', 'zai', 'zai-coding-plan', 'deepseek'])
    expect(readList('nonsense', '2026-12-28').providers).toEqual({})
    const odd = readList(JSON.parse('{"__proto__":{"models":{"constructor":{"cost":{"input":1,"output":1}}}}}'), '2026-12-28')
    expect(priceIn(odd, '__proto__', undefined, 'constructor')).toMatchObject({ input: 1 })
    expect(priceIn(list, 'openai', undefined, 'constructor')).toBeUndefined()
    expect(priceIn(list, 'toString', undefined, 'gpt')).toBeUndefined()
  })

  test('charge each kind of token once, by hand', () => {
    // 100 at $2, 200 at $0.50, 50 without a price of its own at $2, 10 at $8, for a million each.
    expect(costOf({ input: 100, cacheRead: 200, cacheWrite: 50, output: 10, reasoning: 5 }, gpt)).toBeCloseTo((200 + 100 + 100 + 80) / 1e6, 12)
    // Over 1,000 tokens of input, cached ones included, the whole call costs more.
    expect(costOf({ input: 1, cacheRead: 1000, cacheWrite: 0, output: 1, reasoning: null }, gpt)).toBeCloseTo((4 + 1000 + 12) / 1e6, 12)
    expect(costOf({ input: 0, cacheRead: 1000, cacheWrite: 0, output: 1, reasoning: null }, gpt)).toBeCloseTo((500 + 8) / 1e6, 12)
  })

  test('are unknown without a price or without tokens, never zero', () => {
    expect(costOf(usage(), undefined)).toBeNull()
    expect(costOf({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: null }, gpt)).toBeNull()
    expect([costText({ usd: 0, unknown: 2 }, 2), costText({ usd: 1.5, unknown: 1 }, 2), costText({ usd: 1.5, unknown: 0 }, 2), costText({ usd: 0, unknown: 0 }, 2), costText({ usd: 0, unknown: 0 }, 0)])
      .toEqual(['Unknown', 'over ~$1.50', '~$1.50', '~$0', '—'])
    expect([dollars(1234.5), dollars(0.0042), dollars(0.00001), dollars(0.3)]).toEqual(['$1,234.50', '$0.0042', '<$0.0001', '$0.30'])
  })

  test('belong to who is at the address, not to the name', () => {
    expect(providerIn(list, 'openai', undefined)).toBe('openai')
    expect(providerIn(list, 'openai', 'http://127.0.0.1:8080/v1')).toBeUndefined()
    expect(providerIn(list, 'mine', 'https://api.openai.com/v1')).toBe('openai')
    expect(providerIn({ ...list, providers: { ...list.providers, togetherai: list.providers.openai! } }, 'together', undefined)).toBe('togetherai')
    // Pay as you go and the subscription share a host.
    expect(providerIn(list, 'mine', 'https://api.z.ai/api/paas/v4/')).toBe('zai')
    expect(providerIn(list, 'mine', 'https://api.z.ai/api/coding/paas/v4')).toBe('zai-coding-plan')
    expect(providerIn(list, 'mine', 'https://api.z.ai/other')).toBeUndefined()
  })

  test('add up in a trace, with the calls that are not in it', () => {
    const { totals } = traceOf([entries.start(1, 0), entries.model(2, 1000, { cost: 0.25 }), entries.model(3, 2000, { cost: 0.5 }), entries.model(4, 3000)])
    expect(totals.cost).toEqual({ usd: 0.75, unknown: 1 })
  })

  test('come with what a model can do, where all hosts agree', () => {
    const model = (context: number, more: object = {}): object => ({ limit: { context }, modalities: { input: ['text', 'image'], output: ['text'] }, reasoning: true, ...more })
    const effort = { reasoning_options: [{ type: 'effort' }] }
    const budget = { reasoning_options: [{ type: 'effort' }, { type: 'budget_tokens' }] }
    const { facts } = readList({
      anthropic: { models: { 'claude-new-9': model(1000, effort), 'claude-old-1': model(1000, budget) } },
      a: { models: { 'x/Some.Model:free': model(900), 'claude-new-9': model(800), 'claude-only-here': model(500), draws: model(100, { modalities: { input: ['text'], output: ['image'] } }) } },
      b: { models: { 'some-model': model(700, { modalities: { input: ['text'], output: ['text'] } }), odd: model(-5), odder: { limit: { context: '9' } }, none: null } },
    }, '2026-12-28')
    // A Claude model that Anthropic does not list may refuse the thinking that the engine would ask for.
    expect({ ...facts }).toEqual({ 'claude-new-9': [800, 'ria'], 'claude-old-1': [1000, 'ri'], 'some-model': [700, 'r'], 'claude-only-here': [500, 'i'] })
    expect(factsIn({ ...list, facts }, 'openrouter/some.model')).toEqual([700, 'r'])
    for (const damaged of [undefined, {}, { 'some-model': 5 }, { 'some-model': ['1', 'r'] }, { 'some-model': [1, 'r"x'] }]) expect(factsIn({ ...list, facts: damaged as never }, 'some-model')).toBeUndefined()
    expect(factsIn({ ...list, facts }, 'constructor')).toBeUndefined()
  })

  test('name a model as the Providers page does', () => {
    const body = (plugin: string): string => readFileSync(join(packages, plugin, 'src/model-key.ts'), 'utf8').replace(/^\/\*\*.*?\*\/\n/su, '')
    expect(body('session-info')).toBe(body('providers'))
  })

  test('are there for other plugins, and are fetched for them at most once a day', async () => {
    let asked = 0
    let up = true
    const fresh = { ...answer, openai: { models: { gpt: { ...answer.openai.models.gpt, limit: { context: 5000 }, modalities: { input: ['text'], output: ['text'] } } } } }
    const server = Bun.serve({ port: 0, fetch: () => { asked++; return up ? Response.json(fresh) : new Response('no', { status: 503 }) } })
    try {
      const home = temp()
      const shipped = JSON.parse(readFileSync(join(packages, 'session-info/prices.json'), 'utf8')) as typeof list
      // As if the list that ships were older than a day, whenever this runs.
      const later = Date.parse(shipped.date) + 3 * 86_400_000
      const store = new PriceStore(home, server.url.href, () => later)
      up = false
      await store.refresh()
      await store.refresh()
      expect([asked, store.status().fetched]).toEqual([1, false])
      up = true
      const again = new PriceStore(home, server.url.href, () => later)
      await again.refresh()
      await again.refresh()
      expect([asked, again.status().fetched]).toEqual([2, true])
      expect(again.about('openai', undefined, ['gpt', 'none', '__proto__'])).toEqual({ gpt: { price: { input: 2, output: 8 }, facts: [5000, ''] } })
      expect(again.about('mine', 'http://127.0.0.1:1/v1', ['gpt'])).toEqual({ gpt: { facts: [5000, ''] } })
      again.setOwn('mine/gpt', { input: 1, output: 3, cacheRead: null, cacheWrite: null })
      expect(again.about('mine', 'http://127.0.0.1:1/v1', ['gpt']).gpt?.price).toEqual({ input: 1, output: 3 })
      // A list that an older bundsh fetched has no facts. Those that ship are still right.
      const file = join(home, 'list.json')
      const { facts: _facts, ...old } = JSON.parse(readFileSync(file, 'utf8')) as typeof list
      writeFileSync(file, JSON.stringify(old))
      const upgraded = new PriceStore(home, server.url.href)
      expect(upgraded.status().fetched).toBe(true)
      expect(upgraded.about('mine', undefined, ['claude-opus-5-6'])['claude-opus-5-6']?.facts).toEqual([expect.any(Number), 'ria'])
    } finally {
      await server.stop(true)
    }
  })

  test('that ship are complete enough for the providers most people use', () => {
    const shipped = new PriceStore(temp())
    const { providers } = JSON.parse(readFileSync(join(packages, 'session-info/prices.json'), 'utf8')) as typeof list
    for (const id of ['openai', 'anthropic', 'google', 'deepseek', 'openrouter', 'mistral', 'groq', 'xai', 'fireworks-ai', 'togetherai', 'vercel']) expect([id, Object.keys(providers[id]?.models ?? {}).length > 0]).toEqual([id, true])
    expect(shipped.status()).toMatchObject({ fetched: false, auto: false, busy: false, error: null, own: [] })
    expect(shipped.status().models).toBeGreaterThan(5000)
  })

  test('are fetched only when asked, survive a restart, and a failure keeps the old ones', async () => {
    let asked: unknown[] = []
    let body: string | undefined = JSON.stringify(answer)
    const server = Bun.serve({ port: 0, fetch: (request) => { asked.push([request.method, new URL(request.url).pathname + new URL(request.url).search, request.headers.get('cookie')]); return body === undefined ? new Response('no', { status: 503 }) : new Response(body) } })
    try {
      const home = temp()
      const store = new PriceStore(home, server.url.href)
      store.looked()
      expect(store.price('openai', 'gpt', undefined)).toBeUndefined()
      expect(asked).toHaveLength(0)
      await Promise.all([store.update(), store.update()])
      expect(asked).toEqual([['GET', '/', null]])
      expect(store.price('openai', 'gpt', undefined)).toMatchObject({ input: 2, from: 'list' })
      const again = new PriceStore(home, server.url.href)
      expect(again.status()).toMatchObject({ fetched: true, models: 4 })
      for (const wrong of [undefined, '{}', 'not json']) {
        body = wrong
        await again.update()
        expect(again.status().error).toBeTruthy()
        expect(again.price('openai', 'gpt', undefined)).toMatchObject({ input: 2 })
      }
      // Turned on, but fetched a moment ago. Then as if it were two days ago.
      again.setAuto(true)
      asked = []
      again.looked()
      expect(asked).toHaveLength(0)
      body = JSON.stringify(answer)
      const file = join(home, 'settings.json')
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), fetchedAt: Date.now() - 2 * 86_400_000 }))
      const later = new PriceStore(home, server.url.href)
      later.looked()
      later.looked()
      await later.update()
      expect(asked).toHaveLength(1)
    } finally {
      await server.stop(true)
    }
  })

  test('that the user typed come before the list, and can be taken away', () => {
    const home = temp()
    const store = new PriceStore(home)
    expect(store.setOwn('local/some/model', { input: 1, output: 2, cacheRead: null, cacheWrite: null })).toBe(true)
    expect(store.setOwn('no-provider', { input: 1, output: 2, cacheRead: null, cacheWrite: null })).toBe(false)
    const again = new PriceStore(home)
    expect(again.price('local', 'some/model', 'http://127.0.0.1:1/v1')).toEqual({ input: 1, output: 2, cacheRead: null, cacheWrite: null, larger: [], from: 'own' })
    again.setOwn('local/some/model', undefined)
    expect(again.price('local', 'some/model', undefined)).toBeUndefined()
    writeFileSync(join(home, 'settings.json'), '{"auto":"yes","own":{"a/b":{"input":"1"},"c/d":null}}')
    expect(new PriceStore(home).status()).toMatchObject({ auto: false, own: [] })
  })
})

describe('the requests of a session', () => {
  const request = (at: number, more: Partial<NetworkEvent> = {}): NetworkEvent => ({ id: at, at, session: 's', protocol: 'https', method: 'GET', host: 'a.example', state: 'done', status: 200, ms: 10, ...more })
  const during = (list: readonly Entry[], event: NetworkEvent): string[] => placeAll([event], traceOf(list).runs, 's')[0]!.calls.map((call) => call.key)

  test('belong to the call that was open when they started', () => {
    const list = [entries.start(1, 0), entries.model(2, 1000), entries.call(3, 1100, 'c1'), entries.result(4, 1500, 'c1', { durationMs: 400 }), entries.end(5, 1600)]
    expect([500, 1050, 1200, 1550].map((at) => during(list, request(at)))).toEqual([['2'], [], ['4'], []])
    // A subagent's calls are in its own trace.
    expect(during(list, request(1200, { session: 'child', parents: ['s'] }))).toEqual([])
  })

  test('name every tool that ran at that moment, and the program\'s call instead of the program', () => {
    const two = [entries.start(1, 0), entries.result(2, 500, 'c1', { durationMs: 400 }), entries.result(3, 600, 'c2', { durationMs: 400 })]
    expect(during(two, request(300))).toEqual(['2', '3'])
    expect(during(two, request(550))).toEqual(['3'])
    const program = [entries.start(1, 0), entries.subResult(2, 300, 's1'), entries.result(3, 500, 'c1', { durationMs: 400 })]
    expect(during(program, request(280))).toEqual(['2'])
    // With another tool beside the program nobody knows.
    expect(during([...program, entries.result(4, 600, 'c2', { durationMs: 500 })], request(280)).sort()).toEqual(['2', '3', '4'])
  })

  test('belong to the try that was at work, and to a tool without a result while the run goes on', () => {
    const tries = [entries.start(1, 0), entries.model(2, 400, { durationMs: 400, attempt: true, error: 'busy' }), entries.model(3, 1000, { durationMs: 1000 })]
    expect([200, 700].map((at) => during(tries, request(at)))).toEqual([['2'], ['3']])
    const running = [entries.start(1, 0), entries.call(2, 100, 'c1')]
    expect(during(running, request(9000))).toEqual(['waiting-2'])
    expect(during([...running, entries.end(3, 200)], request(9000))).toEqual([])
  })

  test('are in the run before the next one, or in none when they are older than what is loaded', () => {
    const { runs } = traceOf([entries.start(1, 100), entries.end(2, 200), entries.start(3, 1000, 2), entries.end(4, 1100, 2)])
    expect(placeAll([50, 150, 900, 1000].map((at) => request(at)), runs, 's').map(({ run }) => run)).toEqual([null, 0, 0, 1])
  })

  test('are summed by host, and a size that nobody reported is not zero', () => {
    const events = [request(1, { sent: 5, received: 100, first: true }), request(2, { sent: 5, received: 50, status: 500 }), request(3, { host: undefined, address: '10.0.0.1', method: undefined, status: undefined }), request(4, { host: 'b.example', state: 'failed', status: undefined, error: 'ENOTFOUND', sent: 0, received: 0 })]
    expect(networkOf(events)).toEqual({
      events, requests: 4, failed: 2, sent: 10, received: 150,
      hosts: [
        { host: 'a.example', requests: 2, failed: 1, sent: 10, received: 150, first: true },
        { host: 'b.example', requests: 1, failed: 1, sent: 0, received: 0, first: false },
        { host: '10.0.0.1', requests: 1, failed: 0, sent: null, received: null, first: false },
      ],
    })
    expect(events.map((event) => outcomeOf(event))).toEqual(['200', '500', 'closed', 'ENOTFOUND'])
    expect(events.map(isFailed)).toEqual([false, true, false, true])
    // The figures count all of them, the list has the newest.
    const many = networkOf(Array.from({ length: 1_500 }, (_, index) => request(index)))
    expect([many.requests, many.events.length, many.events[0]!.at]).toEqual([1_500, 1_000, 500])
  })

  test('are drawn on one axis: overlapping ones apart, and an endless connection does not stretch it', () => {
    const bars = [{ start: 0, end: 10 }, { start: 5, end: 8 }, { start: 10, end: 12 }, { start: 6, end: 9 }]
    expect(lanesOf(bars, 6)).toEqual([[bars[0]!, bars[2]!], [bars[1]!], [bars[3]!]])
    expect(lanesOf(bars, 2).flat()).toHaveLength(4)
    const { runs } = traceOf([entries.start(1, 0), entries.end(2, 1000)])
    const placed = (event: NetworkEvent): ReturnType<typeof placeAll> => placeAll([event], runs, 's')
    expect([endOf(runs[0]!, placed(request(900, { ms: 500 })), null), endOf(runs[0]!, placed(request(900, { ms: 9_000_000, method: undefined })), null), endOf(runs[0]!, [], 5000)]).toEqual([1400, 1000, 5000])
    expect([marksOf(20_000), marksOf(1), marksOf(730)]).toEqual([[0, 5000, 10_000, 15_000, 20_000], [0, 1], [0, 200, 400, 600]])
  })

  test('of a subagent say which one', () => {
    const names = new Map([['child', 'Look']])
    expect([request(1), request(1, { session: 'child', parents: ['s'] }), request(1, { session: 'deep', parents: ['child', 's'] }), request(1, { session: 'x', parents: ['s'] })].map((event) => subagentOf(event, 's', names))).toEqual([null, 'Look', 'Look', 'a subagent'])
  })
})

describe('in the real engine', () => {
  /** A session that stays open: two turns, three model calls with tokens, and a tool that failed. */
  async function withSession(env: Record<string, string | undefined>, use: (ask: (path: string, init?: RequestInit) => Promise<Response>, url: string, outcome: { tools: string[] }) => Promise<void>): Promise<void> {
    const cwd = temp()
    mkdirSync(join(cwd, '.git'))
    writeFileSync(join(cwd, 'one.txt'), 'one\n')
    const steps: Step[] = [
      { call: ['read', { file_path: join(cwd, 'one.txt') }], usage: { inputTokens: 1000, cacheReadTokens: 3000, cacheWriteTokens: 200, outputTokens: 20 } },
      { call: ['read', { file_path: join(cwd, 'missing.txt') }], usage: { inputTokens: 500, cacheReadTokens: 4000, outputTokens: 30 } },
      { say: 'Done', usage: { inputTokens: 800, cacheReadTokens: 4200, outputTokens: 40, reasoningTokens: 5 } },
    ]
    const { args, output } = scripted(env, { info: { cwd, stays: true, steps, then: ['Go again'] } })
    const app = launch({ env, args })
    try {
      await app.until('scripted agents finished')
      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(url, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
      const outcome = JSON.parse(readFileSync(output, 'utf8')) as { info: { tools: string[] } }
      await use((path, init = {}) => fetch(new URL(path, url), { ...init, headers: { cookie, ...init.headers as Record<string, string> } }), url, outcome.info)
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  }

  const route = (name: string, more = ''): string => `${INFO_ROUTE}/${name}?session=scripted-info${more}`

  test.concurrent('answers the overview with the session, its totals by model and its state', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask) => {
      const response = await ask(route('overview'))
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      const overview = await response.json() as Overview
      expect(overview.session).toMatchObject({ id: 'scripted-info', entries: expect.any(Number), model: 'scripted', provider: 'scripted', effort: null, origin: null, parent: null })
      expect(overview.session.cwd).toBeTruthy()
      expect(overview.state).toBe('idle')
      expect(overview.turns).toBe(2)
      // One call reported reasoning tokens and the others did not, so the sum has none.
      expect(overview.totals).toMatchObject({ modelCalls: 4, toolCalls: 2, errors: 1, usage: { input: 2300, output: 90, cacheRead: 11_200, cacheWrite: 200, reasoning: null } })
      expect(overview.models).toEqual([{ model: 'scripted/scripted', calls: 4, usage: { input: 2300, output: 90, cacheRead: 11_200, cacheWrite: 200, reasoning: null }, cost: { usd: 0, unknown: 4 }, price: null }])
      expect(overview.process.pid).toBeGreaterThan(0)
      // The engine is its own process, not the one that runs the tests.
      expect(overview.process.pid).not.toBe(process.pid)
      expect(overview.children).toEqual([])
    })
  }, 60_000)

  test.concurrent('answers the prompt, the tools and the context', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask) => {
      const detail = await (await ask(route('detail'))).json() as Detail
      expect(detail.prompt.sections.length).toBeGreaterThan(0)
      for (const section of detail.prompt.sections) expect([section.name.length > 0, section.text.length > 0]).toEqual([true, true])
      // Sections stand in the order the model reads them.
      expect(detail.prompt.tools.map((tool) => tool.name)).toContain('read')
      expect(detail.prompt.tools.find((tool) => tool.name === 'read')).toMatchObject({ deferred: false, description: expect.any(String), parameters: expect.any(Object) })
      const roles = detail.context.messages.map((message) => message.role)
      expect(roles).toContain('system')
      expect(roles).toContain('user')
      expect(roles).toContain('assistant')
      expect(roles).toContain('tool')
      expect(detail.context.messages.find((message) => message.role === 'tool')).toMatchObject({ tool: 'read', chars: expect.any(Number) })
      // The last reply reported no tokens, so the last request is the one before it.
      expect(detail.context.last).toMatchObject({ model: 'scripted', usage: { input: 800, output: 40, cacheRead: 4200, reasoning: 5 } })
      expect(detail.context.count).toBe(detail.context.messages.length)
    })
  }, 60_000)

  test.concurrent('pages the entries, and says what came after', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask) => {
      const page = await (await ask(route('entries', '&limit=12'))).json() as Page
      expect(page.more).toBe(true)
      expect(page.entries).toHaveLength(12)
      // Oldest first, and never out of order.
      expect(page.entries.map((entry) => entry.seq)).toEqual([...page.entries].sort((a, b) => a.seq - b.seq).map((entry) => entry.seq))
      const kinds = new Set(page.entries.map((entry) => entry.kind))
      expect(kinds.has('other')).toBe(true)

      const whole = await (await ask(route('entries'))).json() as Page
      const types = new Set(whole.entries.map((entry) => entry.type))
      for (const type of ['turn/start', 'user/message', 'assistant/message', 'tool/call', 'tool/result', 'turn/end', 'request/header', 'step/start']) expect([type, types.has(type)]).toEqual([type, true])
      expect(whole.entries.filter((entry) => entry.kind === 'model')).toHaveLength(4)
      expect(whole.entries.find((entry) => entry.kind === 'model' && entry.time === whole.entries.filter((each) => each.kind === 'model')[0]!.time)).toMatchObject({ provider: 'scripted', model: 'scripted', durationMs: expect.any(Number), firstTokenMs: null, stopReason: 'tool-calls', error: null, attempt: false })
      const failed = whole.entries.find((entry) => entry.kind === 'tool-result' && entry.isError)
      expect(failed).toMatchObject({ kind: 'tool-result', name: 'read', isError: true, durationMs: expect.any(Number), argumentBytes: expect.any(Number) })
      expect(whole.entries.find((entry) => entry.kind === 'turn-end')).toMatchObject({ reason: 'completed', failed: false })

      // What the page draws from this: a run for each of the engine's turns, and none besides, each titled by what the user wrote.
      // The other messages of a turn are the engine's own additions to the context.
      const trace = traceOf(whole.entries)
      expect(trace.runs.map((run) => run.input)).toEqual(['Go', 'Go again'])
      expect(trace.runs.every((run) => run.entry !== null)).toBe(true)
      // How many the engine adds in between depends on the folder, so only this much is fixed.
      const inputs = whole.entries.filter((entry) => entry.kind === 'input').map((entry) => entry.kind === 'input' && entry.fromUser)
      expect([inputs[0], inputs.at(-1), inputs.slice(1, -1).every((fromUser) => !fromUser)]).toEqual([true, true, true])
      // The first turn: two tool calls, one of which failed, and a reply. The second: a reply alone.
      expect(trace.runs.map((run) => [run.totals.modelCalls, run.totals.toolCalls, run.totals.errors])).toEqual([[3, 2, 1], [1, 0, 0]])

      // Earlier pages, and then nothing new. Sequence numbers start at zero.
      const first = whole.entries[0]!.seq
      const earlier = await (await ask(route('entries', `&before=${first}&limit=3`))).json() as Page
      expect(earlier.entries.length).toBeLessThanOrEqual(3)
      expect(earlier.entries.every((entry) => entry.seq < first)).toBe(true)
      expect(await (await ask(route('entries', '&before=0'))).json() as Page).toEqual({ entries: [], more: false })
      const newest = whole.entries.at(-1)!.seq
      const after = await (await ask(route('entries', `&after=${newest}`))).json() as Page
      expect(after).toEqual({ entries: [], more: false })
      expect((await (await ask(route('entries', `&after=${newest - 3}`))).json() as Page).entries).toHaveLength(3)
    })
  }, 60_000)

  test.concurrent('answers one whole event, the state, and refuses what is not there', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask) => {
      const state = await (await ask(route('state'))).json() as State
      expect(state).toEqual({ seq: expect.any(Number), state: 'idle', network: 0 })
      const event = await (await ask(route('event', `&seq=${state.seq - 1}`))).json() as { seq: number; type: string; data: unknown }
      expect(event.seq).toBe(state.seq - 1)
      expect(typeof event.type).toBe('string')

      expect((await ask(route('event', `&seq=${state.seq + 50}`))).status).toBe(404)
      for (const session of ['', 'nobody', '../x']) expect((await ask(`${INFO_ROUTE}/overview?session=${encodeURIComponent(session)}`)).status).toBe(404)
      for (const more of ['&limit=abc', '&limit=0', '&limit=999', '&before=1.5', '&before=-1', '&after=x']) expect([more, (await ask(route('entries', more))).status]).toEqual([more, 400])
      expect((await ask(route('event', '&seq=-4'))).status).toBe(400)
    })
  }, 60_000)

  test.concurrent('gives the model no tool and changes nothing', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask, _url, outcome) => {
      const before = await (await ask(route('state'))).json() as State
      for (const name of ['overview', 'detail', 'entries', 'state', 'network']) await ask(route(name))
      expect(await (await ask(route('state'))).json() as State).toEqual(before)
      expect(outcome.tools.some((tool) => /session-info|session_info/u.test(tool))).toBe(false)
    })
  }, 60_000)

  test.concurrent('estimates the cost once the user has set a price, and refuses what is none', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (ask) => {
      const post = (path: string, body: unknown, type = 'application/json'): Promise<Response> => ask(`${INFO_ROUTE}/${path}`, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
      const price = { input: 10, output: 100, cacheRead: 1, cacheWrite: null }
      expect((await post('prices/own', { model: 'scripted/scripted', price }, 'text/plain')).status).toBe(415)
      for (const wrong of [{ model: 'scripted/scripted' }, { model: 'scripted', price }, { model: 'scripted/scripted', price: { ...price, input: -1 } }]) expect((await post('prices/own', wrong)).status).toBe(400)
      const status = await (await post('prices/own', { model: 'scripted/scripted', price })).json() as PriceStatus
      expect(status).toMatchObject({ auto: false, fetched: false, own: [{ model: 'scripted/scripted', ...price }] })
      const overview = await (await ask(route('overview'))).json() as Overview
      // 2,300 and the 200 written to the cache at $10, 11,200 at $1, 90 at $100. The reply without tokens is not in it.
      expect(overview.totals.cost).toEqual({ usd: expect.closeTo((25_000 + 11_200 + 9_000) / 1e6, 10), unknown: 1 })
      expect(overview.models[0]).toMatchObject({ price: { from: 'own' }, cost: { unknown: 1 } })
      const { entries: found } = await (await ask(route('entries'))).json() as Page
      const costs = found.flatMap(entry => entry.kind === 'model' ? [entry.cost] : [])
      expect(costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)).toBeCloseTo(overview.totals.cost.usd, 10)
      expect(costs).toContain(null)
    })
  }, 60_000)

  test.concurrent('learns from the engine which address the user gave a provider', async () => {
    const env = freshEnv({ HOME: temp() })
    const probe = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/settings-probe')
    mkdirSync(probe, { recursive: true })
    writeFileSync(join(probe, 'package.json'), '{ "name": "@fixture/settings-probe", "version": "0.0.0", "type": "module", "main": "./index.js" }')
    writeFileSync(join(probe, 'index.js'), `export const inject = ['settings']
export function apply(ctx) { setTimeout(() => console.log('described ' + JSON.stringify(ctx.settings.describe({ redactSecrets: true }).filter(({ ns }) => ns.startsWith('llm-')).map(({ ns, value }) => ({ ns, value }))) + ' end'), 1000) }`)
    const patch = join(temp(), 'patch.yml')
    writeFileSync(patch, JSON.stringify([
      { id: 'llm-pi-ai', config: { providers: { openai: { baseURL: 'http://127.0.0.1:9/v1', apiKeyEnv: 'NONE' }, anthropic: { apiKeyEnv: 'NONE' } } } },
      { insert: [{ id: 'settings-probe', name: '@fixture/settings-probe' }] },
    ]))
    const app = launch({ env, args: ['--patch', patch] })
    try {
      await app.until(' end')
      const found = /described (.*) end/u.exec(app.stdout() + app.stderr())![1]!
      const addresses = addressesOf({ describe: () => JSON.parse(found) as { ns: string; value: unknown }[] })
      expect(Object.fromEntries(addresses)).toEqual({ openai: 'http://127.0.0.1:9/v1' })
    } finally {
      await app.stop()
    }
  }, 60_000)

  test.concurrent('lets only the signed-in owner in', async () => {
    await withSession(freshEnv({ HOME: temp() }), async (_ask, url) => {
      for (const name of ['overview', 'detail', 'entries', 'state', 'network', 'request']) {
        const stranger = await fetch(new URL(route(name), url))
        expect([name, [401, 403].includes(stranger.status)]).toEqual([name, true])
      }
    })
  }, 60_000)

  test.concurrent('shows the requests of a session in the call that made them, masked, and none when the network plugin is off', async () => {
    const server = Bun.serve({ port: 0, fetch: () => new Response('<p>hello</p>', { headers: { 'content-type': 'text/html' } }) })
    const run = async (env: Record<string, string | undefined>, use: (ask: (path: string) => Promise<Response>) => Promise<void>): Promise<void> => {
      const { args } = scripted(env, { info: { cwd: temp(), stays: true, approve: true, steps: [{ call: ['web_fetch', { url: `http://localhost:${server.port}/page?api_key=SECRET` }] }, { say: 'Done' }] } })
      const app = launch({ env, args })
      try {
        await app.until('scripted agents finished')
        const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
        const cookie = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
        await use((path) => fetch(new URL(path, url), { headers: { cookie } }))
      } finally {
        await app.stop()
      }
      expect(app.stderr()).not.toMatch(/^bundsh-/mu)
    }
    try {
      await run(freshEnv({ HOME: temp() }), async (ask) => {
        const network = await (await ask(route('network'))).json() as Network
        const event = network.events.find(({ port }) => port === server.port)!
        expect(event).toMatchObject({ session: 'scripted-info', host: 'localhost', status: 200, received: 12 })
        expect(JSON.stringify(network)).not.toContain('SECRET')
        expect((await (await ask(route('state'))).json() as State).network).toBeGreaterThan(0)
        const { entries: stored } = await (await ask(route('entries'))).json() as Page
        expect(placeAll([event], traceOf(stored).runs, 'scripted-info')[0]).toMatchObject({ key: keyOf(event), run: 0, calls: [{ kind: 'tool', data: { name: 'web_fetch' } }] })
        const inside = await (await ask(route('request', `&id=${event.id}&at=${event.at}`))).json() as Inside
        expect(inside).toMatchObject({ method: 'GET', received: { text: '<p>hello</p>' } })
        expect(JSON.stringify(inside)).not.toContain('SECRET')
        expect((await ask(route('request', `&id=${event.id}&at=1`))).status).toBe(404)
        expect((await ask(route('request', '&id=x'))).status).toBe(400)
        expect((await ask(`${INFO_ROUTE}/network?session=nobody`)).status).toBe(404)
      })
      const env = freshEnv({ HOME: temp() })
      await bundsh(env, 'plugin', 'disable', 'network')
      await run(env, async (ask) => {
        expect(await (await ask(route('state'))).json()).toMatchObject({ network: null })
        for (const name of ['network', 'request']) expect([name, (await ask(route(name))).status]).toEqual([name, 404])
        expect((await ask(route('overview'))).status).toBe(200)
      })
    } finally {
      await server.stop(true)
    }
  }, 90_000)

  test.concurrent('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const url = /"id":"@bundsh\/session-info","url":"([^"]+)"/u.exec(page)?.[1]
      expect(url).toBeDefined()
      const served = await (await get(`/${url}`)).text()
      expect(served.startsWith(clientBundle.trimEnd().slice(0, 1_000))).toBe(true)
    })
  }, 60_000)

  test.concurrent('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})

test('a JSON body is only indented, so that it shows what was sent', () => {
  const plain = '{"a":[1,"x: {,} \\"y\\" \\\\",{}],"b":{"c":null},"d":[ ]}'
  expect(indented(plain)).toBe(JSON.stringify(JSON.parse(plain), undefined, 2))
  expect(indented('{"id":1234567890123456789,"n":1.0,"n":1e2,"s":"\\u0041\\/"}')).toBe('{\n  "id": 1234567890123456789,\n  "n": 1.0,\n  "n": 1e2,\n  "s": "\\u0041\\/"\n}')
  for (const other of ['{"a":1', 'data: {"a":1}\n', '12', '']) expect(indented(other)).toBe(other)
  // Indenting this would take far more memory than the text itself.
  const deep = '['.repeat(5_000) + ']'.repeat(5_000)
  expect(indented(deep)).toBe(deep)
})
