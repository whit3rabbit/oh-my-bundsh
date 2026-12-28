import { describe, expect, test } from 'bun:test'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compact, duration, estimate, percent } from '../packages/session-info/src/format.ts'
import { contextOf, INFO_ROUTE, type Detail, type Entry, type Inside, type Network, type NetworkEvent, type Overview, type Page, type State, type Usage } from '../packages/session-info/src/shared.ts'
import { endOf, isFailed, keyOf, lanesOf, marksOf, networkOf, outcomeOf, placeAll, subagentOf } from '../packages/session-info/src/network.ts'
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
    usage: usage(), stopReason: 'tool-calls', error: null, textChars: 0, thinkingChars: 0, calls: [], preview: '', attempt: false, ...extra,
  }),
  call: (seq: number, time: number, callId: string, name = 'read'): Entry => ({ kind: 'tool-call', seq, time, type: 'tool/call', callId, name, bytes: 12 }),
  result: (seq: number, time: number, callId: string, extra: Partial<Extract<Entry, { kind: 'tool-result' }>> = {}): Entry => ({
    kind: 'tool-result', seq, time, type: 'tool/result', callId, name: 'read', durationMs: 100, argumentBytes: 12, isError: false, error: null, chars: 50, images: 0, preview: 'ok', ...extra,
  }),
  subCall: (seq: number, time: number, callId: string): Entry => ({ kind: 'sub-call', seq, time, type: 'tool/ptc-dispatch-start', callId, parent: 'c1', name: 'grep' }),
  subResult: (seq: number, time: number, callId: string): Entry => ({ kind: 'sub-result', seq, time, type: 'tool/ptc-dispatch', callId, name: 'grep', durationMs: 40, isError: false, error: null }),
  compaction: (seq: number, time: number): Entry => ({ kind: 'compaction', seq, time, type: 'compaction/summary', shadowedTokens: 1200 }),
  other: (seq: number, time: number, type: string): Entry => ({ kind: 'other', seq, time, type }),
  prompt: (seq: number, time: number): Entry => ({ kind: 'prompt', seq, time, type: 'system/message', set: ['harness:identity'], retired: [], contentChars: 40 }),
}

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
    expect(run!.totals).toEqual({ modelCalls: 1, toolCalls: 1, errors: 0, usage: usage() })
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
    expect([840, 2400, 192_000].map(duration)).toEqual(['840 ms', '2.4 s', '3 min 12 s'])
    expect(estimate(8000)).toBe('~2K tokens')
    expect([percent(6200, 10_000), percent(0, 0)]).toEqual(['62%', '—'])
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
    expect(events.map(outcomeOf)).toEqual(['200', '500', 'closed', 'ENOTFOUND'])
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
      expect(overview.models).toEqual([{ model: 'scripted/scripted', calls: 4, usage: { input: 2300, output: 90, cacheRead: 11_200, cacheWrite: 200, reasoning: null } }])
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
