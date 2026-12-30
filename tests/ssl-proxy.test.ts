import { afterAll, describe, expect, test } from 'bun:test'
import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net, { type AddressInfo } from 'node:net'
import { join } from 'node:path'
import tls from 'node:tls'
import { CertificateAuthority } from '../packages/ssl-proxy/src/ca.ts'
import { Captures } from '../packages/ssl-proxy/src/capture.ts'
import { Held, matchesHost, type Decision, type Waiting } from '../packages/ssl-proxy/src/held.ts'
import { InspectionProxy, USER, type Limits } from '../packages/ssl-proxy/src/proxy.ts'
import { hostPattern, isPort, Settings } from '../packages/ssl-proxy/src/settings.ts'
import {
  CERT_ROUTE, CHANGE_ROUTE, DECIDE_ROUTE, DETAIL_ROUTE, HELD_ROUTE, STREAM_ROUTE,
  type Detail, type HeldRequest, type ProxyEvent, type State, type StreamMessage,
} from '../packages/ssl-proxy/src/shared.ts'
import { Store } from '../packages/ssl-proxy/src/store.ts'
import { chromiumFlags, curlOf, envFor, outcomeOf, splitHosts, targetOf, testCommand, trustCommands, untrustCommands } from '../packages/ssl-proxy/src/view.ts'
import { buildClient } from '../scripts/build-ssl-proxy.ts'
import { bundsh, freshEnv, launch, open, packages, temp } from './helpers.ts'

const lib = join(packages, 'ssl-proxy/lib')
const posix = process.platform !== 'win32'
const DAY_MS = 86_400_000

async function until<T>(find: () => T | undefined | false | Promise<T | undefined | false>, ms = 10_000): Promise<T> {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const found = await find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error('It never happened')
}

interface Got { method: string; url: string; headers: http.IncomingHttpHeaders; raw: string[]; body: string }
const got: Got[] = []
/** A server that nobody trusts by default. */
const serverCa = new CertificateAuthority(join(temp(), 'server'))
serverCa.ensure(false)
const leaf = serverCa.issue('localhost')
const answerAll: http.RequestListener = (request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => { chunks.push(chunk) })
  request.on('end', () => {
    got.push({ method: request.method!, url: request.url!, headers: request.headers, raw: request.rawHeaders, body: Buffer.concat(chunks).toString() })
    response.writeHead(200, { 'content-type': 'application/json', 'set-cookie': ['a=SECRET-ONE-1', 'b=SECRET-TWO-2'] })
    response.end(JSON.stringify({ path: request.url!.split('?')[0], access_token: 'SECRET-ANSWER' }))
  })
}
const secure = https.createServer({ key: leaf.key, cert: leaf.cert }, answerAll)
const plain = http.createServer(answerAll)
await Promise.all([secure, plain].map(server => new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })))
const [securePort, plainPort] = [secure, plain].map(server => (server.address() as AddressInfo).port) as [number, number]
afterAll(() => {
  for (const server of [secure, plain]) {
    server.close()
    server.closeAllConnections()
  }
  serverCa.dispose()
})
/** What reached the server with this in its address. */
const reached = (mark: string): Got[] => got.filter(({ url }) => url.includes(mark))

interface Setup { proxy: InspectionProxy; ca: CertificateAuthority; store: Store; captures: Captures; held: Held; port: number }
async function withProxy(use: (setup: Setup) => Promise<void>, { trust = true, untouched = [] as string[], limits = {} as Partial<Limits> } = {}): Promise<void> {
  const ca = new CertificateAuthority(temp())
  const [store, captures, held] = [new Store(), new Captures(), new Held()]
  ca.ensure(false)
  const proxy = new InspectionProxy({ ca, store, captures, held, password: () => 'right', untouched: () => untouched, limits, ...trust && { upstreamCa: serverCa.certPem()! } })
  await proxy.start()
  try {
    await use({ proxy, ca, store, captures, held, port: proxy.port! })
  } finally {
    await proxy.stop()
    ca.dispose()
  }
}

const credential = (password: string): string => `Basic ${Buffer.from(`${USER}:${password}`).toString('base64')}`

/** Resolves with the first line of the answer. */
async function connect(port: number, target: string, password = 'right'): Promise<{ line: string; socket: net.Socket }> {
  const socket = net.connect(port, '127.0.0.1')
  socket.on('error', () => {})
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: ${credential(password)}\r\n\r\n`)
  const line = await new Promise<string>((resolve) => {
    socket.once('data', (data: Buffer) => { resolve(data.toString().split('\r\n')[0]!) })
    socket.once('close', () => { resolve('closed') })
  })
  return { line, socket }
}

interface Answer { status: number; body: string; headers: http.IncomingHttpHeaders }
interface Send { method?: string; path?: string; headers?: http.OutgoingHttpHeaders; body?: string | Buffer; ca?: string; servername?: string; host?: string }

const finish = (request: http.ClientRequest, body?: string | Buffer): Promise<Answer> => new Promise((resolve, reject) => {
  request.once('error', reject)
  request.once('response', (response) => {
    const chunks: Buffer[] = []
    response.on('data', (chunk: Buffer) => { chunks.push(chunk) })
    response.once('error', reject)
    response.once('end', () => { resolve({ status: response.statusCode!, body: Buffer.concat(chunks).toString(), headers: response.headers }) })
  })
  request.end(body)
})

async function get({ port, ca }: Setup, { method = 'GET', path = '/', headers = {}, body, servername = 'localhost', host = 'localhost', ...more }: Send = {}): Promise<Answer> {
  const { line, socket } = await connect(port, `${host}:${securePort}`)
  expect(line).toContain('200')
  const inside = tls.connect({ socket, servername, ca: more.ca ?? ca.certPem()!, ALPNProtocols: ['http/1.1'] })
  await new Promise<void>((resolve, reject) => {
    inside.once('secureConnect', resolve)
    inside.once('error', reject)
  })
  inside.on('error', () => {})
  try {
    return await finish(http.request({ method, path, headers: { host: `localhost:${securePort}`, ...headers }, createConnection: () => inside }), body)
  } finally { inside.destroy() }
}

const getPlain = ({ port }: Setup, path: string, headers: http.OutgoingHttpHeaders = {}): Promise<Answer> =>
  finish(http.request({ host: '127.0.0.1', port, path, agent: false, headers: { 'proxy-authorization': credential('right'), ...headers } }))

describe('the certificate', () => {
  test('of a run has its key only in memory, and leaves nothing behind', () => {
    const directory = temp()
    const ca = new CertificateAuthority(directory)
    const info = ca.ensure(false)
    const files = readdirSync(join(directory, 'run'), { recursive: true, withFileTypes: true }).filter(file => file.isFile())
    expect(files.map(({ name }) => name).sort()).toEqual(['ca-bundle.pem', 'ca-cert.pem'])
    for (const { name, parentPath } of files) {
      expect(readFileSync(join(parentPath, name), 'utf8')).not.toContain('PRIVATE KEY')
      if (posix) expect([statSync(parentPath).mode & 0o777, statSync(join(parentPath, name)).mode & 0o777]).toEqual([0o700, 0o600])
    }
    const bundle = readFileSync(info.bundlePath, 'utf8')
    expect(bundle).toContain(ca.certPem()!.trim())
    // What is not decrypted must work with this file too.
    expect(bundle.split('BEGIN CERTIFICATE').length).toBeGreaterThan(tls.rootCertificates.length)
    ca.dispose()
    expect([readdirSync(join(directory, 'run')), ca.info()]).toEqual([[], undefined])
  })

  test('of one run does not touch those of another, but clears away what a crash left', () => {
    const directory = temp()
    const [one, two] = [new CertificateAuthority(directory), new CertificateAuthority(directory)]
    const [first, second] = [one.ensure(false), two.ensure(false)]
    expect(first.certPath).not.toBe(second.certPath)
    two.dispose()
    expect(readFileSync(first.certPath, 'utf8')).toBe(one.certPem()!)
    const [name] = readdirSync(join(directory, 'run'))
    const ended = Bun.spawnSync([process.execPath, '-e', '']).pid
    const dead = name!.replace(`.${process.pid}.`, `.${ended}.`)
    const elsewhere = `other-host.${ended}.00000000`
    for (const left of [dead, elsewhere]) mkdirSync(join(directory, 'run', left))
    two.ensure(false)
    expect(existsSync(join(directory, 'run', dead))).toBe(false)
    // Another container can share the folder, and its processes cannot be seen from here.
    expect(existsSync(join(directory, 'run', elsewhere))).toBe(true)
    one.dispose()
    two.dispose()
  })

  test('that is saved comes back, is the same for two at once, and follows a new one', async () => {
    const directory = temp()
    const retired: string[] = []
    const make = (): CertificateAuthority => new CertificateAuthority(directory, (name) => { retired.push(name) })
    const [one, two] = [make(), make()]
    const info = one.ensure(true)
    expect(two.ensure(true).fingerprint256).toBe(info.fingerprint256)
    const key = join(directory, 'ca/ca-key.pem')
    if (posix) expect(statSync(key).mode & 0o777).toBe(0o600)
    one.dispose()
    expect(existsSync(key)).toBe(true)
    const three = make()
    expect(three.load()).toBe(true)
    expect(three.info()).toEqual(info)
    const renewed = three.renew(true)
    expect([renewed.fingerprint256 === info.fingerprint256, retired]).toEqual([false, [info.name]])
    // The other bundsh signs with the new one from its next certificate on, because clients read that file.
    expect(new X509Certificate(two.issue('a.example').cert).checkIssued(new X509Certificate(three.certPem()!))).toBe(true)
    three.remove()
    expect([readdirSync(join(directory, 'ca')), retired]).toEqual([[], [info.name, renewed.name]])
  })

  test.skipIf(!posix)('never writes through a link, and takes back rights that others got', () => {
    const [directory, outside] = [temp(), temp()]
    const victim = join(outside, 'victim')
    writeFileSync(victim, 'mine')
    mkdirSync(join(directory, 'ca'), { mode: 0o755 })
    for (const name of ['ca-key.pem', 'ca-cert.pem', 'ca-bundle.pem']) symlinkSync(victim, join(directory, 'ca', name))
    const ca = new CertificateAuthority(directory)
    expect(() => ca.ensure(true)).not.toThrow()
    expect(readFileSync(victim, 'utf8')).toBe('mine')
    expect([statSync(join(directory, 'ca')).mode & 0o777, statSync(join(directory, 'ca/ca-key.pem')).mode & 0o777]).toEqual([0o700, 0o600])

    const other = temp()
    symlinkSync(outside, join(other, 'ca'))
    expect(() => new CertificateAuthority(other).ensure(true)).toThrow('is a link or a file')
    expect(readdirSync(outside)).toEqual(['victim'])
  })

  test('for a host is right for names and addresses, and is renewed in time', () => {
    let now = Date.now()
    const ca = new CertificateAuthority(temp(), () => {}, () => now)
    ca.ensure(false)
    const root = new X509Certificate(ca.certPem()!)
    for (const [host, check] of [['api.example.com', 'checkHost'], ['127.0.0.1', 'checkIP'], ['::1', 'checkIP']] as const) {
      const cert = new X509Certificate(ca.issue(host).cert)
      expect([host, cert[check](host) !== undefined, cert.verify(root.publicKey), cert.ca]).toEqual([host, true, true, false])
    }
    const first = ca.issue('a.example')
    now += 5 * DAY_MS
    expect(ca.issue('a.example')).toBe(first)
    now += 1.5 * DAY_MS
    const next = ca.issue('a.example')
    expect(Date.parse(new X509Certificate(next.cert).validTo) - now).toBeGreaterThan(6 * DAY_MS)
    // Not longer than the authority itself.
    now += 357 * DAY_MS
    expect(Date.parse(new X509Certificate(ca.issue('b.example').cert).validTo)).toBeLessThanOrEqual(Date.parse(root.validTo))
    expect(() => ca.issue('a b\n')).toThrow()
    ca.dispose()
  })
})

describe('a request that waits', () => {
  const waiting = (change: Partial<Waiting> = {}): Waiting => ({
    id: 1, at: 1, protocol: 'https', host: 'a.example', port: 443, method: 'POST', origin: 'https://a.example', path: '/v1?api_key=SECRET-QUERY&page=2',
    headers: [['Authorization', 'Bearer SECRET-HEADER'], ['Cookie', 'one=SECRET-COOKIE'], ['Cookie', 'two=SECRET-OTHER'], ['X-Plain', 'yes']],
    body: Buffer.from('{"token":"SECRET-BODY","again":"SECRET-HEADER","text":"hello"}'), ...change,
  })
  const hold = (input = waiting()): { held: Held; page: HeldRequest; decided: Promise<Decision> } => {
    const held = new Held()
    const decided = held.hold(input, input.body?.length)
    return { held, page: held.get(input.id)!, decided }
  }

  test('shows no key, and goes on exactly as it came', async () => {
    const input = waiting()
    const { held, page, decided } = hold(input)
    expect(JSON.stringify([page, held.list()])).not.toContain('SECRET')
    expect(page.path).toMatch(/^\/v1\?api_key=\[masked-\d+\]&page=2$/u)
    expect(held.forward(1)).toBeUndefined()
    expect(await decided).toEqual({ action: 'forward', method: 'POST', path: input.path, headers: input.headers, edited: false })
  })

  test('gets its keys back when it is changed, each where its mark is', async () => {
    const { held, page, decided } = hold()
    const headers = page.headers.map(([name, value]) => [name, name === 'X-Plain' ? 'no' : value] as [string, string]).reverse()
    expect(held.forward(1, { path: page.path.replace('page=2', 'page=3'), headers, body: page.body!.replace('hello', 'bye') })).toBeUndefined()
    const { path, headers: sent, body, edited } = await decided as Extract<Decision, { action: 'forward' }>
    expect(path).toBe('/v1?api_key=SECRET-QUERY&page=3')
    expect(sent).toEqual([['X-Plain', 'no'], ['Cookie', 'two=SECRET-OTHER'], ['Cookie', 'one=SECRET-COOKIE'], ['Authorization', 'Bearer SECRET-HEADER']])
    expect([body!.toString(), edited]).toEqual(['{"token":"SECRET-BODY","again":"SECRET-HEADER","text":"bye"}', true])
  })

  test('is not confused by a request that holds such marks itself', async () => {
    for (const secret of ['[masked-1]', 'masked-1', '[masked-2]x[masked-1]', '$&$1abcdefgh']) {
      const text = `{"token":"${secret}","x":"[masked-1] masked-1"}`
      const { held, page, decided } = hold(waiting({ headers: [['X-Token', secret], ['X-Key', 'SECRET-LAST']], path: '/?key=%6Dasked-1', body: Buffer.from(text) }))
      expect(held.forward(1, { headers: page.headers, body: `${page.body!} ` })).toBeUndefined()
      const { headers, body } = await decided as Extract<Decision, { action: 'forward' }>
      expect([headers, body!.toString()]).toEqual([[['X-Token', secret], ['X-Key', 'SECRET-LAST']], `${text} `])
    }
  })

  test('keeps waiting when a change cannot be sent', async () => {
    const { held, page, decided } = hold()
    for (const edit of [
      { method: 'GET /' }, { method: '' }, { method: 'CONNECT' }, { path: 'v1' }, { path: '/a b' }, { path: '/a\r\nX: y' }, { path: '/\u00e9' }, { path: '/[masked-99]' }, { path: '/[masked-0]' },
      { headers: [['X Y', 'z']] }, { headers: [['', 'z']] }, { headers: [['X', 'a\r\nY: b']] }, { headers: [['X', '\u4f60']] }, { headers: [['X', '[masked-99]']] }, { body: '[masked-99]' },
    ] as { headers?: [string, string][] }[]) expect([edit, typeof held.forward(1, edit)]).toEqual([edit, 'string'])
    expect(held.size).toBe(1)
    expect(held.forward(1, { method: 'put', path: page.path })).toBeUndefined()
    expect(await decided).toMatchObject({ method: 'PUT', path: waiting().path, edited: true })
    expect(held.forward(1)).toContain('does not wait')
  })

  test('that is no text or too long can go on, but its content cannot be changed', async () => {
    for (const body of [Buffer.from([1, 0, 2]), Buffer.from([0xff, 0xfe]), undefined]) {
      const { held, page, decided } = hold(waiting({ body }))
      expect([page.body, page.long]).toEqual([undefined, body === undefined ? true : undefined])
      expect(held.forward(1, { body: 'x' })).toContain('cannot be changed')
      held.forward(1)
      expect(await decided).toMatchObject({ action: 'forward', edited: false })
    }
  })

  test('is refused after 100 others, and goes when the client does', async () => {
    const held = new Held()
    const stop = new AbortController()
    const first = held.hold(waiting({ id: 0 }), 0, stop.signal)
    const others = Array.from({ length: 99 }, (_, index) => held.hold(waiting({ id: index + 1 }), 0))
    expect(await held.hold(waiting({ id: 500 }), 0)).toEqual({ action: 'drop', reason: 'full' })
    stop.abort()
    expect(await first).toEqual({ action: 'drop', reason: 'gone' })
    held.forwardAll()
    expect((await Promise.all(others)).every(({ action }) => action === 'forward')).toBe(true)
    expect(held.size).toBe(0)
  })

  test('is chosen by its host', () => {
    const held = new Held()
    expect(held.wants('a.example')).toBe(false)
    held.enabled = true
    expect(held.wants('a.example')).toBe(true)
    held.hosts = ['*.b.example', '::1']
    expect(['a.example', 'b.example', 'x.b.example', 'xb.example', '[::1]'].map(host => held.wants(host))).toEqual([false, true, true, false, true])
    expect(matchesHost('A.Example', ['a.example'])).toBe(true)
  })
})

describe('the proxy', () => {
  test('shows what is inside HTTPS, without keys, and passes it on unchanged', () => withProxy(async (setup) => {
    const { status, headers, body } = await get(setup, { method: 'POST', path: '/one?api_key=SECRET-QUERY', headers: { authorization: 'Bearer SECRET-HEADER' }, body: '{"password":"SECRET-BODY"}' })
    expect([status, headers['set-cookie'], JSON.parse(body)]).toEqual([200, ['a=SECRET-ONE-1', 'b=SECRET-TWO-2'], { path: '/one', access_token: 'SECRET-ANSWER' }])
    const [request] = reached('/one')
    expect(request).toMatchObject({ method: 'POST', url: '/one?api_key=SECRET-QUERY', body: '{"password":"SECRET-BODY"}' })
    expect([request!.headers.authorization, request!.headers['proxy-authorization']]).toEqual(['Bearer SECRET-HEADER', undefined])
    const event = await until(() => setup.store.all().find(({ state }) => state === 'done'))
    expect(event).toMatchObject({ protocol: 'https', method: 'POST', host: 'localhost', port: securePort, status: 200, sent: 26, tls: { sni: 'localhost', version: expect.stringMatching(/^TLSv1/u) } })
    expect(event.names).toBeUndefined()
    const detail = setup.captures.detail(event.id, event.at)!
    expect(JSON.stringify([event, detail])).not.toContain('SECRET')
    expect(detail.received!.text).toContain('"path":"/one"')
  }))

  test('passes on plain HTTP with the host of the address, and never its own password', () => withProxy(async (setup) => {
    const { status } = await getPlain(setup, `http://127.0.0.1:${plainPort}/two`, { host: 'other.example', 'x-one': '1', connection: 'x-drop', 'x-drop': 'SECRET' })
    expect(status).toBe(200)
    const [request] = reached('/two')
    expect(request!.headers).toMatchObject({ host: `127.0.0.1:${plainPort}`, 'x-one': '1' })
    expect(Object.keys(request!.headers)).not.toContain('proxy-authorization')
    expect(Object.keys(request!.headers)).not.toContain('x-drop')
    expect(JSON.stringify([setup.store.all(), setup.captures.detail(1, setup.store.all()[0]!.at)])).not.toContain(credential('right').slice(6))
  }))

  test('looks inside a tunnel that holds plain HTTP, as Node sends it', () => withProxy(async (setup) => {
    const { line, socket } = await connect(setup.port, `127.0.0.1:${plainPort}`)
    expect(line).toContain('200')
    const { status } = await finish(http.request({ path: '/tunnel?token=SECRET-QUERY', headers: { host: `127.0.0.1:${plainPort}` }, createConnection: () => socket }))
    expect([status, reached('/tunnel')]).toMatchObject([200, [{ url: '/tunnel?token=SECRET-QUERY' }]])
    const [event] = setup.store.all()
    expect(event).toMatchObject({ protocol: 'http', port: plainPort, status: 200 })
    expect(setup.captures.detail(event!.id, event!.at)!.url).toBe(`http://127.0.0.1:${plainPort}/tunnel?token=[masked]`)
    socket.destroy()
  }))

  test('lets nobody in without its password', () => withProxy(async (setup) => {
    const { port, store } = setup
    for (const password of ['wrong', '', 'right2']) expect((await connect(port, `localhost:${securePort}`, password)).line).toContain('407')
    const socket = net.connect(port, '127.0.0.1')
    socket.write('CONNECT localhost:1 HTTP/1.1\r\nHost: localhost:1\r\n\r\n')
    const text = await new Promise<string>((resolve) => { socket.once('data', (data: Buffer) => { resolve(data.toString()) }) })
    expect(text).toMatch(/^HTTP\/1\.1 407[\s\S]*Proxy-Authenticate: Basic/u)
    const denied = await getPlain(setup, `http://127.0.0.1:${plainPort}/denied`, { 'proxy-authorization': credential('wrong') })
    expect([denied.status, denied.headers['proxy-authenticate']]).toEqual([407, 'Basic realm="bundsh"'])
    // What a page in a browser can send.
    expect((await fetch(`http://127.0.0.1:${port}/`, { headers: { 'proxy-authorization': credential('right') } })).status).toBe(400)
    expect(reached('/denied')).toEqual([])
    expect(store.all()).toEqual([])
  }))

  test('refuses what is no host and port', () => withProxy(async ({ port }) => {
    for (const target of ['localhost', 'localhost:0', 'localhost:99999', 'user@localhost:443', 'a/b:443']) expect([target, (await connect(port, target)).line]).toEqual([target, expect.stringContaining('400')])
  }))

  test('never accepts a server that nobody trusts', () => withProxy(async (setup) => {
    const { status } = await get(setup, { path: '/three' })
    expect([status, reached('/three')]).toEqual([502, []])
    const [event] = setup.store.all()
    expect([event!.state, typeof event!.error]).toEqual(['failed', 'string'])
  }, { trust: false }))

  test('says when a client refuses the certificate, and then can leave the host alone', async () => {
    await withProxy(async (setup) => {
      await expect(get(setup, { ca: serverCa.certPem()! })).rejects.toThrow()
      expect(await until(() => setup.store.all().find(({ state }) => state === 'failed'))).toMatchObject({ host: 'localhost', refused: true })
    })
    await withProxy(async (setup) => {
      // The client sees the server's own certificate.
      expect((await get(setup, { path: '/four', ca: serverCa.certPem()! })).status).toBe(200)
      const event = await until(() => setup.store.all().find(({ state }) => state === 'done'))
      expect(event).toMatchObject({ host: 'localhost', untouched: true })
      expect([event.method, event.sent > 0, event.received > 0]).toEqual([undefined, true, true])
      // By its address, the name shows only in the handshake.
      await expect(get(setup, { host: '127.0.0.1', path: '/five' })).rejects.toThrow()
      expect(reached('/five')).toEqual([])
      expect((await until(() => setup.store.all().find(({ state }) => state === 'failed'))).error).toBe('ONLY_PASS_THROUGH')
    }, { untouched: ['localhost'] })
  })

  test('shows when a request names another site than it goes to', () => withProxy(async (setup) => {
    await get(setup, { path: '/six', headers: { host: 'other.example' } })
    expect(setup.store.all()[0]).toMatchObject({ host: 'localhost', names: 'other.example' })
    expect(reached('/six')[0]!.headers.host).toBe('other.example')
  }))

  test('answers a WebSocket clearly, and survives a server that is not there', () => withProxy(async (setup) => {
    const { line, socket } = await connect(setup.port, `localhost:${securePort}`)
    expect(line).toContain('200')
    const inside = tls.connect({ socket, servername: 'localhost', ca: setup.ca.certPem()! })
    inside.write('GET /socket HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n')
    const text = await new Promise<string>((resolve) => { inside.once('data', (data: Buffer) => { resolve(data.toString()) }) })
    expect(text).toStartWith('HTTP/1.1 501')
    expect(setup.store.all()[0]).toMatchObject({ host: 'localhost', error: 'WEBSOCKET_NOT_SUPPORTED' })
    expect((await getPlain(setup, 'http://127.0.0.1:1/')).status).toBe(502)
    expect((await get(setup, { path: '/seven' })).status).toBe(200)
  }))

  test('ends a request when the server switches protocols or cuts its answer', async () => {
    for (const [reply, error] of [['HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n', 'UNEXPECTED_UPGRADE'], ['HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nabc', 'ECONNRESET']] as const) {
      const odd = net.createServer((socket) => {
        socket.on('error', () => {})
        socket.once('data', () => {
          socket.write(reply)
          if (error === 'ECONNRESET') setTimeout(() => { socket.destroy() }, 50)
        })
      })
      await new Promise<void>((resolve) => { odd.listen(0, '127.0.0.1', resolve) })
      await withProxy(async (setup) => {
        const answer = getPlain(setup, `http://127.0.0.1:${(odd.address() as AddressInfo).port}/`).then(({ status }) => status, () => 'broken')
        expect(await answer).toBe(error === 'ECONNRESET' ? 'broken' : 502)
        expect(await until(() => setup.store.all().find(({ state }) => state === 'failed'))).toMatchObject({ error })
      })
      odd.close()
    }
  })

  test('has limits for clients that do nothing', () => withProxy(async ({ port }) => {
    const idle = net.connect(port, '127.0.0.1')
    const closed = new Promise<void>((resolve) => { idle.once('close', () => { resolve() }) })
    const half = await connect(port, `localhost:${securePort}`)
    const second = new Promise<void>((resolve) => { half.socket.once('close', () => { resolve() }) })
    // There is room for two.
    const third = net.connect(port, '127.0.0.1')
    third.on('error', () => {})
    await new Promise<void>((resolve) => { third.once('close', () => { resolve() }) })
    await Promise.all([closed, second])
  }, { limits: { clients: 2, startMs: 300 } }))

  test('ends a connection on which nothing happens', () => withProxy(async ({ port }) => {
    const silent = net.createServer(() => {})
    await new Promise<void>((resolve) => { silent.listen(0, '127.0.0.1', resolve) })
    const { line, socket } = await connect(port, `127.0.0.1:${(silent.address() as AddressInfo).port}`)
    expect(line).toContain('200')
    await new Promise<void>((resolve) => { socket.once('close', () => { resolve() }) })
    silent.close()
  }, { untouched: ['127.0.0.1'], limits: { idleMs: 200 } }))

  test('starts and stops in the order that it was told', () => withProxy(async ({ proxy }) => {
    const first = proxy.port!
    await Promise.all([proxy.start(), proxy.stop(), proxy.start(), proxy.start()])
    expect(proxy.port).toBeDefined()
    await proxy.stop()
    expect(proxy.port).toBeUndefined()
    await expect(new Promise((resolve, reject) => { net.connect(first, '127.0.0.1').once('connect', resolve).once('error', reject) })).rejects.toThrow()
    const taken = net.createServer()
    await new Promise<void>((resolve) => { taken.listen(0, '127.0.0.1', resolve) })
    await expect(proxy.start((taken.address() as AddressInfo).port)).rejects.toThrow()
    taken.close()
    await proxy.start()
    expect(proxy.port).toBeDefined()
  }))

  test('sends a held request only when the user says so, with the keys and the changes', () => withProxy(async (setup) => {
    const { held, store } = setup
    held.enabled = true
    const answer = get(setup, { method: 'POST', path: '/eight?api_key=SECRET-QUERY', headers: { authorization: 'Bearer SECRET-HEADER' }, body: '{"token":"SECRET-BODY","a":1}' })
    const { id } = await until(() => held.list()[0])
    expect(reached('/eight')).toEqual([])
    expect(store.all()[0]!.held).toBe('waiting')
    expect(held.forward(id, { path: '/a b' })).toBeString()
    const page = held.get(id)!
    expect(held.forward(id, { path: `${page.path}&more=1`, body: page.body!.replace('"a":1', '"a":12345') })).toBeUndefined()
    expect((await answer).status).toBe(200)
    expect(reached('/eight')[0]).toMatchObject({ url: '/eight?api_key=SECRET-QUERY&more=1', body: '{"token":"SECRET-BODY","a":12345}', headers: { authorization: 'Bearer SECRET-HEADER', 'content-length': '33' } })
    expect(store.all()[0]!.held).toBe('edited')

    const dropped = get(setup, { path: '/nine' })
    held.drop((await until(() => held.list()[0])).id)
    expect([(await dropped).status, reached('/nine'), store.all()[1]!.held]).toEqual([403, [], 'dropped'])

    // Turning the proxy off must not send them.
    const last = get(setup, { path: '/ten' }).catch(() => 'closed')
    await until(() => held.size === 1)
    await setup.proxy.stop()
    expect([await last, reached('/ten')]).toEqual(['closed', []])
  }))

  test('holds a long request too, and then sends all of it', () => withProxy(async (setup) => {
    setup.held.enabled = true
    const body = Buffer.alloc(9 * 1024 * 1024, 'abcdefg')
    const answer = get(setup, { method: 'POST', path: '/eleven', body })
    const { id } = await until(() => setup.held.list()[0])
    expect(setup.held.get(id)).toMatchObject({ long: true, bytes: body.length })
    setup.held.forward(id)
    expect((await answer).status).toBe(200)
    expect(reached('/eleven')[0]!.body === body.toString()).toBe(true)
    expect((await until(() => setup.store.all().find(({ state }) => state === 'done'))).sent).toBe(body.length)
  }))
})

describe('what is saved', () => {
  test('has no password unless the key is saved too, and nothing before a change', () => {
    const directory = join(temp(), 'ssl-proxy')
    const one = new Settings(directory)
    expect(existsSync(directory)).toBe(false)
    one.set({ untouched: ['Api.Example.', '*.b.example', 'not a host', 'api.example'], port: 8899 })
    const file = join(directory, 'state.json')
    expect(readFileSync(file, 'utf8')).not.toContain('password')
    if (posix) expect([statSync(directory).mode & 0o777, statSync(file).mode & 0o777]).toEqual([0o700, 0o600])
    const two = new Settings(directory)
    expect(two.now).toMatchObject({ saved: false, autoStart: false, port: 8899, untouched: ['api.example', '*.b.example'] })
    expect(two.password()).not.toBe(one.password())
    two.set({ saved: true })
    const password = two.password()
    expect(new Settings(directory).password()).toBe(password)
    two.renewPassword()
    expect(two.password()).not.toBe(password)
    expect(new Settings(directory).password()).toBe(two.password())
    two.set({ saved: false })
    expect(readFileSync(file, 'utf8')).not.toContain('password')
    writeFileSync(file, '{"saved":')
    expect(new Settings(directory).now.saved).toBe(false)
  })

  test('checks ports and hosts', () => {
    expect([0, 1024, 65_535, 80, 65_536, 1.5, '8080'].map(isPort)).toEqual([true, true, true, false, false, false, false])
    expect(['a', '[::1]', '*.a.example', '*', 'a/b', 'a:1', '.a', ''].map(hostPattern)).toEqual(['a', '::1', '*.a.example', undefined, undefined, undefined, undefined, undefined])
  })
})

describe('what the page shows', () => {
  const env = { HTTPS_PROXY: 'http://bundsh:x@127.0.0.1:1', https_proxy: 'http://bundsh:x@127.0.0.1:1', CURL_CA_BUNDLE: "/a's/b.pem" }

  test('commands for each shell hold any path', () => {
    expect(envFor(env, 'posix')).toEndWith("export CURL_CA_BUNDLE='/a'\\''s/b.pem'")
    expect(envFor(env, 'fish')).toEndWith("set -gx CURL_CA_BUNDLE '/a\\'s/b.pem'")
    expect(envFor(env, 'powershell').split('\n')).toEqual(["$env:HTTPS_PROXY = 'http://bundsh:x@127.0.0.1:1'", "$env:CURL_CA_BUNDLE = '/a''s/b.pem'"])
    expect(testCommand(env)).toContain("--cacert '/a'\\''s/b.pem'")
    expect(trustCommands('/x y').mac).toEndWith(" '/x y'")
    expect(untrustCommands(['One', 'Two']).mac.split('\n')).toHaveLength(2)
    expect(chromiumFlags({} as State)).toBeUndefined()
    expect(curlOf({ method: 'GET', url: 'https://a.example/?key=[masked]', requestHeaders: [['Host', 'a.example'], ['X', "it's"]] })).toBe("curl --globoff -X 'GET' 'https://a.example/?key=[masked]' -H 'X: it'\\''s'")
    expect(splitHosts(' a, b\nc  a')).toEqual(['a', 'b', 'c'])
  })

  test('says how a request went', () => {
    const event = (change: Partial<ProxyEvent>): ProxyEvent => ({ id: 1, at: 1, protocol: 'https', host: '::1', port: 443, state: 'done', sent: 0, received: 0, ...change })
    expect([event({ held: 'waiting', state: 'open' }), event({ status: 200 }), event({ status: 500 }), event({ state: 'failed', error: 'X' }), event({ state: 'open' })].map(one => outcomeOf(one).text)).toEqual(['waits for you', '200', '500', 'X', 'open'])
    expect([targetOf(event({})), targetOf(event({ port: 1 }))]).toEqual(['[::1]', '[::1]:1'])
  })
})

test('masks exactly as network does', () => {
  for (const name of ['mask.ts', 'capture.ts']) {
    expect([name, readFileSync(join(packages, 'ssl-proxy/src', name), 'utf8') === readFileSync(join(packages, 'network/src', name), 'utf8')]).toEqual([name, true])
  }
})

describe('in the real engine', () => {
  interface Page { ask(path: string, init?: RequestInit): Promise<Response>; change(body: object): Promise<State>; live(): Promise<{ events: Map<number, ProxyEvent>; state(): State; close(): void }>; url: string }
  const json = (body: unknown, type = 'application/json'): RequestInit => ({ method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })

  async function start(env: Record<string, string | undefined>, use: (page: Page) => Promise<void>): Promise<void> {
    const app = launch({ env })
    try {
      await app.until('dsh web: http')
      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(url, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const ask: Page['ask'] = (path, init = {}) => fetch(new URL(path, url), { ...init, headers: { cookie, ...init.headers as Record<string, string> } })
      const change: Page['change'] = async (body) => {
        const response = await ask(CHANGE_ROUTE, json(body))
        const state = await response.json() as State
        expect([body, response.status, state.error]).toEqual([body, 200, undefined])
        return state
      }
      const live: Page['live'] = async () => {
        const stop = new AbortController()
        const response = await ask(STREAM_ROUTE, { signal: stop.signal })
        expect(response.headers.get('content-type')).toBe('text/event-stream')
        const events = new Map<number, ProxyEvent>()
        let state: State | undefined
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
              state = message.state
            }
          }
        })().catch(() => {})
        await until(() => state)
        return { events, state: () => state!, close: () => { stop.abort() } }
      }
      await use({ ask, change, live, url })
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
    expect(app.stderr()).not.toContain('ssl-proxy:')
  }
  /** The engine trusts the test's server only through this file. */
  const envWith = async (): Promise<Record<string, string | undefined>> => {
    const env = freshEnv({ NODE_EXTRA_CA_CERTS: serverCa.info()!.certPath })
    await bundsh(env, 'plugin', 'enable', 'ssl-proxy')
    return env
  }

  test.concurrent('is off until the user enables it', async () => {
    const env = freshEnv()
    await open(env, async (page, get) => {
      expect(page).not.toContain('"@bundsh/ssl-proxy"')
      expect((await get(STREAM_ROUTE)).headers.get('content-type')).not.toBe('text/event-stream')
    })
    expect(existsSync(join(env.BUNDSH_HOME as string, 'ssl-proxy'))).toBe(false)
  }, 60_000)

  test.concurrent('serves the page, and listens only after a click of the user', async () => {
    const env = await envWith()
    const home = join(env.BUNDSH_HOME as string, 'ssl-proxy')
    await start(env, async ({ ask, change, live, url }) => {
      const address = /"id":"@bundsh\/ssl-proxy","url":"([^"]+)"/u.exec(await (await ask('/')).text())?.[1]
      expect((await (await ask(`/${address}`)).text()).startsWith(readFileSync(join(lib, 'client.js'), 'utf8').trimEnd().slice(0, 1_000))).toBe(true)
      for (const [path, init] of [[STREAM_ROUTE, {}], [`${DETAIL_ROUTE}?id=1&at=1`, {}], [`${HELD_ROUTE}?id=1`, {}], [CERT_ROUTE, {}], [CHANGE_ROUTE, json({ on: true })], [DECIDE_ROUTE, json({ action: 'forward_all' })]] as const) {
        expect([path, [401, 403].includes((await fetch(new URL(path, url), init)).status)]).toEqual([path, true])
      }
      expect((await ask(CHANGE_ROUTE, json({ on: true }, 'text/plain'))).status).toBe(415)
      for (const wrong of [{ on: 1 }, { port: 80 }, { addUntouched: ['a/b'] }, { addInterceptHosts: 'a' }, { authority: 'x' }, { removeUntouched: 1 }]) expect([wrong, (await ask(CHANGE_ROUTE, json(wrong))).status]).toEqual([wrong, 400])
      expect((await ask(CERT_ROUTE)).status).toBe(404)
      const page = await live()
      expect(page.state()).toMatchObject({ saved: false, autoStart: false, wantedPort: 0, untouched: [], intercept: false, held: [] })
      expect([page.state().port, page.state().ca, existsSync(home)]).toEqual([undefined, undefined, false])

      const state = await change({ on: true })
      const { env: proxied, ca, port } = state
      expect(proxied!.HTTPS_PROXY).toBe(`http://${state.login!.user}:${state.login!.password}@127.0.0.1:${port}`)
      expect(await (await ask(CERT_ROUTE)).text()).toBe(readFileSync(ca!.certPath, 'utf8'))
      // Real programs, set up as the page says. NO_PROXY would leave out this computer.
      const run = async (command: string[]): Promise<string> => {
        const child = Bun.spawn(command, { env: { ...process.env, ...proxied, NO_PROXY: '', no_proxy: '' }, stdout: 'pipe', stderr: 'pipe' })
        const [out, error, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
        expect([command[0], code, code === 0 ? '' : error]).toEqual([command[0], 0, ''])
        return out
      }
      expect(await run([process.execPath, '-e', `console.log(await (await fetch('https://localhost:${securePort}/bun?token=SECRET-QUERY')).text())`])).toContain('/bun')
      if (Bun.which('node')) expect(await run(['node', '--no-warnings', '-e', `if (process.versions.node.split('.')[0] < 24) console.log('/node'); else fetch('https://localhost:${securePort}/node').then(r => r.text()).then(console.log)`])).toContain('/node')
      if (Bun.which('curl')) expect(await run(['curl', '-sS', `https://localhost:${securePort}/curl`])).toContain('/curl')
      const event = await until(() => [...page.events.values()].find(({ state: how }) => how === 'done'))
      expect(event).toMatchObject({ method: 'GET', host: 'localhost', status: 200, tls: { sni: 'localhost' } })
      const detail = await (await ask(`${DETAIL_ROUTE}?id=${event.id}&at=${event.at}`)).json() as Detail
      expect(detail.url).toBe(`https://localhost:${securePort}/bun?token=[masked]`)
      expect(JSON.stringify([detail, ...page.events.values()])).not.toContain('SECRET')

      // Held, changed and let go, all through the routes.
      await change({ intercept: true, addInterceptHosts: ['localhost'] })
      const waiting = run([process.execPath, '-e', `console.log(await (await fetch('https://localhost:${securePort}/held', { method: 'POST', body: 'one', headers: { authorization: 'Bearer SECRET-HEADER' } })).text())`])
      const { id } = await until(() => page.state().held[0])
      const request = await (await ask(`${HELD_ROUTE}?id=${id}`)).json() as HeldRequest
      expect([request.body, JSON.stringify(request).includes('SECRET')]).toEqual(['one', false])
      for (const wrong of [{}, { id }, { id, action: 'forward', path: 1 }, { id, action: 'forward', headers: [['a']] }, { id, action: 'forward', path: '/a b' }]) expect((await ask(DECIDE_ROUTE, json(wrong))).status).toBe(400)
      expect((await ask(DECIDE_ROUTE, json({ id: 999, action: 'forward' }))).status).toBe(404)
      expect((await ask(DECIDE_ROUTE, json({ id, action: 'forward', headers: request.headers, body: 'two' }))).status).toBe(200)
      expect(await waiting).toContain('/held')
      expect(reached('/held')[0]).toMatchObject({ body: 'two', headers: { authorization: 'Bearer SECRET-HEADER' } })
      page.close()
    })
    // The key was only in memory, and the files of the run are gone.
    expect(readdirSync(join(home, 'run'))).toEqual([])
    expect(existsSync(join(home, 'ca'))).toBe(false)
  }, 90_000)

  test.concurrent('comes back after a restart only as the user chose, never with Intercept', async () => {
    const env = await envWith()
    const free = net.createServer()
    await new Promise<void>((resolve) => { free.listen(0, '127.0.0.1', resolve) })
    const { port } = free.address() as AddressInfo
    await new Promise<void>((resolve) => { free.close(() => { resolve() }) })
    let first: State | undefined
    await start(env, async ({ change }) => {
      first = await change({ on: true, saved: true, autoStart: true, port, intercept: true, addUntouched: ['a.example'] })
      expect((await change({ addUntouched: ['b.example'] })).untouched).toEqual(['a.example', 'b.example'])
      expect((await change({ removeUntouched: 'a.example' })).untouched).toEqual(['b.example'])
    })
    await start(env, async ({ live, change, ask }) => {
      const page = await live()
      const state = await until(() => page.state().port !== undefined && page.state())
      expect(state).toMatchObject({ port, saved: true, intercept: false, login: first!.login, ca: { fingerprint256: first!.ca!.fingerprint256 } })
      const renewed = await change({ authority: 'renew' })
      expect(renewed.login!.password).not.toBe(first!.login!.password)
      expect(renewed.retired).toEqual([first!.ca!.name])
      const gone = await change({ authority: 'delete' })
      expect([gone.port, gone.ca, gone.retired]).toEqual([undefined, undefined, [first!.ca!.name, renewed.ca!.name]])
      expect((await change({ forgetRetired: true })).retired).toEqual([])

      const taken = net.createServer()
      await new Promise<void>((resolve) => { taken.listen(port, '127.0.0.1', resolve) })
      const failed = await ask(CHANGE_ROUTE, json({ on: true }))
      expect([failed.status, typeof (await failed.json() as State).error]).toEqual([500, 'string'])
      taken.close()
      page.close()
    })
  }, 90_000)

  test.concurrent('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
