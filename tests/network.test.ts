import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { join } from 'node:path'
import { Audit } from '../packages/network/src/audit.ts'
import { codeOf, observe, programName } from '../packages/network/src/observe.ts'
import { Poll } from '../packages/network/src/poll.ts'
import { Processes, type Process } from '../packages/network/src/processes.ts'
import { AUDIT_ROUTE, CLEAR_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type AuditEntry, type NetworkEvent, type StreamMessage } from '../packages/network/src/shared.ts'
import { parseLsof, parseNet, parsePs, parseStat, type Connection } from '../packages/network/src/sockets.ts'
import { belongsTo, Store } from '../packages/network/src/store.ts'
import { duration, hiddenIn, isLocal, lookups, matches, outcomeOf, ownerOf, receive, targetOf } from '../packages/network/src/view.ts'
import { buildClient } from '../scripts/build-network.ts'
import { bundsh, freshEnv, launch, open, packages, scripted, temp, type Scenario } from './helpers.ts'

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/slow') await Bun.sleep(5_000)
    if (pathname === '/endless') return new Response(new ReadableStream({ async pull(controller) { await Bun.sleep(10); controller.enqueue(new Uint8Array(8)) } }))
    return new Response('<p>hello</p>', { headers: { 'content-type': 'text/html' } })
  },
})
afterAll(() => server.stop(true))
const lib = join(packages, 'network/lib')
const url = `http://localhost:${server.port}`

async function until<T>(find: () => T | undefined | false | Promise<T | undefined | false>, ms = 15_000): Promise<T> {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const found = await find()
    if (found) return found
    await Bun.sleep(20)
  }
  throw new Error('It never happened')
}

describe('the engine\'s own requests', () => {
  async function watch(run: () => Promise<unknown>): Promise<{ events: NetworkEvent[]; children: number[]; failures: unknown[] }> {
    const store = new Store()
    const [children, failures]: [number[], unknown[]] = [[], []]
    const stop = observe(store, () => ({ session: 's' }), (pid) => { children.push(pid) }, (error) => { failures.push(error) })
    try {
      await run()
      await Bun.sleep(50)
    } finally { stop() }
    return { events: store.all(), children, failures }
  }

  test('a request has its host, address, status and time, and nothing of what was sent', async () => {
    const { events, failures } = await watch(async () => {
      await (await fetch(`http://SECRET-USER:SECRET-PASSWORD@localhost:${server.port}/SECRET-PATH?key=SECRET-QUERY`, { method: 'POST', body: 'SECRET-BODY', headers: { authorization: 'SECRET-HEADER' } })).text()
    })
    expect(failures).toEqual([])
    expect(events).toEqual([{
      id: 1, at: expect.any(Number), session: 's', source: 'engine', protocol: 'http', host: 'localhost', port: server.port, state: 'done', status: 200, ms: expect.any(Number),
      address: expect.stringMatching(/^(?:::1|127\.0\.0\.1)$/u), addresses: [expect.any(String)],
    }])
    expect(JSON.stringify(events)).not.toContain('SECRET')
  })

  test('one that fails has a code, and one that someone stops reading did not fail', async () => {
    const { events } = await watch(async () => {
      await fetch('http://nobody.invalid/SECRET').catch(() => {})
      await fetch('http://127.0.0.1:1/').catch(() => {})
      const answer = await fetch(`${url}/endless`)
      await answer.body!.cancel()
    })
    expect(events[0]).toMatchObject({ host: 'nobody.invalid', port: 80, state: 'failed', error: expect.stringMatching(/^\w+$/u) })
    expect(events[0]!.address).toBeUndefined()
    // An address was not looked up.
    expect(events[1]).toMatchObject({ host: '127.0.0.1', port: 1, state: 'failed' })
    expect(events[1]!.addresses).toBeUndefined()
    expect(events[2]).toMatchObject({ state: 'done', status: 200 })
  })

  test('sockets are seen too, and their errors still reach whoever made them', async () => {
    const errors: unknown[] = []
    const { events } = await watch(async () => {
      await new Promise((resolve) => { http.get(`${url}/SECRET`, { agent: false }, (answer) => { answer.resume(); answer.on('close', resolve) }) })
      for (const [port, host] of [[1, 'localhost'], [80, 'nobody.invalid']] as const) {
        await new Promise<void>((resolve) => { net.connect(port, host).on('error', (error) => { errors.push(codeOf(error)); resolve() }) })
      }
      // Not on the network.
      await new Promise<void>((resolve) => { net.connect(join(temp(), 'no.sock')).on('error', () => { resolve() }) })
    })
    expect(errors).toHaveLength(2)
    expect(events).toHaveLength(3)
    expect(events[0]).toMatchObject({ protocol: 'tcp', host: 'localhost', port: server.port, state: 'done', addresses: expect.any(Array) })
    expect(events[1]).toMatchObject({ host: 'localhost', port: 1, state: 'failed', error: 'ECONNREFUSED' })
    expect(events[2]).toMatchObject({ host: 'nobody.invalid', state: 'failed', error: errors[1] })
  })

  test('an error in the watcher reaches nobody else', async () => {
    const failures: unknown[] = []
    const stop = observe(new Store(), () => { throw new Error('broken') }, () => {}, (error) => { failures.push(error) })
    expect(await (await fetch(url)).text()).toContain('hello')
    stop()
    expect(failures.length).toBeGreaterThan(0)
  })

  test('a code never holds a message', () => {
    expect([codeOf({ code: 'ENOTFOUND' }), codeOf({ code: 20, name: 'AbortError' }), codeOf(new Error('http://x/secret')), codeOf({ code: 'http://x/secret' }), codeOf(undefined)])
      .toEqual(['ENOTFOUND', 'AbortError', 'Error', 'unknown', 'unknown'])
    expect(programName('/usr/bin/cu\u001B[31mrl')).toBe('cu[31mrl')
  })
})

describe('programs', () => {
  const now = Date.now()
  const at = (parent: number, group: number, start = now, name = 'x'): Process => ({ parent, group, start, name })

  test('belong to the session that started the program above them', () => {
    const processes = new Processes(10)
    processes.started(20, { session: 'a' })
    processes.started(30, { session: 'b', parents: ['a'] })
    const owned = processes.owned(new Map([[1, at(0, 1)], [10, at(1, 10)], [20, at(10, 20)], [21, at(20, 20)], [22, at(21, 22)], [30, at(10, 30)], [40, at(10, 10)], [50, at(1, 50)]]))
    expect(Object.fromEntries(owned)).toEqual({ 10: {}, 20: { session: 'a' }, 21: { session: 'a' }, 22: { session: 'a' }, 30: { session: 'b', parents: ['a'] }, 40: {} })
  })

  test('stay known when the program above them ends, and a number that was given out again is not mixed up', () => {
    const processes = new Processes(10)
    processes.started(20, { session: 'a' })
    processes.started(60, { session: 'c' })
    processes.owned(new Map([[10, at(1, 10)], [20, at(10, 20)], [21, at(20, 21)]]))
    processes.ended(20)
    const later = now + 60_000
    const owned = processes.owned(new Map([[10, at(1, 10)], [21, at(1, 21)], [22, at(1, 20)], [60, at(1, 60, later)], [61, at(60, 60, later)]]))
    expect(Object.fromEntries(owned)).toEqual({ 10: {}, 21: { session: 'a' }, 22: { session: 'a' } })
  })

  test('processes that name each other as parents do not hang it', () => {
    expect(new Processes(10).owned(new Map([[2, at(3, 2)], [3, at(2, 3)]])).size).toBe(0)
  })

  test('are read from ps', () => {
    const table = parsePs('    1     0     1 Sat Dec 12 08:01:02 2026     launchd\n78587 78586 78586 Sun Dec 27 13:17:09 2026     Google Chrome He\nrubbish\n')
    expect(Object.fromEntries(table)).toEqual({
      1: { parent: 0, group: 1, start: Date.UTC(2026, 11, 12, 8, 1, 2), name: 'launchd' },
      78587: { parent: 78586, group: 78586, start: Date.UTC(2026, 11, 27, 13, 17, 9), name: 'Google Chrome He' },
    })
  })

  test('and lsof, without what others opened to them', () => {
    const text = [
      'p5', 'f3', 'PTCP', 'n[2001:db8::1]:50000->[2606:4700::1]:443', 'TST=ESTABLISHED', 'TQR=0',
      'f4', 'PUDP', 'n192.168.1.2:5000->1.1.1.1:53', 'f5', 'PUDP', 'n*:5353',
      'p6', 'f7', 'PTCP', 'n*:3000', 'TST=LISTEN', 'f8', 'PTCP', 'n127.0.0.1:3000->127.0.0.1:60000', 'TST=ESTABLISHED', 'f9', 'PTCP', 'n[::ffff:10.0.0.1]:51000->[::ffff:10.0.0.2]:80', 'TST=SYN_SENT', '',
    ].join('\n')
    expect(parseLsof(text)).toEqual([
      { pid: 5, protocol: 'tcp', address: '2606:4700::1', port: 443, localPort: 50_000 },
      { pid: 5, protocol: 'udp', address: '1.1.1.1', port: 53, localPort: 5_000 },
      { pid: 6, protocol: 'tcp', address: '10.0.0.2', port: 80, localPort: 51_000 },
    ])
    expect(parseLsof('')).toEqual([])
  })

  test('are read from /proc', () => {
    expect(parseStat('91 (a) b (c) S 90 90 33 0 -1 4194304 1 0 0 0 0 0 0 0 20 0 1 0 12345 1 1', 1_000_000)).toEqual({ parent: 90, group: 90, start: 1_123_450, name: 'a) b (c' })
    expect(parseStat('', 0)).toBeUndefined()
    const head = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n'
    expect([...parseNet(`${head}   0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 11 1 0 100 0 0 10 0\n   1: 0201A8C0:C350 08080808:01BB 01 00000000:00000000 00:00000000 00000000  1000        0 12 1 0 20 4 30 10 -1\n`, 'tcp')]).toEqual([
      ['11', { protocol: 'tcp', address: '0.0.0.0', port: 0, localPort: 8080, listens: true }],
      ['12', { protocol: 'tcp', address: '8.8.8.8', port: 443, localPort: 50_000, listens: false }],
    ])
    const six = (remote: string): string | undefined => parseNet(`${head}   0: 00000000000000000000000000000000:C350 ${remote}:01BB 01 0:0 0:0 0 1000 0 13 1`, 'tcp').get('13')?.address
    expect([six('B80D01200000000000000000 01000000'.replace(' ', '')), six('0000000000000000FFFF00000200000A'), six('00000000000000000000000001000000')]).toEqual(['2001:db8::1', '10.0.0.2', '::1'])
  })

  test('long lists take linear time', () => {
    const lines = Array.from({ length: 50_000 }, (_, index) => `f${index}\nPTCP\nn10.0.0.1:${index % 60_000 + 1}->10.0.0.2:443\nTST=ESTABLISHED`).join('\n')
    const started = performance.now()
    expect(parseLsof(`p1\n${lines}`)).toHaveLength(50_000)
    parsePs(`1 1 1 ${' '.repeat(200_000)}`)
    parsePs(`1 1 1 Sat Dec 12 08:01:02 2026 ${'x '.repeat(100_000)}`)
    const deep = new Map(Array.from({ length: 50_000 }, (_, index) => [index + 10, at(index + 9, 1)] as const))
    expect(new Processes(10).owned(deep).size).toBe(50_000)
    expect(performance.now() - started).toBeLessThan(2_000)
  })

  test('are looked at only while someone wants it', async () => {
    const store = new Store()
    let looks = 0
    let connections: Connection[] = [{ pid: 20, protocol: 'tcp', address: '10.0.0.2', port: 443, localPort: 5 }, { pid: 10, protocol: 'tcp', address: '10.0.0.3', port: 443, localPort: 6 }]
    const processes = new Processes(10)
    processes.started(20, { session: 'a' })
    // The engine reported this one itself.
    store.open({ source: 'engine', protocol: 'https', host: 'x', address: '10.0.0.3', port: 443 })
    const poll = new Poll({
      processes: async () => { looks++; return new Map([[10, at(1, 10)], [20, at(10, 20, now, 'curl')]]) },
      connections: async () => connections,
    }, processes, store, 10, () => {}, 10)
    await Bun.sleep(50)
    expect(looks).toBe(0)
    const stops = [poll.want(), poll.want()]
    await until(() => looks > 3)
    expect(store.all().slice(1)).toMatchObject([{ session: 'a', source: 'program', program: 'curl', address: '10.0.0.2', port: 443, state: 'open' }])
    connections = []
    await until(() => store.all()[1]!.state === 'done')
    stops[0]!()
    const before = looks
    await until(() => looks > before)
    stops[1]!()
    await Bun.sleep(30)
    const after = looks
    await Bun.sleep(60)
    expect(looks).toBe(after)
  })
})

describe('the memory', () => {
  test('keeps the latest, and tells the log about each one once', () => {
    const store = new Store(2)
    const settled: number[] = []
    store.onSettled(({ id }) => { settled.push(id) })
    const events = [1, 2, 3].map(port => store.open({ source: 'engine', protocol: 'tcp', port }))
    expect(store.all().map(({ id }) => id)).toEqual([2, 3])
    for (const event of events) store.update(event, { state: 'done' })
    store.update(events[1]!, { state: 'failed' })
    expect(settled).toEqual([1, 2, 3])
    expect(store.all()[0]!.state).toBe('done')
  })

  test('a session has what its subagents do', () => {
    expect([belongsTo({ session: 'a' }, 'a'), belongsTo({ session: 'c', parents: ['b', 'a'] }, 'a'), belongsTo({ session: 'b' }, 'a'), belongsTo({}, 'a')]).toEqual([true, true, false, false])
  })
})

describe('the log', () => {
  const event = (change: Partial<NetworkEvent> = {}): NetworkEvent => ({ id: 1, at: 5, source: 'engine', protocol: 'https', host: 'example.com', port: 443, state: 'done', ...change })

  test('is for the user alone, and can be searched and cleared', async () => {
    const directory = join(temp(), 'network/audit')
    const audit = new Audit(directory, () => {})
    expect(await audit.read()).toEqual([])
    audit.add(event({ session: 'a', at: 1 }))
    audit.add(event({ session: 'b', parents: ['a'], at: 2, host: 'other.net' }))
    audit.add(event({ session: 'c', at: 3, host: undefined, address: '10.0.0.1', program: 'curl' }))
    await audit.flush()
    const [name] = readdirSync(directory)
    if (process.platform !== 'win32') expect([statSync(directory).mode & 0o777, statSync(join(directory, name!)).mode & 0o777]).toEqual([0o700, 0o600])
    writeFileSync(join(directory, name!), '{"at":\nnull\n[]\n', { flag: 'a' })
    writeFileSync(join(directory, 'mine.txt'), 'x')
    const times = async (filter: Parameters<Audit['read']>[0]): Promise<number[]> => (await audit.read(filter)).map(({ at }) => at)
    expect([await times({}), await times({ session: 'a' }), await times({ text: 'OTHER' }), await times({ text: 'curl' }), await times({ limit: 1 })]).toEqual([[3, 2, 1], [2, 1], [2], [3], [3]])
    expect(await audit.read({ session: 'c' })).toEqual([{ at: 3, session: 'c', source: 'engine', protocol: 'https', address: '10.0.0.1', port: 443, state: 'done', program: 'curl' }])
    await audit.clear()
    expect(readdirSync(directory)).toEqual(['mine.txt'])
  })

  test('drops what is too old or too much', async () => {
    const directory = temp()
    for (const day of ['2020-01-01.001', '2020-01-01.002']) writeFileSync(join(directory, `${day}.jsonl`), '{"at":1,"state":"done"}\n')
    const audit = new Audit(directory, () => {}, { days: 14, bytes: 1_000, fileBytes: 300 })
    for (let index = 0; index < 40; index++) {
      audit.add(event({ at: index }))
      await audit.flush()
    }
    const files = readdirSync(directory).sort()
    expect(files.some(name => name.startsWith('2020'))).toBe(false)
    expect(files.length).toBeGreaterThan(1)
    expect(files.reduce((sum, name) => sum + statSync(join(directory, name)).size, 0)).toBeLessThan(1_300)
    expect((await audit.read())[0]!.at).toBe(39)
  })

  test('says when it cannot write, and tries again', async () => {
    const parent = temp()
    writeFileSync(join(parent, 'audit'), 'in the way')
    const errors: (string | undefined)[] = []
    const audit = new Audit(join(parent, 'audit'), (error) => { errors.push(error) })
    audit.add(event())
    await audit.flush()
    expect(errors).toEqual([expect.stringMatching(/^E[A-Z]+$/u)])
  })
})

describe('what the page shows', () => {
  const event = (change: Partial<NetworkEvent> = {}): NetworkEvent => ({ id: 1, at: 1, source: 'engine', protocol: 'https', host: 'a.example', port: 443, state: 'done', ...change })

  test('a message changes, adds or replaces events', () => {
    const status = { audit: false, programs: true }
    const first = receive(new Map(), { reset: true, events: [event(), event({ id: 2 })], status })
    const second = receive(first, { events: [event({ state: 'failed' }), event({ id: 3 })], status })
    expect([...second.values()].map(({ id, state }) => [id, state])).toEqual([[1, 'failed'], [2, 'done'], [3, 'done']])
    expect(first.get(1)?.state).toBe('done')
    // Only the status changed, so nothing is drawn again.
    expect(receive(second, { events: [], status })).toBe(second)
    expect([...receive(second, { reset: true, events: [event({ id: 9 })], status }).keys()]).toEqual([9])
    const many = receive(second, { events: Array.from({ length: 5_000 }, (_, index) => event({ id: index + 10 })), status })
    expect([many.size, many.has(3), many.has(5_009)]).toEqual([5_000, false, true])
  })

  test('the port is left out where the protocol says it', () => {
    expect(targetOf(event())).toBe('a.example')
    expect(targetOf(event({ port: 8443 }))).toBe('a.example:8443')
    expect(targetOf(event({ protocol: 'tcp', host: undefined, address: '2001:db8::1' }))).toBe('[2001:db8::1]:443')
  })

  test('a name that only pretends to be this computer is not hidden', () => {
    for (const local of [{ host: 'localhost' }, { address: '127.0.0.1' }, { address: '::1' }, { address: '::ffff:127.0.0.1' }, { host: 'x.localhost' }, { host: 'a.example', address: '127.0.0.1' }]) expect([local, isLocal(local)]).toEqual([local, true])
    for (const remote of [{ host: 'localhost', address: '203.0.113.1' }, { host: 'localhost.example' }, { host: '127.example' }, { address: '10.0.0.1' }, { address: '::12' }, {}]) expect([remote, isLocal(remote)]).toEqual([remote, false])
  })

  test('the filter looks at host, addresses and program', () => {
    const one = event({ program: 'Git', addresses: ['203.0.113.9'] })
    for (const text of ['', ' EXAMPLE ', 'git', '113.9']) expect(matches(one, { text, local: false })).toBe(true)
    expect(matches(one, { text: 'https', local: false })).toBe(false)
    expect(matches(event({ host: 'localhost' }), { text: '', local: false })).toBe(false)
    expect(matches(event({ host: 'localhost' }), { text: '', local: true })).toBe(true)
    const both = [event(), event({ host: 'localhost' }), event({ address: '127.0.0.1', program: 'git' })]
    expect([{ text: '', local: false }, { text: 'git', local: false }, { text: '', local: true }].map(filter => hiddenIn(both, filter))).toEqual([2, 1, 0])
  })

  test('lookups are counted by name, and only real ones', () => {
    expect(lookups([
      event({ at: 1, addresses: ['203.0.113.1'] }), event({ at: 2 }), event({ at: 3, addresses: ['203.0.113.2', '203.0.113.1'] }),
      event({ at: 4, host: 'gone.example', state: 'failed', error: 'ENOTFOUND' }), event({ at: 5, host: 'busy.example', state: 'failed', error: 'ECONNREFUSED' }),
      event({ at: 6, host: undefined, address: '203.0.113.7', source: 'program' }),
    ])).toEqual([
      { name: 'gone.example', addresses: [], count: 1, failed: 1, last: 4, error: 'ENOTFOUND' },
      { name: 'a.example', addresses: ['203.0.113.1', '203.0.113.2'], count: 2, failed: 0, last: 3 },
    ])
  })

  test('says how it went, how long it took and whose it is', () => {
    expect([event({ state: 'open' }), event({ state: 'open', status: 200 }), event({ status: 200 }), event({ status: 404 }), event({ state: 'failed', error: 'ECONNREFUSED' }), event({ source: 'program' })].map(outcomeOf)).toEqual([
      { text: 'open', tone: 'open' }, { text: '200, open', tone: 'open' }, { text: '200', tone: 'done' }, { text: '404', tone: 'failed' }, { text: 'ECONNREFUSED', tone: 'failed' }, { text: 'gone', tone: 'done' },
    ])
    expect([12, 1_500, 120_000, 3_720_000].map(duration)).toEqual(['12 ms', '1.5 s', '2 min', '1 h 2 min'])
    const title = (id: string): string | undefined => ({ boss: 'Fix the login' })[id]
    expect([event(), event({ session: 'boss' }), event({ session: 'x' }), event({ session: 'x', parents: ['y', 'boss'] })].map(one => ownerOf(one, title))).toEqual(['No session', 'Fix the login', 'x', 'Subagent of Fix the login'])
  })
})

describe('in the real engine', () => {
  interface Page { stream(session?: string): Promise<{ events: Map<number, NetworkEvent>; status(): StreamMessage['status']; close(): void }>; ask(path: string, init?: RequestInit): Promise<Response>; url: string; stderr(): string }

  async function start(env: Record<string, string | undefined>, scenarios: Record<string, Scenario>, use: (page: Page, finished: () => Promise<void>) => Promise<void>): Promise<void> {
    const { args } = scripted(env, scenarios)
    const app = launch({ env, args })
    try {
      await app.until('dsh web: http')
      const address = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(address, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const ask: Page['ask'] = (path, init = {}) => fetch(new URL(path, address), { ...init, headers: { cookie, ...init.headers as Record<string, string> } })
      const stream: Page['stream'] = async (session) => {
        const stop = new AbortController()
        const response = await ask(session ? `${STREAM_ROUTE}?session=${session}` : STREAM_ROUTE, { signal: stop.signal })
        expect(response.headers.get('content-type')).toBe('text/event-stream')
        const events = new Map<number, NetworkEvent>()
        let status: StreamMessage['status']
        void (async () => {
          let text = ''
          const decoder = new TextDecoder()
          for await (const chunk of response.body!) {
            text += decoder.decode(chunk, { stream: true })
            for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
              if (!text.startsWith('data: ')) continue
              const message = JSON.parse(text.slice(6, end)) as StreamMessage
              if (message.reset) events.clear()
              for (const event of message.events) events.set(event.id, event)
              status = message.status
            }
          }
        })().catch(() => {})
        await until(() => status !== undefined)
        return { events, status: () => status, close: () => { stop.abort() } }
      }
      await use({ stream, ask, url: address, stderr: app.stderr }, () => app.until('scripted agents finished'))
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
    expect(app.stderr()).not.toContain('network:')
  }

  const json = (body: unknown, type = 'application/json'): RequestInit => ({ method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
  const fetches = (path: string): Scenario => ({ cwd: temp(), approve: true, steps: [{ call: ['web_fetch', { url: `${url}${path}` }] }, { say: 'ok' }] })
  const list = (events: Map<number, NetworkEvent>): NetworkEvent[] => [...events.values()]

  test.concurrent('shows each session its own connections and those of its programs', async () => {
    const env = freshEnv()
    await start(env, {
      one: fetches('/SECRET?SECRET=1'),
      two: { cwd: temp(), steps: [{ call: ['bash', { command: `sh -c 'curl -s ${url}/slow; true'`, description: 'Wait' }] }, { say: 'ok' }] },
    }, async ({ stream }, finished) => {
      const [all, one, two] = await Promise.all([stream(), stream('scripted-one'), stream('scripted-two')])
      await finished()
      const curl = await until(() => list(two.events).find(({ program, state }) => program === 'curl' && state === 'done'))
      expect(curl).toMatchObject({ session: 'scripted-two', source: 'program', protocol: 'tcp', port: server.port, ms: expect.any(Number) })
      const request = await until(() => list(one.events).find(({ port }) => port === server.port))
      expect(request).toMatchObject({ session: 'scripted-one', source: 'engine', protocol: 'http', host: 'localhost', state: 'done', status: 200 })
      expect(new Set(list(one.events).map(({ session }) => session))).toEqual(new Set(['scripted-one']))
      expect(new Set(list(two.events).map(({ session }) => session))).toEqual(new Set(['scripted-two']))
      for (const { id } of [curl, request]) expect(all.events.has(id)).toBe(true)
      expect(JSON.stringify(list(all.events))).not.toContain('SECRET')
      expect(all.status()).toEqual({ audit: false, programs: process.platform !== 'win32' })
    })
    // Nothing is saved before the user asks for it.
    expect(existsSync(join(env.BUNDSH_HOME as string, 'network'))).toBe(false)
  }, 60_000)

  test.concurrent('a session has the connections of its subagents', async () => {
    await start(freshEnv(), {
      boss: { cwd: temp(), approve: true, steps: [{ call: ['subagent', { description: 'Look', prompt: 'Look' }] }, { say: 'ok' }], child: [{ call: ['web_fetch', { url: `${url}/child` }] }, { say: 'done' }] },
    }, async ({ stream }, finished) => {
      const boss = await stream('scripted-boss')
      await finished()
      const event = await until(() => list(boss.events).find(({ port }) => port === server.port))
      expect(event.parents).toEqual(['scripted-boss'])
      expect(event.session).not.toBe('scripted-boss')
    })
  }, 60_000)

  test.concurrent('keeps a log after the user turned it on, also over a restart, and only for the user', async () => {
    const env = freshEnv()
    const directory = join(env.BUNDSH_HOME as string, 'network/audit')
    mkdirSync(env.BUNDSH_HOME as string, { recursive: true })
    await start(env, {}, async ({ ask, url: address, stream }) => {
      for (const [path, init] of [[STREAM_ROUTE, {}], [AUDIT_ROUTE, {}], [SETTINGS_ROUTE, json({ audit: true })], [CLEAR_ROUTE, json({})]] as const) {
        expect([401, 403]).toContain((await fetch(new URL(path, address), init)).status)
      }
      expect((await ask(SETTINGS_ROUTE, json({ audit: true }, 'text/plain'))).status).toBe(415)
      for (const wrong of [{}, { audit: 1 }, null]) expect((await ask(SETTINGS_ROUTE, json(wrong))).status).toBe(400)
      const page = await stream()
      expect(await (await ask(SETTINGS_ROUTE, json({ audit: true }))).json()).toMatchObject({ audit: true })
      await until(() => page.status().audit)
    })
    await start(env, { one: fetches('/SECRET?SECRET=1') }, async ({ ask }, finished) => {
      await finished()
      const entry = await until(async () => (await (await ask(`${AUDIT_ROUTE}?session=scripted-one`)).json() as { entries: AuditEntry[] }).entries.find(({ port }) => port === server.port))
      expect(entry).toMatchObject({ session: 'scripted-one', host: 'localhost', state: 'done', status: 200 })
      const exported = await ask(`${AUDIT_ROUTE}?export=1&text=localhost`)
      expect(exported.headers.get('content-disposition')).toContain('attachment')
      expect((await exported.text()).trim().split('\n').map(line => JSON.parse(line) as AuditEntry)).toContainEqual(entry)
      expect(readdirSync(directory).map(name => readFileSync(join(directory, name), 'utf8')).join('')).not.toContain('SECRET')
      expect((await ask(CLEAR_ROUTE, json({}))).status).toBe(200)
      expect(readdirSync(directory)).toEqual([])
    })
  }, 90_000)

  test.concurrent('contacts nobody by itself', async () => {
    const env = freshEnv()
    for (const other of ['browser', 'pet']) await bundsh(env, 'plugin', 'disable', other)
    await start(env, {}, async ({ stream }) => {
      const page = await stream()
      await Bun.sleep(2_500)
      const local = (event: NetworkEvent): boolean => event.host === 'localhost' || /^(?:127\.|::1$)/u.test(event.address ?? event.host ?? '')
      expect(list(page.events).filter(event => !local(event))).toEqual([])
    })
  }, 60_000)

  test.concurrent('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const address = /"id":"@bundsh\/network","url":"([^"]+)"/u.exec(page)?.[1]
      expect(address).toBeDefined()
      const served = await (await get(`/${address}`)).text()
      expect(served.startsWith(readFileSync(join(lib, 'client.js'), 'utf8').trimEnd().slice(0, 1_000))).toBe(true)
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
