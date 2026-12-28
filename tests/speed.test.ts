import { describe as group, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, estimateTokens, formatSeconds, formatSpeed, Meter, speedOf, type Entry, type Reading } from '../packages/speed/src/meter.ts'
import { buildClient } from '../scripts/build-speed.ts'
import { freshEnv, open, packages, temp } from './helpers.ts'

const lib = join(packages, 'speed/lib')
const clientBundle = readFileSync(join(lib, 'client.js'), 'utf8')

/** Eight characters, so that it counts as two tokens. */
const TWO = 'abcdefgh'
const start = (time: number, step = 1): Entry => ({ event: { type: 'step/start', time, data: { turn: 1, step } } })
const piece = (time: number, text = TWO, attemptId = 'a'): Entry => ({ event: { type: 'assistant/live-chunk', time, data: { attemptId, turn: 1, step: 1, chunk: { type: 'text-delta', text } } } })
const failed = (time: number): Entry => ({ event: { type: 'assistant/attempt', time, data: { turn: 1, step: 1, stream: [] } } })
/** A reply of `chars` characters whose first token came at `first`. */
const reply = (time: number, first: number, usage?: object, { step = 1, chars = 400, content = [{ type: 'text', text: 'x'.repeat(chars) }] as object[] } = {}): Entry =>
  ({ event: { type: 'assistant/message', time, data: { turn: 1, step, usage, message: { content, source: { model: 'qwen' } }, stream: [{ type: 'chunk', time: first - 50, chunk: { type: 'block-start' } }, { type: 'text-chunks', time0: first - 10, dt: [10], texts: ['', 'x'] }] } } })

/** The engine's event window, which counts how often all of it was read. */
function session(entries: Entry[] = []) {
  const meter = new Meter()
  let revision = 0
  let reads = 0
  const push = (change: { kind: string; entries?: Entry[]; entry?: Entry }, now: number): void => {
    meter.update({ get entries() { reads++; return entries }, revision, change }, now)
  }
  push({ kind: 'replace', entries }, 0)
  return {
    meter,
    reads: () => reads,
    append: (entry: Entry, now = entry.event.time) => { entries.push(entry); revision++; push({ kind: 'append', entries: [entry] }, now) },
    settle: (entry: Entry | undefined, now = 0) => { revision++; push({ kind: 'settle-assistant', entry }, now) },
    prepend: (older: Entry[], now = 0) => { entries.unshift(...older); revision++; push({ kind: 'prepend', entries: older }, now) },
    /** The page was disconnected and missed something. */
    skip: (now = 0) => { revision += 5; push({ kind: 'append', entries: [] }, now) },
  }
}

group('a complete reply', () => {
  test('is measured from its first token, with the count of the provider', () => {
    const { last, live } = session([start(1_000), reply(5_000, 3_000, { outputTokens: 80 })]).meter.read(0)
    expect(live).toBeUndefined()
    expect(last).toEqual({ tokens: 80, ms: 2_000, waitMs: 2_000, model: 'qwen', estimated: false })
    expect(speedOf(last!)).toBe(40)
  })

  test('is estimated when the provider sends no count', () => {
    for (const usage of [undefined, { outputTokens: 0 }]) expect(session([start(0), reply(2_000, 1_000, usage)]).meter.read(0).last).toMatchObject({ tokens: 100, estimated: true })
  })

  test('leaves out tokens that were thought in secret, before the first one came', () => {
    const usage = { outputTokens: 900, reasoningTokens: 800 }
    expect(session([reply(2_000, 1_000, usage)]).meter.read(0).last).toMatchObject({ tokens: 100, estimated: false })
    const open = [{ type: 'reasoning', text: 'x'.repeat(3_200) }, { type: 'text', text: 'x'.repeat(400) }]
    expect(session([reply(2_000, 1_000, usage, { content: open })]).meter.read(0).last).toMatchObject({ tokens: 900 })
  })

  test('counts a tool call as well', () => {
    const call = { event: { type: 'assistant/message', time: 2_000, data: { turn: 1, step: 1, message: { content: [{ type: 'tool-call', name: 'write', arguments: 'x'.repeat(200) }] }, stream: [{ type: 'tool-call-chunks', time0: 1_000, dt: [], name: 'write', args: [''] }] } } }
    expect(session([call]).meter.read(0).last).toMatchObject({ tokens: 50, ms: 1_000 })
  })

  test('is skipped when it came at once or was very short, and the one before it stays', () => {
    const entries = [start(0), reply(2_000, 1_000, { outputTokens: 80 }), start(3_000, 2), reply(4_000, 3_990, { outputTokens: 500 }, { step: 2 }), reply(6_000, 5_000, { outputTokens: 2 })]
    expect(session(entries).meter.read(0).last).toMatchObject({ tokens: 80, waitMs: 1_000 })
    const live = session()
    for (const entry of entries) live.append(entry)
    expect(live.meter.read(0).last).toMatchObject({ tokens: 80 })
  })

  test('does not say how long the first token took after a failed attempt', () => {
    expect(session([start(0), failed(5_000), reply(9_000, 7_000, { outputTokens: 80 })]).meter.read(0).last).toMatchObject({ ms: 2_000, waitMs: undefined })
  })

  test('is found on an older page, while another one arrives', () => {
    const page = session([piece(10_000), piece(12_000)])
    expect(page.meter.read(0).last).toBeUndefined()
    page.prepend([start(0), reply(2_000, 1_000, { outputTokens: 80 })])
    expect(page.meter.read(0).last).toMatchObject({ tokens: 80 })
    expect(page.meter.isLive).toBe(true)
  })
})

group('a reply that arrives', () => {
  /** Two tokens every 100 ms: 20 per second. */
  const stream = (page: ReturnType<typeof session>, from: number, to: number, attempt = 'a', skew = 0): void => {
    for (let time = from; time <= to; time += 100) page.append(piece(time, TWO, attempt), time + skew)
  }

  test('has a speed after a second, although the clocks differ', () => {
    const page = session()
    stream(page, 1_000, 1_900, 'a', -500_000)
    expect(page.meter.isLive).toBe(true)
    expect(page.meter.read(-498_100).live).toBeUndefined()
    stream(page, 2_000, 3_000, 'a', -500_000)
    expect(page.meter.read(-497_000).live).toBeCloseTo(20)
  })

  test('follows a change of speed, and falls when nothing arrives', () => {
    const page = session()
    stream(page, 0, 20_000)
    for (let time = 21_000; time <= 27_000; time += 1_000) page.append(piece(time))
    expect(page.meter.read(27_000).live).toBeCloseTo(2)
    // A pause between two tokens is normal. A long one is not.
    expect(page.meter.read(27_900).live).toBeCloseTo(2)
    expect(page.meter.read(38_000).live).toBeLessThan(0.7)
  })

  test('learns from the count of the last reply how long a token is', () => {
    // 400 characters were 200 tokens, not 100.
    const page = session([start(0), reply(2_000, 1_000, { outputTokens: 200 })])
    page.append(start(3_000, 2))
    stream(page, 4_000, 6_000)
    expect(page.meter.read(6_000).live).toBeCloseTo(40)
    // Ten times as many must be something else that was not shown.
    page.append(reply(7_000, 4_000, { outputTokens: 1_000 }))
    stream(page, 8_000, 10_000, 'b')
    expect(page.meter.read(10_000).live).toBeCloseTo(20)
  })

  test('starts over with a new attempt, and ends with each kind of end', () => {
    const page = session()
    stream(page, 0, 5_000)
    page.append(piece(5_100, TWO, 'b'))
    expect(page.meter.read(5_100).live).toBeUndefined()
    const ends: [string, (page: ReturnType<typeof session>) => void][] = [
      ['reply', page => page.append(reply(5_100, 0, { outputTokens: 80 }))],
      ['stopped', page => page.settle(reply(5_100, 0))],
      ['failed', page => page.settle(failed(5_100))],
      ['abandoned', page => page.settle(undefined)],
      ['turn', page => page.append({ event: { type: 'turn/end', time: 5_100, data: {} } })],
    ]
    for (const [name, end] of ends) {
      const page = session()
      stream(page, 0, 5_000)
      end(page)
      expect([name, page.meter.isLive]).toEqual([name, false])
    }
  })

  test('reads the whole session only at the start and after a gap', () => {
    const page = session([start(0), reply(2_000, 1_000, { outputTokens: 80 })])
    stream(page, 3_000, 60_000)
    expect(page.reads()).toBe(1)
    page.skip()
    expect(page.reads()).toBe(2)
    expect(page.meter.read(0)).toMatchObject({ last: { tokens: 80 } })
    expect(page.meter.isLive).toBe(true)
  })
})

group('the text', () => {
  test('is short', () => {
    expect([0, 0.44, 9.94, 9.96, 41.6, 1_234].map(formatSpeed)).toEqual(['0', '0.4', '9.9', '10', '42', '1234'])
    expect([90, 1_240, 9_960, 59_400, 59_900, 125_000].map(formatSeconds)).toEqual(['0.1 s', '1.2 s', '10 s', '59 s', '1 min 0 s', '2 min 5 s'])
  })

  test('says what was counted and what was estimated', () => {
    const last: Reading['last'] = { tokens: 512, ms: 12_800, waitMs: 800, model: 'qwen', estimated: false }
    expect(describe({ live: undefined, last })).toBe('Last reply (qwen): 512 tokens in 13 s, 40 per second. First token after 0.8 s')
    expect(describe({ live: 38.2, last: undefined })).toBe('Now: about 38 tokens per second')
    expect(describe({ live: undefined, last: { ...last, estimated: true, model: undefined, waitMs: undefined } })).toBe('Last reply: about 512 tokens in 13 s, about 40 per second')
  })

  test('estimates Chinese by the character, and a line of 200 KB at once', () => {
    expect(estimateTokens(TWO)).toBe(2)
    expect(estimateTokens('你好世界吗呢')).toBe(4)
    const line = 'a你'.repeat(100_000)
    // The fastest of some runs, because a busy computer can stop any one of them for longer than this.
    const times = Array.from({ length: 5 }, () => {
      const started = performance.now()
      estimateTokens(line)
      return performance.now() - started
    })
    expect(Math.min(...times)).toBeLessThan(100)
  })
})

group('in the real engine', () => {
  test.concurrent('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const url = /"id":"@bundsh\/speed","url":"([^"]+)"/u.exec(page)?.[1]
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
