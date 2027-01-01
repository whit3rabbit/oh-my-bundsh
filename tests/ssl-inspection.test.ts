import { afterAll, describe, expect, test } from 'bun:test'
import { X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net, { type AddressInfo } from 'node:net'
import { join } from 'node:path'
import tls from 'node:tls'
import { gzipSync } from 'node:zlib'
import { Captures as NetworkCaptures } from '../packages/network/src/capture.ts'
import { observe } from '../packages/network/src/observe.ts'
import { Store } from '../packages/network/src/store.ts'
import { CertificateAuthority } from '../packages/ssl-inspection/src/ca.ts'
import { MASK } from '../packages/ssl-inspection/src/capture.ts'
import { Intercept, MAX_BODY } from '../packages/ssl-inspection/src/intercept.ts'
import { Log } from '../packages/ssl-inspection/src/log.ts'
import { InspectionProxy, USER, type ProxyOptions } from '../packages/ssl-inspection/src/proxy.ts'
import { apply as plugin } from '../packages/ssl-inspection/src/index.ts'
import { Originals } from '../packages/ssl-inspection/src/originals.ts'
import { isPort, Settings } from '../packages/ssl-inspection/src/settings.ts'
import {
  CA_ROUTE, CERTIFICATE_ROUTE, CLEAR_ROUTE, DECIDE_ROUTE, DETAIL_ROUTE, PAUSED_ROUTE, REPEAT_ROUTE, SEND_ROUTE, SETTINGS_ROUTE, STATE_ROUTE,
  type Detail, type Exchange, type Paused, type State,
} from '../packages/ssl-inspection/src/shared.ts'
import { browserCommand, draftOf, editOf, matchesHost, outcomeOf, parseHosts, setVariables, shellOf, targetOf, trustCommands, type Shell } from '../packages/ssl-inspection/src/view.ts'
import { buildClient } from '../scripts/build-ssl-inspection.ts'
import { bundsh, freshEnv, launch, packages, temp } from './helpers.ts'

const unix = process.platform !== 'win32'
const DAY_MS = 86_400_000
const lib = join(packages, 'ssl-inspection/lib')
const mode = (path: string): number => statSync(path).mode & 0o777

async function until<T>(find: () => T | undefined | false | Promise<T | undefined | false>, ms = 15_000): Promise<T> {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const found = await find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error('It never happened')
}

const [major = 0, minor = 0] = Bun.which('node') ? Bun.spawnSync(['node', '-p', 'process.versions.node']).stdout.toString().split('.').map(Number) : []
const nodeUsesProxy = major >= 24 || (major === 22 && minor >= 21)

interface Heard { method: string; url: string; headers: [string, string][]; body: string }

/** What a server gets. It answers with a key, to see that it is masked. */
const heard: Heard[] = []
const answer: http.RequestListener = (request, response) => {
  const chunks: Buffer[] = []
  request.on('error', () => {})
  if (request.url === '/slow') {
    response.writeHead(200).write('start')
    return
  }
  if (request.url === '/304' || request.url === '/204' || request.method === 'HEAD') {
    const status = request.method === 'HEAD' ? 200 : Number(request.url!.slice(1))
    response.writeHead(status, { etag: 'x', ...request.method === 'HEAD' && { 'content-length': '1000' } }).end()
    return
  }
  if (request.url === '/cut') {
    response.writeHead(200, { 'content-length': '100' }).write('start', () => { response.destroy() })
    return
  }
  request.on('data', (chunk: Buffer) => { chunks.push(chunk) }).on('end', () => {
    const headers = Array.from({ length: request.rawHeaders.length / 2 }, (_, index): [string, string] => [request.rawHeaders[index * 2]!, request.rawHeaders[index * 2 + 1]!])
    heard.push({ method: request.method!, url: request.url!, headers, body: Buffer.concat(chunks).toString() })
    response.writeHead(200, { 'content-type': 'application/json', 'set-cookie': ['a=SECRET-COOKIE-1', 'b=SECRET-COOKIE-2'] }).end(JSON.stringify({ access_token: 'SECRET-ANSWER', got: Buffer.concat(chunks).length }))
  })
}
const serverCa = new CertificateAuthority(temp())
serverCa.open('memory')
const { cert, key } = serverCa.issue('127.0.0.1')
const secure = https.createServer({ cert, key }, answer)
const plain = http.createServer(answer)
await Promise.all([secure, plain].map(server => new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })))
const [securePort, plainPort] = [secure, plain].map(server => (server.address() as AddressInfo).port) as [number, number]
afterAll(() => {
  for (const server of [secure, plain]) {
    server.closeAllConnections()
    server.close()
  }
  serverCa.close()
})

const PASSWORD = 'right'
const credential = (password = PASSWORD): string => `Basic ${Buffer.from(`${USER}:${password}`).toString('base64')}`
const admitted = { 'proxy-authorization': credential() }

interface Running { proxy: InspectionProxy; ca: CertificateAuthority; log: Log; intercept: Intercept; port: number; hosts: string[]; passthrough: string[] }

async function running(use: (all: Running) => Promise<void>, more: Partial<ProxyOptions> = {}): Promise<void> {
  const [ca, log, hosts, passthrough]: [CertificateAuthority, Log, string[], string[]] = [new CertificateAuthority(temp()), new Log(), [], []]
  const intercept = new Intercept(() => hosts, () => {})
  const proxy = new InspectionProxy({ ca, log, intercept, passthrough: () => passthrough, password: () => PASSWORD, serverCa: serverCa.certificate()!, ...more })
  ca.open('memory')
  await proxy.start(0)
  try { await use({ proxy, ca, log, intercept, port: proxy.port!, hosts, passthrough }) } finally {
    await proxy.stop()
    ca.close()
  }
}

interface Sent { method?: string; headers?: Record<string, string | string[]>; body?: string | Buffer; trust?: string | undefined; servername?: string; password?: string }
interface Got { status: number; body: string; issuer?: string; cookies: string[] }

/** Through the proxy, as curl does it: `CONNECT` for https, and the whole address for http. */
async function ask(port: number, path: string, { method = 'GET', headers = {}, body, trust, servername, password }: Sent = {}, target = `127.0.0.1:${trust === undefined ? plainPort : securePort}`): Promise<Got> {
  let socket: tls.TLSSocket | undefined
  if (trust !== undefined) {
    const raw = await new Promise<net.Socket>((resolve, reject) => {
      http.request({ host: '127.0.0.1', port, method: 'CONNECT', path: target, headers: { 'proxy-authorization': credential(password) } }).on('connect', (response, tunnel) => {
        if (response.statusCode === 200) resolve(tunnel)
        else reject(new Error(`CONNECT ${response.statusCode}`))
      }).on('error', reject).end()
    })
    socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const one = tls.connect({ socket: raw, ca: trust, ...servername && { servername } }, () => { resolve(one) }).on('error', reject)
    })
  }
  const issuer = socket && String(socket.getPeerCertificate().issuer.CN)
  return new Promise((resolve, reject) => {
    const request = http.request({
      // With `agent: false`, Node would open a connection of its own.
      ...socket ? { createConnection: () => socket, path } : { host: '127.0.0.1', port, path: `http://${target}${path}`, agent: false },
      method, headers: { host: target, ...!socket && { 'proxy-authorization': credential(password) }, ...headers },
    }, (response) => {
      let text = ''
      response.on('data', (chunk) => { text += String(chunk) }).on('error', reject)
        .on('end', () => { resolve({ status: response.statusCode!, body: text, ...issuer !== undefined && { issuer }, cookies: response.headers['set-cookie'] ?? [] }) })
    }).on('error', reject)
    request.end(body)
  })
}

/** A server of plain bytes, for what `http` would not send or would hide. */
async function bytes(use: (port: number) => Promise<void>, onSocket: (socket: net.Socket) => void): Promise<void> {
  const open = new Set<net.Socket>()
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    open.add(socket)
    onSocket(socket.on('error', () => {}))
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  try { await use((server.address() as AddressInfo).port) } finally {
    for (const socket of open) socket.destroy()
    server.close()
  }
}

/** A connection through the proxy, ready to use. */
async function connected(port: number, target: number): Promise<net.Socket> {
  const socket = net.connect({ host: '127.0.0.1', port, allowHalfOpen: true }).on('error', () => {})
  socket.write(`CONNECT 127.0.0.1:${target} HTTP/1.1\r\nProxy-Authorization: ${credential()}\r\n\r\n`)
  const [first] = await once(socket, 'data') as [Buffer]
  expect(String(first)).toStartWith('HTTP/1.1 200 ')
  return socket
}

/** All that arrives until the other side ends. */
const rest = (socket: net.Socket): Promise<string> => new Promise((resolve) => {
  let got = ''
  socket.on('data', (chunk) => { got += String(chunk) }).on('end', () => { resolve(got) }).on('close', () => { resolve(got) })
})

const last = (): Heard => heard.at(-1)!
const headerOf = ({ headers }: { headers: readonly [string, string][] }, wanted: string): string[] => headers.filter(([name]) => name.toLowerCase() === wanted).map(([, value]) => value)

describe('the certificate', () => {
  test('in memory has no key in a file, and what programs need goes with it', () => {
    const directory = temp()
    const ca = new CertificateAuthority(directory)
    expect([ca.info(), ca.certificate(), readdirSync(directory)]).toEqual([undefined, undefined, []])
    ca.open('memory')
    const { certificatePath, bundlePath, fingerprint } = ca.info()!
    const [folder] = readdirSync(directory)
    expect(folder).toStartWith(`run-${process.pid}-`)
    expect(readdirSync(join(directory, folder!)).sort()).toEqual(['ca-bundle.pem', 'ca-cert.pem'])
    const pem = readFileSync(certificatePath, 'utf8')
    expect(new X509Certificate(pem)).toMatchObject({ ca: true, fingerprint256: fingerprint })
    expect(readFileSync(bundlePath, 'utf8').match(/BEGIN CERTIFICATE/gu)!.length).toBeGreaterThan(50)
    expect(readFileSync(bundlePath, 'utf8')).toEndWith(pem)
    for (const path of [certificatePath, bundlePath]) expect(readFileSync(path, 'utf8')).not.toContain('PRIVATE')
    if (unix) expect([directory, join(directory, folder!), certificatePath, bundlePath].map(mode)).toEqual([0o700, 0o700, 0o600, 0o600])
    // A second bundsh has its own, and takes nothing away when it stops.
    const other = new CertificateAuthority(directory)
    other.open('memory')
    expect(other.info()!.fingerprint).not.toBe(fingerprint)
    other.close()
    expect(readFileSync(certificatePath, 'utf8')).toBe(pem)
    ca.close()
    expect(readdirSync(directory)).toEqual([])
  })

  test('that is saved is the same after a restart and in every bundsh', () => {
    const directory = temp()
    const [one, two] = [new CertificateAuthority(directory), new CertificateAuthority(directory)]
    one.open('saved')
    two.open('saved')
    const first = one.info()!.fingerprint
    expect(two.info()!.fingerprint).toBe(first)
    expect(readdirSync(join(directory, 'ca')).sort()).toEqual(['ca-bundle.pem', 'ca-cert.pem', 'ca-key.pem'])
    if (unix) expect(mode(join(directory, 'ca/ca-key.pem'))).toBe(0o600)
    one.close()
    expect(two.info()!.fingerprint).toBe(first)
    one.open('saved')
    expect(one.info()!.fingerprint).toBe(first)
    // The other one follows at once, and signs nothing with the old key.
    const before = two.issue('a.example').cert
    one.rotate()
    expect(two.info()!.fingerprint).toBe(one.info()!.fingerprint)
    expect(two.info()!.fingerprint).not.toBe(first)
    const issuer = new X509Certificate(one.certificate()!).publicKey
    expect([before, two.issue('a.example').cert].map(pem => new X509Certificate(pem).verify(issuer))).toEqual([false, true])
    one.remove()
    expect(existsSync(join(directory, 'ca'))).toBe(false)
    expect(two.info()).toBeUndefined()
    expect(() => two.issue('a.example')).toThrow('deleted')
  })

  test('that is saved can be found without writing, and its files come back with the next start', () => {
    const directory = temp()
    const ca = new CertificateAuthority(directory)
    ca.load()
    expect([ca.info(), readdirSync(directory)]).toEqual([undefined, []])
    ca.open('saved')
    const { fingerprint, certificatePath, bundlePath } = ca.info()!
    for (const path of [certificatePath, bundlePath]) Bun.spawnSync(['rm', path])
    const next = new CertificateAuthority(directory)
    next.load()
    expect(next.info()).toMatchObject({ fingerprint, mode: 'saved' })
    expect(readdirSync(join(directory, 'ca'))).toEqual(['ca-key.pem'])
    next.open('saved')
    expect(next.info()!.fingerprint).toBe(fingerprint)
    expect([certificatePath, bundlePath].map(existsSync)).toEqual([true, true])
  })

  test('is a new one when it changes between memory and file', () => {
    const ca = new CertificateAuthority(temp())
    const prints = (['memory', 'saved', 'memory'] as const).map((kind) => {
      ca.open(kind)
      return ca.info()!.fingerprint
    })
    expect(new Set(prints).size).toBe(3)
    ca.remove()
  })

  test.skipIf(!unix)('does not use a key that others could read, and follows no link', () => {
    const directory = temp()
    const make = (): string => {
      const ca = new CertificateAuthority(directory)
      ca.open('saved')
      return ca.info()!.fingerprint
    }
    const keyPath = join(directory, 'ca/ca-key.pem')
    const first = make()
    chmodSync(directory, 0o755)
    chmodSync(join(directory, 'ca'), 0o755)
    expect(make()).toBe(first)
    expect([directory, join(directory, 'ca')].map(mode)).toEqual([0o700, 0o700])
    chmodSync(keyPath, 0o644)
    const second = make()
    expect(second).not.toBe(first)
    expect(mode(keyPath)).toBe(0o600)
    // A link in the place of a file is replaced, and what it leads to stays.
    const mine = join(temp(), 'mine.txt')
    writeFileSync(mine, 'mine')
    for (const name of ['ca-key.pem', 'ca-cert.pem', 'ca-bundle.pem']) {
      Bun.spawnSync(['rm', join(directory, 'ca', name)])
      symlinkSync(mine, join(directory, 'ca', name))
    }
    make()
    expect(readFileSync(mine, 'utf8')).toBe('mine')
    expect(lstatSync(keyPath).isFile()).toBe(true)
    // A folder that is a link leads out of ours.
    const elsewhere = temp()
    const other = temp()
    symlinkSync(elsewhere, join(other, 'ca'))
    expect(() => { new CertificateAuthority(other).open('saved') }).toThrow('link')
    expect(readdirSync(elsewhere)).toEqual([])
  })

  test('replaces a damaged one, and clears up after a bundsh that was killed', () => {
    const directory = temp()
    mkdirSync(join(directory, 'ca'))
    writeFileSync(join(directory, 'ca/ca-key.pem'), 'damaged', { mode: 0o600 })
    // No process has this number.
    for (const name of ['run-999999999-00000001', 'run-999999999-00000002', `run-${process.pid}-00000003`, 'run-mine']) mkdirSync(join(directory, name))
    const old = new Date(Date.now() - 2 * DAY_MS)
    for (const name of ['run-999999999-00000001', `run-${process.pid}-00000003`, 'run-mine']) utimesSync(join(directory, name), old, old)
    const ca = new CertificateAuthority(directory)
    ca.open('saved')
    expect(ca.info()).toBeDefined()
    expect(readdirSync(directory).sort()).toEqual(['ca', 'run-999999999-00000002', `run-${process.pid}-00000003`, 'run-mine'].sort())
  })

  test('gives each host its own for a week, and a new one before that ends', () => {
    const ca = new CertificateAuthority(temp())
    ca.open('memory')
    const issuer = new X509Certificate(ca.certificate()!)
    for (const [host, name] of [['a.example', 'DNS:a.example'], ['127.0.0.1', 'IP Address:127.0.0.1'], ['[::1]', 'IP Address:0:0:0:0:0:0:0:1'], [`${'a'.repeat(63)}.${'b'.repeat(63)}.example`, 'DNS:aaa']] as const) {
      const leaf = new X509Certificate(ca.issue(host).cert)
      expect(leaf.subjectAltName).toStartWith(name)
      expect([leaf.ca, leaf.verify(issuer.publicKey), leaf.checkIssued(issuer)]).toEqual([false, true, true])
    }
    const first = ca.issue('A.example.').cert
    expect(ca.issue('a.example').cert).toBe(first)
    const now = Date.now
    try {
      Date.now = () => now() + 6.5 * DAY_MS
      const next = new X509Certificate(ca.issue('a.example').cert)
      expect(Date.parse(next.validTo)).toBeGreaterThan(now() + 12 * DAY_MS)
      // Not longer than the one that signed it.
      Date.now = () => now() + 362 * DAY_MS
      expect(Date.parse(new X509Certificate(ca.issue('a.example').cert).validTo)).toBeLessThanOrEqual(Date.parse(issuer.validTo))
    } finally { Date.now = now }
    ca.close()
  })
})

describe('the proxy', () => {
  test('shows what is inside https, without keys, and changes nothing', async () => {
    await running(async ({ port, ca, log }) => {
      const trust = ca.certificate()!
      const got = await ask(port, '/login?api_key=SECRET-QUERY&a=1', { trust, method: 'POST', headers: { authorization: 'Bearer SECRET-HEADER', 'x-two': ['1', '2'], connection: 'close, x-hop', 'x-hop': 'gone' }, body: '{"password":"SECRET-BODY"}' })
      expect(got).toEqual({ status: 200, body: '{"access_token":"SECRET-ANSWER","got":26}', issuer: expect.stringContaining('BunDSH SSL inspection'), cookies: ['a=SECRET-COOKIE-1', 'b=SECRET-COOKIE-2'] })
      expect(last()).toMatchObject({ method: 'POST', url: '/login?api_key=SECRET-QUERY&a=1', body: '{"password":"SECRET-BODY"}' })
      expect([headerOf(last(), 'authorization'), headerOf(last(), 'x-two'), headerOf(last(), 'x-hop'), headerOf(last(), 'host')]).toEqual([['Bearer SECRET-HEADER'], ['1', '2'], [], [`127.0.0.1:${securePort}`]])
      const [exchange] = log.latest(1)
      expect(exchange).toMatchObject({
        protocol: 'https', method: 'POST', host: '127.0.0.1', port: securePort, address: '127.0.0.1', state: 'done', status: 200, sent: 26, received: 41, ms: expect.any(Number),
        tls: { version: expect.stringMatching(/^TLSv1\.[23]$/u), cipher: expect.any(String), issuer: expect.any(String), validTo: expect.any(String) },
      })
      const detail = log.detail(exchange!.id, exchange!.at)!
      expect(detail).toMatchObject({ url: `https://127.0.0.1:${securePort}/login?api_key=${MASK}&a=1`, sent: { text: `{"password":"${MASK}"}` }, received: { text: `{"access_token":"${MASK}","got":26}` } })
      expect(JSON.stringify([detail, exchange])).not.toContain('SECRET')
    })
  })

  test('works for http, and programs of all kinds find it by the variables', async () => {
    await running(async ({ proxy, port, log, ca }) => {
      expect((await ask(port, '/plain', { method: 'POST', body: 'hello' })).status).toBe(200)
      expect(last()).toMatchObject({ url: '/plain', body: 'hello' })
      const env = { ...process.env, ...proxy.env()!, NO_PROXY: '', no_proxy: '' }
      const run = async (...command: string[]): Promise<string> => {
        const child = Bun.spawn(command, { env, stdout: 'pipe', stderr: 'pipe' })
        const [text, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
        expect([code, errors]).toEqual([0, ''])
        return text
      }
      for (const [protocol, on] of [['http', plainPort], ['https', securePort]] as const) {
        const script = `const r = await fetch('${protocol}://127.0.0.1:${on}/bun', { method: 'POST', body: 'x'.repeat(100000) }); process.stdout.write(await r.text())`
        expect(await run(process.execPath, '-e', script)).toContain('"got":100000')
        // Older versions do not know the variable. It keeps an idle tunnel for some seconds, so the script ends itself.
        if (nodeUsesProxy) expect(await run('node', '--no-warnings', '-e', `fetch('${protocol}://127.0.0.1:${on}/node').then(r => r.text()).then(text => { process.stdout.write(text, () => process.exit()) })`)).toContain('SECRET-ANSWER')
        if (Bun.which('curl')) expect(await run('curl', '-sS', `${protocol}://127.0.0.1:${on}/curl`)).toContain('SECRET-ANSWER')
      }
      const seen = log.latest(10)
      expect(seen.every(({ state, status }) => state === 'done' && status === 200)).toBe(true)
      expect(seen).toHaveLength(3 + (Bun.which('curl') ? 2 : 0) + (nodeUsesProxy ? 2 : 0))
      expect(proxy.browserFlags()).toBe(`--proxy-server=http://127.0.0.1:${port} --ignore-certificate-errors-spki-list=${ca.leafKeyHash()}`)
    })
    // Node takes some seconds to start with the variable, also without a proxy.
  }, 30_000)

  test.skipIf(!unix || !Bun.which('git'))('keeps Git from saving the password', async () => {
    await running(async ({ proxy }) => {
      const directory = temp()
      const [config, calls] = [join(directory, 'config'), join(directory, 'calls')]
      writeFileSync(config, `[credential]\n\thelper = "!f() { echo $1 >> '${calls}'; }; f"\n`)
      const used = async (env: Record<string, string>): Promise<string> => {
        const before = heard.length
        // The answer is not one of Git, so it fails, but only after it used the password.
        await Bun.spawn(['git', 'ls-remote', `http://127.0.0.1:${plainPort}/repository`], {
          env: { ...process.env, ...env, NO_PROXY: '', no_proxy: '', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config, GIT_TERMINAL_PROMPT: '0' }, stdout: 'ignore', stderr: 'ignore',
        }).exited
        expect(heard.length).toBeGreaterThan(before)
        return existsSync(calls) ? readFileSync(calls, 'utf8') : ''
      }
      const env = proxy.env()!
      expect(await used(env)).toBe('')
      // Without our setting it does.
      expect(await used({ ...env, GIT_CONFIG_COUNT: '0' })).toContain('store')
    })
  }, 20_000)

  test('opens a tunnel for http as well, which Node asks for', async () => {
    await running(async ({ port, log, intercept }) => {
      const tunnel = await new Promise<net.Socket>((resolve, reject) => {
        http.request({ host: '127.0.0.1', port, method: 'CONNECT', path: `127.0.0.1:${plainPort}`, headers: admitted }).on('connect', (_, socket) => { resolve(socket) }).on('error', reject).end()
      })
      let text = ''
      tunnel.on('data', (chunk) => { text += String(chunk) }).on('error', () => {})
      // Two on one connection.
      for (const path of ['/one', '/two']) {
        text = ''
        tunnel.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${plainPort}\r\n\r\n`)
        await until(() => text.includes('SECRET-ANSWER'))
        expect([last().url, text.startsWith('HTTP/1.1 200')]).toEqual([path, true])
      }
      expect(log.latest(5)).toMatchObject([{ protocol: 'http', port: plainPort, status: 200 }, { protocol: 'http', port: plainPort, status: 200 }])
      expect(log.latest(5).some(({ rejected }) => rejected)).toBe(false)
      // Pausing holds these, too.
      intercept.on = true
      tunnel.write(`GET /three HTTP/1.1\r\nHost: 127.0.0.1:${plainPort}\r\n\r\n`)
      expect((await until(() => intercept.shown())).path).toBe('/three')
      tunnel.destroy()
      await until(() => intercept.count === 0)
    })
  })

  test('accepts no wrong certificate of a server, and tells when a program does not accept ours', async () => {
    const { serverCa: _, ...nothing } = { serverCa: '' }
    await running(async ({ port, ca, log }) => {
      const before = heard.length
      const got = await ask(port, '/', { trust: ca.certificate()! })
      expect([got.status, heard.length]).toEqual([502, before])
      expect(log.latest(1)).toMatchObject([{ state: 'failed', error: expect.stringMatching(/^\w+$/u) }])
      await expect(ask(port, '/', { trust: serverCa.certificate()! })).rejects.toThrow()
      const refused = await until(() => log.latest(1).find(({ rejected }) => rejected))
      expect([outcomeOf(refused).text, refused.state]).toEqual(['certificate refused', 'failed'])
    }, { ...nothing, serverCa: undefined as never })
  })

  test('passes on what the user listed without a look inside', async () => {
    await running(async ({ port, passthrough, log }) => {
      passthrough.push('127.0.0.1')
      const got = await ask(port, '/private', { trust: serverCa.certificate()! })
      expect(got.status).toBe(200)
      expect(got.issuer).toBe(new X509Certificate(serverCa.certificate()!).subject.split('CN=')[1]!)
      const exchange = await until(() => log.latest(1).find(({ state }) => state === 'done'))
      expect(exchange).toMatchObject({ passthrough: true, host: '127.0.0.1', address: '127.0.0.1' })
      expect(exchange.method).toBeUndefined()
      expect(exchange.sent).toBeGreaterThan(100)
      expect(log.detail(exchange.id, exchange.at)).toBeUndefined()
      await expect(ask(port, '/', { trust: '' }, '127.0.0.1:1')).rejects.toThrow('502')
    })
  })

  test('checks the certificate for an address by that address, whatever the program writes as the host', async () => {
    const [named, ours] = ['good.example', '127.0.0.1'].map(name => https.createServer({ cert: serverCa.issue(name).cert, key: serverCa.issue(name).key }, answer)) as [https.Server, https.Server]
    await Promise.all([named, ours].map(server => new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })))
    const portOf = (server: https.Server): number => (server.address() as AddressInfo).port
    try {
      await running(async ({ port, ca, log }) => {
        const trust = ca.certificate()!
        const statusOf = async (server: https.Server, more: Sent): Promise<number> => (await ask(port, '/', { trust, headers: { host: 'good.example' }, ...more }, `127.0.0.1:${portOf(server)}`)).status
        expect(await statusOf(named, {})).toBe(502)
        expect(log.latest(1)).toMatchObject([{ state: 'failed', error: 'ERR_TLS_CERT_ALTNAME_INVALID' }])
        expect(await statusOf(ours, {})).toBe(200)
        // A name that the program gives in the handshake still counts.
        expect([await statusOf(named, { servername: 'good.example' }), await statusOf(ours, { servername: 'good.example' })]).toEqual([200, 502])
      })
    } finally {
      for (const server of [named, ours]) {
        server.closeAllConnections()
        server.close()
      }
    }
  })

  test('keeps a body without a length together, whatever the method', async () => {
    const raw = (method: string): string => `${method} http://127.0.0.1:${plainPort}/items HTTP/1.1\r\nHost: a\r\nConnection: close\r\nProxy-Authorization: ${credential()}\r\nTransfer-Encoding: chunked\r\n\r\n9\r\n{"ids":1}\r\n0\r\n\r\n`
    await running(async ({ port }) => {
      for (const method of ['GET', 'DELETE', 'OPTIONS', 'POST']) {
        const socket = net.connect(port, '127.0.0.1').on('error', () => {})
        socket.write(raw(method))
        expect(await rest(socket)).toStartWith('HTTP/1.1 200 ')
        expect(last()).toMatchObject({ method, url: '/items', body: '{"ids":1}' })
      }
    })
  })

  test('ends a connection that it passes on when the program is gone, but not when the program only finished asking', async () => {
    await running(async ({ port, passthrough }) => {
      passthrough.push('127.0.0.1')
      let heardLast = ''
      let gone = false
      // It never stops sending, and does not care that the other side ended.
      await bytes(async (target) => {
        const socket = await connected(port, target)
        socket.write('first')
        await once(socket, 'data')
        await new Promise<void>((resolve) => { socket.write(' last', () => { resolve() }) })
        await until(() => heardLast === 'first last')
        socket.resetAndDestroy()
        await until(() => gone, 3_000)
      }, (socket) => {
        const send = (): void => {
          while (!socket.destroyed && socket.write(Buffer.alloc(65_536)));
        }
        socket.on('data', (chunk) => { heardLast += String(chunk) }).once('data', send).on('drain', send).on('close', () => { gone = true })
      })
      await bytes(async (target) => {
        const socket = await connected(port, target)
        const got = rest(socket)
        socket.end('question')
        expect(await got).toBe('answer to question')
      }, (socket) => {
        let asked = ''
        socket.on('data', (chunk) => { asked += String(chunk) }).on('end', () => { setTimeout(() => { socket.end(`answer to ${asked}`) }, 100) })
      })
    })
  })

  test('gives a slow server all that a program sent before it left', async () => {
    await running(async ({ port, passthrough }) => {
      passthrough.push('127.0.0.1')
      let got = 0
      await bytes(async (target) => {
        const socket = await connected(port, target)
        await new Promise<void>((resolve) => { socket.end(Buffer.alloc(5_000_000), () => { resolve() }) })
        socket.destroy()
        await until(() => got === 5_000_000, 3_000)
      }, (socket) => {
        socket.pause().on('data', (chunk) => { got += chunk.length })
        setTimeout(() => { socket.resume() }, 200)
      })
    })
  })

  test('adds nothing to a connection that it passes on when the server breaks it', async () => {
    await running(async ({ port, passthrough, log }) => {
      passthrough.push('127.0.0.1')
      await bytes(async (target) => {
        const socket = await connected(port, target)
        const got = rest(socket)
        socket.write('x')
        expect(await got).toBe('partial')
        expect(await until(() => log.latest(1).find(({ state }) => state !== 'open'))).toMatchObject({ state: 'failed', error: 'ECONNRESET' })
      }, (socket) => { socket.once('data', () => { socket.write('partial', () => { setTimeout(() => { socket.resetAndDestroy() }, 100) }) }) })
    })
  })

  test('lets nobody in without its password, and gives it to no server', async () => {
    await running(async ({ port, log, ca, intercept, passthrough }) => {
      const before = heard.length
      const answerTo = (text: string): Promise<string> => new Promise((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () => { socket.write(text) }).on('error', () => {})
        let got = ''
        socket.on('data', (chunk) => { got += String(chunk) }).on('close', () => { resolve(got) })
      })
      passthrough.push('*.example')
      const lines = ['', ...['wrong', '', 'right2', 'righ'].map(credential), `Basic ${PASSWORD}`, `Bearer ${PASSWORD}`, 'Basic'].map(value => value && `Proxy-Authorization: ${value}\r\n`)
      for (const line of lines) {
        const requests = [
          `CONNECT 127.0.0.1:${securePort} HTTP/1.1\r\n${line}\r\n`, `CONNECT listed.example:443 HTTP/1.1\r\n${line}\r\n`,
          `POST http://127.0.0.1:${plainPort}/denied HTTP/1.1\r\nHost: a\r\nContent-Length: 2\r\n${line}\r\nhi`,
          `GET http://127.0.0.1:${plainPort}/denied HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n${line}\r\n`,
        ]
        for (const got of await Promise.all(requests.map(answerTo))) expect(got).toMatch(/^HTTP\/1\.1 407 [\s\S]*\r\nproxy-authenticate: Basic realm=/iu)
      }
      expect([heard.length, log.latest(1)]).toEqual([before, []])
      // With it, the server does not hear of it, nor does the page.
      intercept.on = true
      for (const trust of [undefined, ca.certificate()!]) {
        const answered = ask(port, '/allowed', { trust })
        const shown = await until(() => intercept.shown())
        expect(headerOf(shown, 'proxy-authorization')).toEqual([])
        intercept.forward(shown.id, {})
        expect((await answered).status).toBe(200)
        expect(headerOf(last(), 'proxy-authorization')).toEqual([])
        const [exchange] = log.latest(1)
        expect(headerOf({ headers: log.detail(exchange!.id, exchange!.at)!.requestHeaders }, 'proxy-authorization')).toEqual([])
      }
    })
  })

  test('refuses itself and what a web page can send', async () => {
    await running(async ({ port, log }) => {
      for (const name of ['127.0.0.1', 'localhost', '[::1]']) await expect(ask(port, '/', { trust: '' }, `${name}:${port}`)).rejects.toThrow('403')
      expect((await ask(port, '/', {}, `127.0.0.1:${port}`)).status).toBe(403)
      expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(400)
      expect(log.latest(1)).toEqual([])
      const outside = Object.values((await import('node:os')).networkInterfaces()).flat().find(one => one && !one.internal && one.family === 'IPv4')?.address
      if (outside) expect(await new Promise((resolve) => { net.connect(port, outside, () => { resolve('open') }).on('error', () => { resolve('refused') }).setTimeout(500, () => { resolve('refused') }) })).toBe('refused')
    })
  })

  test('survives servers and programs that stop half way', async () => {
    await running(async ({ port, log, ca }) => {
      const trust = ca.certificate()!
      await expect(ask(port, '/cut', { trust })).rejects.toThrow()
      expect(await until(() => log.latest(1).find(({ state }) => state === 'failed'))).toMatchObject({ status: 200 })
      // A server that switches to another protocol, which nobody asked for.
      const switches = net.createServer((socket) => { socket.on('error', () => {}).once('data', () => { socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: upgrade\r\n\r\n') }) })
      await new Promise<void>((resolve) => { switches.listen(0, '127.0.0.1', resolve) })
      expect((await ask(port, '/', {}, `127.0.0.1:${(switches.address() as AddressInfo).port}`)).status).toBe(502)
      switches.close()
      const request = http.request({ host: '127.0.0.1', port, path: `http://127.0.0.1:${plainPort}/slow`, headers: admitted }, (response) => { response.once('data', () => { request.destroy() }) }).on('error', () => {})
      request.end()
      expect(await until(() => log.latest(1).find(({ error }) => error === 'ABORTED'))).toMatchObject({ state: 'failed', status: 200 })
      expect((await ask(port, '/', {}, '127.0.0.1:1')).status).toBe(502)
      // Bytes that are no request.
      const line = `Proxy-Authorization: ${credential()}\r\n`
      for (const bytes of ['\0\0\0', `GET http://127.0.0.1:1/\x01 HTTP/1.1\r\n${line}\r\n`, `CONNECT  HTTP/1.1\r\n${line}\r\n`, `CONNECT a:99999 HTTP/1.1\r\n${line}\r\n`, `CONNECT 127.0.0.1:${securePort} HTTP/1.1\r\n${line}\r\nno encryption here`, 'CONNECT a:1 HTTP/1.1\r\nProxy-Authorization: Basic\r\n\r\n']) {
        await new Promise<void>((resolve) => { const socket = net.connect(port, '127.0.0.1', () => { socket.end(bytes) }).on('close', () => { resolve() }).on('error', () => {}).resume() })
      }
      expect((await ask(port, '/still', { trust })).status).toBe(200)
    })
  })

  test('ends connections that say nothing, and has a limit for how many', async () => {
    await running(async ({ port }) => {
      const open = (): Promise<net.Socket> => new Promise((resolve) => { const socket = net.connect(port, '127.0.0.1', () => { resolve(socket) }).on('error', () => {}) })
      const closed = (socket: net.Socket): Promise<boolean> => until(() => socket.destroyed || socket.readableEnded, 3_000).then(() => true)
      const silent = await open()
      silent.resume().write(`CONNECT 127.0.0.1:${securePort} HTTP/1.1\r\nProxy-Authorization: ${credential()}\r\n\r\n`)
      expect(await closed(silent)).toBe(true)
      const many = await Promise.all(Array.from({ length: 12 }, open))
      // Linux hands over a connection only once something arrived on it, so silent ones would never be counted there.
      for (const socket of many) socket.resume().write('GET / HTTP/1.1\r\n')
      await until(() => many.filter(socket => socket.destroyed || socket.readableEnded).length === 4, 3_000)
      for (const socket of many) socket.destroy()
      await until(async () => (await ask(port, '/').catch(() => undefined))?.status === 200)
    }, { connectMs: 300, maxConnections: 8 })
  })

  test('passes on answers that have no body', async () => {
    await running(async ({ port, log, ca }) => {
      for (const trust of [ca.certificate()!, undefined]) {
        for (const [path, method, status] of [['/204', 'GET', 204], ['/304', 'GET', 304], ['/head', 'HEAD', 200], ['/gone', 'DELETE', 200]] as const) {
          expect([path, (await ask(port, path, { trust, method })).status]).toEqual([path, status])
          expect(await until(() => log.latest(1).find(({ state }) => state !== 'open'))).toMatchObject({ state: 'done', status })
        }
      }
    })
  })

  test('starts and stops once, also when asked several times at once', async () => {
    await running(async ({ proxy, port }) => {
      const connects = (to: number): Promise<boolean> => new Promise((resolve) => { const socket = net.connect(to, '127.0.0.1', () => { socket.destroy(); resolve(true) }).on('error', () => { resolve(false) }) })
      await proxy.stop()
      const ports: (number | undefined)[] = []
      await Promise.all([1, 2, 3].map(() => proxy.start(0).then(() => { ports.push(proxy.port) })))
      expect(new Set(ports).size).toBe(1)
      await Promise.all([proxy.start(port), proxy.stop()])
      expect([proxy.port, proxy.env(), proxy.browserFlags()]).toEqual([undefined, undefined, undefined])
      expect(await Promise.all([ports[0]!, port].map(connects))).toEqual([false, false])
      await expect(proxy.start(plainPort)).rejects.toThrow()
      expect(proxy.port).toBeUndefined()
      await proxy.start(0)
    })
  })

  test('lists the path and the kind of answer, without keys', async () => {
    await running(async ({ port, ca, log }) => {
      await ask(port, '/v1/list?api_key=SECRET-QUERY&page=2', { trust: ca.certificate()! })
      // Only the answer shows that this is a key.
      await ask(port, '/of/SECRET-COOKIE-1')
      await ask(port, `/long?token=${'S'.repeat(3_000)}&a=${'b'.repeat(3_000)}`)
      const [long, cookie, first] = log.latest(3)
      expect([first, cookie]).toMatchObject([{ path: `/v1/list?api_key=${MASK}&page=2`, type: 'application/json' }, { path: `/of/${MASK}` }])
      expect([long!.path!.startsWith(`/long?token=${MASK}&a=bbb`), long!.path!.length]).toEqual([true, 2_000])
      expect(JSON.stringify(log.latest(3))).not.toMatch(/SECRET|SSS/u)
    })
  })

  test('tells a page only what changed, and all of it after a clear or a restart', () => {
    const log = new Log(3)
    const open = (host: string): Exchange => log.open({ protocol: 'https', host, port: 443 })
    const hosts = (since?: number): unknown[] => { const { whole, oldest, exchanges } = log.since(since); return [whole, oldest, ...exchanges.map(({ host }) => host)] }
    const [a] = [open('a'), open('b')]
    expect([hosts(), hosts(0), hosts(Number.NaN), hosts(log.revision + 1)]).toEqual(Array.from({ length: 4 }, () => [true, 1, 'b', 'a']))
    let seen = log.revision
    expect(hosts(seen)).toEqual([false, 1])
    log.add(a, 'sent', Buffer.from('x'))
    expect(hosts(seen)).toEqual([false, 1, 'a'])
    // `a` and `b` make room.
    for (const host of ['c', 'd', 'e']) open(host)
    expect(hosts(seen)).toEqual([false, 3, 'e', 'd', 'c'])
    seen = log.revision
    log.clear()
    expect([hosts(seen), hosts(log.revision)]).toEqual([[true, 6], [false, 6]])
    // One that is not in the list any more brings nothing back.
    log.update(a, { state: 'done' })
    expect(hosts()).toEqual([true, 6])
    expect(new Log().since(seen).whole).toBe(true)
  })

  test('takes the same port again, and keeps running when it cannot move', async () => {
    await running(async ({ proxy, port }) => {
      await proxy.stop()
      await proxy.start(0)
      expect(proxy.port).toBe(port)
      // A failed move stops nothing, not even a connection that is open.
      const open = net.connect(port, '127.0.0.1').on('error', () => {})
      await once(open, 'connect')
      await expect(proxy.start(plainPort)).rejects.toThrow()
      await Bun.sleep(50)
      expect([proxy.port, open.destroyed, (await ask(port, '/still')).status]).toEqual([port, false, 200])
      await proxy.stop()
      const other = net.createServer().listen(port, '127.0.0.1')
      await once(other, 'listening')
      try {
        // Nobody asked for that port, so another one will do.
        await proxy.start(0)
        expect([proxy.port === port, (await ask(proxy.port!, '/other')).status]).toEqual([false, 200])
      } finally { other.close() }
    })
  })

  test('is itself watched by the network plugin, which nothing can hide from', async () => {
    const store = new Store()
    const stop = observe(store, new NetworkCaptures(), () => ({}), () => {}, () => {})
    try {
      await running(async ({ port }) => {
        const child = Bun.spawn(['curl', '-s', '-x', `http://${USER}:${PASSWORD}@127.0.0.1:${port}`, `http://127.0.0.1:${plainPort}/x`], { stdout: 'ignore' })
        await child.exited
        expect(await until(() => store.all().find(event => event.port === plainPort && event.state === 'done'))).toMatchObject({ protocol: 'http', host: '127.0.0.1', status: 200 })
      })
    } finally { stop() }
  }, 20_000)
})

describe('a key that the user takes out', () => {
  // Nothing but its header or field tells that these are keys.
  const [header, field, answered] = ['plain-words-of-a-header', 'plain-words-of-a-field', 'plain-words-of-an-answer']
  const all = (proxy: InspectionProxy, log: Log): string => JSON.stringify(log.latest(99).map(row => [row, log.detail(row.id, row.at), proxy.form(row.id, row.at)]))

  test('stays masked in the rest of the request, in the list, the details and the form', async () => {
    await running(async ({ port, proxy, log, intercept }) => {
      intercept.on = intercept.answers = true
      const response = ask(port, `/${header}/${field}?api_key=${field}`, { method: 'POST', body: `${header} ${field}`, headers: { 'x-api-key': header } })
      const shown = await until(() => intercept.shown())
      const kept = shown.headers.flatMap(([name, value], from) => name === 'x-api-key' ? [] : [{ name, value, from }])
      // The user writes the rest of the path as it is.
      intercept.forward(shown.id, { path: `/${header}/${field}`, headers: kept })
      const waits = await until(() => intercept.shown(shown.id, 'answer'))
      expect(JSON.stringify([waits, intercept.list(), all(proxy, log)])).not.toContain('plain-words')
      intercept.forward(shown.id, {}, 'answer')
      await response
      expect([last().url, last().body, headerOf(last(), 'x-api-key')]).toEqual([`/${header}/${field}`, `${header} ${field}`, []])
      expect(all(proxy, log)).not.toContain('plain-words')
      // Also in the one after the next.
      for (const path of [undefined, '/other']) {
        const { id, at } = log.latest(1)[0]!
        proxy.repeat(id, at, { ...path !== undefined && { path } })
        await until(() => log.latest(1)[0]!.id !== id && log.latest(1)[0]!.state === 'done')
      }
      expect([last().url, last().body]).toEqual(['/other', `${header} ${field}`])
      expect(all(proxy, log)).not.toContain('plain-words')
    })
  })

  test('stays masked in the rest of the answer, which is still shown unpacked', async () => {
    const server = http.createServer((_, response) => { response.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip', 'x-token': answered }).end(gzipSync(`it is ${answered}`)) })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    try {
      await running(async ({ port, proxy, log, intercept }) => {
        intercept.answers = true
        const target = `127.0.0.1:${(server.address() as AddressInfo).port}`
        for (const body of [undefined, `mine with ${answered}`]) {
          const response = ask(port, `/${answered}`, {}, target)
          const shown = await until(() => intercept.shown())
          const kept = shown.headers.flatMap(([name, value], from) => name === 'x-token' ? [] : [{ name, value, from }])
          intercept.forward(shown.id, { headers: kept, ...body !== undefined && { body } }, 'answer')
          const got = await response
          if (body !== undefined) expect(got.body).toBe(body)
          const { id, at } = log.latest(1)[0]!
          expect(log.detail(id, at)!.received!.text).toBe(body === undefined ? `it is ${MASK}` : `mine with ${MASK}`)
          expect(log.detail(id, at)!.responseHeaders!.map(([name]) => name.toLowerCase())).not.toContain('x-token')
          expect(all(proxy, log)).not.toContain('plain-words')
        }
      })
    } finally {
      server.closeAllConnections()
      server.close()
    }
  })
})

describe('a request that the user sends again', () => {
  test('has its real keys, goes once and not through the queue, and can be sent again itself', async () => {
    await running(async ({ port, ca, proxy, log, intercept }) => {
      await ask(port, '/v1?api_key=SECRET-QUERY', { trust: ca.certificate()!, method: 'POST', body: '{"token":"SECRET-BODY"}', headers: { authorization: 'Bearer SECRET-HEADER' } })
      const { id, at } = log.latest(1)[0]!
      const form = proxy.form(id, at)!
      expect([JSON.stringify(form).includes('SECRET'), form.path, form.body.text, form.editable]).toEqual([false, `/v1?api_key=${MASK}`, `{"token":"${MASK}"}`, true])
      intercept.on = true
      const before = heard.length
      const again = proxy.repeat(id, at, {})!
      await until(() => log.latest(1)[0]!.state === 'done')
      expect([heard.length, intercept.count]).toEqual([before + 1, 0])
      expect(last()).toMatchObject({ method: 'POST', url: '/v1?api_key=SECRET-QUERY', body: '{"token":"SECRET-BODY"}' })
      expect(headerOf(last(), 'authorization')).toEqual(['Bearer SECRET-HEADER'])
      const row = log.latest(1)[0]!
      expect([row.id, row.repeated, row.status, row.sent, row.path, JSON.stringify([row, log.detail(row.id, row.at)]).includes('SECRET')]).toEqual([again, true, 200, 23, `/v1?api_key=${MASK}`, false])
      // The changed one starts from what was sent last.
      proxy.repeat(row.id, row.at, { method: 'PUT', path: '/v2', body: 'longer than that before' })
      await until(() => log.latest(1)[0]!.id !== row.id && log.latest(1)[0]!.state === 'done')
      expect(last()).toMatchObject({ method: 'PUT', url: '/v2', body: 'longer than that before' })
      expect(['authorization', 'content-length'].map(name => headerOf(last(), name))).toEqual([['Bearer SECRET-HEADER'], ['23']])
      expect(() => proxy.repeat(id, at, { path: `/other?api_key=${MASK}` })).toThrow('still has')
      expect([proxy.repeat(id, at + 1, {}), proxy.repeat(999, at, {})]).toEqual([undefined, undefined])
      expect(heard).toHaveLength(before + 2)
    })
  })

  test('still has the certificate of its server checked', async () => {
    const other = new CertificateAuthority(temp())
    other.open('memory')
    await running(async ({ port, proxy, log, ca }) => {
      await ask(port, '/', { trust: ca.certificate()! })
      const { id, at } = log.latest(1)[0]!
      const before = heard.length
      proxy.repeat(id, at, {})
      await until(() => log.latest(1)[0]!.id !== id && log.latest(1)[0]!.state === 'failed')
      expect([log.latest(1)[0]!.status, heard.length]).toEqual([undefined, before])
    }, { serverCa: other.certificate()! })
    other.close()
  })

  test('also after it was dropped, and is gone after a clear, a stop and when it was too long', async () => {
    await running(async ({ port, proxy, log, intercept }) => {
      intercept.on = true
      const answered = ask(port, '/dropped?key=SECRET-QUERY', { method: 'POST', body: 'a' })
      intercept.drop((await until(() => intercept.shown())).id)
      await answered
      intercept.on = false
      const dropped = log.latest(1)[0]!
      const before = heard.length
      expect(proxy.repeat(dropped.id, dropped.at, {})).toBeGreaterThan(dropped.id)
      await until(() => heard.length > before)
      expect(last()).toMatchObject({ url: '/dropped?key=SECRET-QUERY', body: 'a' })
      await ask(port, '/', { method: 'POST', body: 'a'.repeat(MAX_BODY + 1) })
      const long = log.latest(1)[0]!
      expect(proxy.form(long.id, long.at)).toBeUndefined()
      log.clear()
      expect(proxy.form(dropped.id, dropped.at)).toBeUndefined()
      await ask(port, '/')
      const { id, at } = log.latest(1)[0]!
      expect(proxy.form(id, at)).toBeDefined()
      await proxy.stop()
      await proxy.start(0)
      expect([proxy.form(id, at), proxy.repeat(id, at, {})]).toEqual([undefined, undefined])
    })
  })

  test('ends by itself when the server never does, and bundsh goes on when it cannot be reached', async () => {
    await running(async ({ port, proxy, log }) => {
      const slow = ask(port, '/slow').catch(() => {})
      await until(() => (log.latest(1)[0]?.received ?? 0) > 0)
      const { id, at } = log.latest(1)[0]!
      proxy.repeat(id, at, {})
      await until(() => log.latest(1)[0]!.error === 'ETIMEDOUT')
      expect([log.latest(1)[0]!.received, log.latest(2)[1]!.state]).toEqual([5, 'open'])
      const closed = await new Promise<number>((resolve) => {
        const server = net.createServer().listen(0, '127.0.0.1', () => { const { port: free } = server.address() as AddressInfo; server.close(() => { resolve(free) }) })
      })
      await ask(port, '/', {}, `127.0.0.1:${closed}`)
      const refused = log.latest(1)[0]!
      proxy.repeat(refused.id, refused.at, {})
      await until(() => log.latest(1)[0]!.id !== refused.id && log.latest(1)[0]!.error === 'ECONNREFUSED')
      await proxy.stop()
      await slow
    }, { repeatMs: 300 })
  })

  test('keeps at most so much, and the latest', () => {
    const originals = new Originals(1_000)
    const target = { secure: false, host: 'a', port: 80 }
    for (let id = 1; id <= 5; id++) originals.start(id, 0, target, { method: 'GET', path: '/', headers: [], body: Buffer.alloc(300), whole: true })
    expect([1, 2, 3, 4, 5].map(id => originals.get(id, 0) !== undefined)).toEqual([false, false, true, true, true])
    // Not whole until the program sent all of it.
    originals.start(6, 0, target, { method: 'GET', path: '/', headers: [], body: Buffer.from('a'), whole: false })
    originals.add(6, Buffer.from('b'))
    expect(originals.get(6, 0)).toBeUndefined()
    originals.end(6)
    expect(originals.get(6, 0)!.request.body.toString()).toBe('ab')
    originals.add(6, Buffer.alloc(2_000))
    expect([5, 6].map(id => originals.get(id, 0))).toEqual([undefined, undefined])
  })
})

describe('a paused answer', () => {
  const shownAnswer = (intercept: Intercept): Promise<Paused> => until(() => { const shown = intercept.shown(); return shown?.kind === 'answer' && shown })
  const rows = ({ headers }: Paused): { name: string; value: string; from: number }[] => headers.map(([name, value], from) => ({ name, value, from }))
  const text = '{"access_token":"SECRET-ANSWER","text":"hello hello hello hello"}'
  /** Answers each path as the test says, and gives the port. */
  async function serving(answers: Record<string, (response: http.ServerResponse) => void>, use: (target: string) => Promise<void>): Promise<void> {
    const server = http.createServer((request, response) => { answers[request.url!]!(response) })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    try { await use(`127.0.0.1:${(server.address() as AddressInfo).port}`) } finally {
      server.closeAllConnections()
      server.close()
    }
  }
  /** The answer as bytes, because a client would unpack or hide some of it. */
  const raw = (port: number, target: string, path: string, method = 'GET'): Promise<Buffer> => new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    const socket = net.connect(port, '127.0.0.1', () => { socket.write(`${method} http://${target}${path} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: ${credential()}\r\nConnection: close\r\n\r\n`) })
    socket.on('data', (chunk: Buffer) => { chunks.push(chunk) }).on('error', reject).on('close', () => { resolve(Buffer.concat(chunks)) })
  })
  const bodyOf = (all: Buffer): Buffer => all.subarray(all.indexOf('\r\n\r\n') + 4)
  const headOf = (all: Buffer): string => all.subarray(0, all.indexOf('\r\n\r\n')).toString().toLowerCase()

  test('is masked, and arrives byte for byte when nobody changed it', async () => {
    const packed = gzipSync(text)
    const binary = Buffer.from([0, 1, 2, 255, 13, 10])
    await serving({
      '/gzip?key=SECRET-QUERY': (response) => { response.writeHead(201, 'Made', { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': packed.length, 'set-cookie': 'a=SECRET-COOKIE' }).end(packed) },
      '/binary': (response) => { response.writeHead(200, { 'content-type': 'image/png' }).end(binary) },
    }, async (target) => {
      await running(async ({ port, intercept, log }) => {
        intercept.answers = true
        const first = raw(port, target, '/gzip?key=SECRET-QUERY')
        const shown = await shownAnswer(intercept)
        expect([JSON.stringify([shown, intercept.list(), log.latest(1)]).includes('SECRET'), shown.status, shown.method, shown.path, shown.editable, shown.body.text]).toEqual([false, 201, 'GET', `/gzip?key=${MASK}`, true, text.replace('SECRET-ANSWER', MASK)])
        expect([log.latest(1)[0]!.answer, outcomeOf(log.latest(1)[0]!).text]).toEqual(['paused', 'paused'])
        // A click for the request does not let its answer go.
        expect([intercept.forward(shown.id, {}), intercept.drop(shown.id), intercept.count]).toEqual([false, false, 1])
        expect(intercept.forward(shown.id, { status: 201, headers: rows(shown), body: shown.body.text! }, 'answer')).toBe(true)
        const all = await first
        expect([bodyOf(all).equals(packed), headOf(all).startsWith('http/1.1 201 made'), headOf(all).includes('content-encoding: gzip'), headOf(all).includes('a=secret-cookie')]).toEqual([true, true, true, true])
        expect(log.latest(1)).toMatchObject([{ answer: 'forwarded', state: 'done', status: 201, received: packed.length }])
        const second = raw(port, target, '/binary')
        const other = await shownAnswer(intercept)
        expect([other.editable, other.body.text]).toEqual([false, undefined])
        expect(() => intercept.forward(other.id, { body: 'x' }, 'answer')).toThrow('cannot be changed')
        intercept.forward(other.id, {}, 'answer')
        expect((await second).includes(binary)).toBe(true)
      })
    })
  })

  test('takes the changes of the user, also in a compressed one', async () => {
    const packed = gzipSync(text)
    await serving({ '/': (response) => { response.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': packed.length, 'x-token': 'SECRET-HEADER' }).end(packed) } }, async (target) => {
      await running(async ({ port, intercept, log }) => {
        intercept.answers = true
        const answered = raw(port, target, '/')
        const shown = await shownAnswer(intercept)
        const { id } = shown
        for (const edit of [{ status: 99 }, { status: 600 }, { status: 200.5 }, { status: 0 }, { status: 204 }, { body: `{"access_token":"${MASK}"}` }, { headers: [{ name: 'a', value: 'b\r\nc' }] }]) expect(() => intercept.forward(id, edit, 'answer')).toThrow()
        expect(intercept.count).toBe(1)
        intercept.forward(id, { status: 418, headers: [...rows(shown), { name: 'x-mine', value: '1' }], body: '{"text":"ü"}' }, 'answer')
        const all = await answered
        expect([bodyOf(all).toString(), headOf(all).includes('content-encoding'), headOf(all).includes('content-length: 13'), headOf(all).includes('x-token: secret-header'), headOf(all).includes('x-mine: 1'), headOf(all).split(' ')[1]]).toEqual(['{"text":"ü"}', false, true, true, true, '418'])
        const row = log.latest(1)[0]!
        expect(row).toMatchObject({ status: 418, answer: 'changed', received: 13, state: 'done' })
        expect(log.detail(row.id, row.at)).toMatchObject({ received: { text: '{"text":"ü"}' } })
        const emptied = raw(port, target, '/')
        intercept.forward((await shownAnswer(intercept)).id, { status: 204, body: '' }, 'answer')
        expect([headOf(await emptied).split(' ')[1], headOf(await emptied).includes('content-length'), bodyOf(await emptied).length]).toEqual(['204', false, 0])
      })
    })
  })

  test('that has no body, or not all of it, can have its headers changed', async () => {
    const long = 'a'.repeat(MAX_BODY * 2)
    let more = (): void => {}
    await serving({
      '/head': (response) => { response.writeHead(200, { 'content-length': 1_000 }).end() },
      '/304': (response) => { response.writeHead(304, { etag: 'x' }).end() },
      '/long': (response) => { response.writeHead(200, { 'content-length': long.length }).end(long) },
      '/late': (response) => { response.writeHead(200, { 'content-type': 'text/plain' }).write('start,'); more = () => { response.end('end') } },
      '/events': (response) => { response.writeHead(200, { 'content-type': 'text/event-stream' }).flushHeaders(); more = () => { response.end('data: 1\n\n') } },
    }, async (target) => {
      await running(async ({ port, intercept, log }) => {
        intercept.answers = true
        for (const [path, method, whole, expected] of [['/head', 'HEAD', true, ''], ['/304', 'GET', true, ''], ['/long', 'GET', false, long], ['/late', 'GET', false, 'start,end'], ['/events', 'GET', false, 'data: 1\n\n']] as const) {
          const answered = ask(port, path, { method }, target)
          const shown = await shownAnswer(intercept)
          expect([path, shown.editable, shown.body.cut]).toEqual([path, false, whole ? undefined : true])
          expect(() => intercept.forward(shown.id, { body: 'other' }, 'answer')).toThrow('cannot be changed')
          if (!whole) expect(() => intercept.forward(shown.id, { status: 204 }, 'answer')).toThrow('has no body')
          intercept.forward(shown.id, { headers: [...rows(shown), { name: 'x-mine', value: '1' }] }, 'answer')
          more()
          const { body, status } = await answered
          expect([path, body === expected, status]).toEqual([path, true, path === '/304' ? 304 : 200])
          await until(() => log.latest(1)[0]!.state === 'done')
          expect([path, log.latest(1)[0]!.received, log.detail(shown.id, shown.at)!.responseHeaders!.some(([name]) => name === 'x-mine')]).toEqual([path, expected.length, true])
        }
      }, { answerMs: 200 })
    })
  }, 20_000)

  test('disappears when the server or the program leaves, and can be dropped', async () => {
    let cut = (): void => {}
    await serving({
      '/': (response) => { response.writeHead(200).end('whole') },
      '/cut': (response) => { response.writeHead(200, { 'content-length': 100 }).write('start'); cut = () => { response.destroy() } },
    }, async (target) => {
      await running(async ({ port, intercept, log }) => {
        intercept.answers = true
        const lost = ask(port, '/cut', {}, target)
        await shownAnswer(intercept)
        cut()
        expect((await lost).status).toBe(502)
        expect([intercept.count, log.latest(1)[0]!.state]).toEqual([0, 'failed'])
        const dropped = ask(port, '/', {}, target)
        const shown = await shownAnswer(intercept)
        expect(intercept.drop(shown.id, 'answer')).toBe(true)
        expect(await dropped).toMatchObject({ status: 403, body: 'Dropped in SSL inspection of bundsh.\n' })
        expect(log.latest(1)).toMatchObject([{ state: 'failed', error: 'DROPPED', answer: 'dropped', received: 0 }])
        expect(log.detail(shown.id, shown.at)!.received!.text).toBe('whole')
        const socket = net.connect(port, '127.0.0.1', () => { socket.write(`GET http://${target}/ HTTP/1.1\r\nHost: a\r\nProxy-Authorization: ${credential()}\r\n\r\n`) })
        await shownAnswer(intercept)
        socket.destroy()
        await until(() => intercept.count === 0)
        await until(() => log.latest(1)[0]!.error === 'ABORTED')
      }, { answerMs: 200 })
    })
  })

  test('waits apart from the requests, for the chosen hosts, and not when the user sent the request', async () => {
    await running(async ({ port, intercept, hosts, proxy, log }) => {
      intercept.on = intercept.answers = true
      const both = ask(port, '/both')
      const request = await until(() => intercept.shown())
      expect(request.kind).toBe('request')
      intercept.forward(request.id, {})
      const shown = await shownAnswer(intercept)
      expect(shown.id).toBe(request.id)
      const second = ask(port, '/second')
      await until(() => intercept.count === 2)
      intercept.on = false
      intercept.forwardAll('request')
      await until(() => intercept.list().filter(({ kind }) => kind === 'answer').length === 2)
      intercept.answers = false
      intercept.forwardAll('answer')
      expect([(await both).status, (await second).status]).toEqual([200, 200])
      intercept.answers = true
      hosts.push('other.example')
      expect((await ask(port, '/free')).status).toBe(200)
      hosts.length = 0
      const { id, at } = log.latest(1)[0]!
      proxy.repeat(id, at, {})
      await until(() => log.latest(1)[0]!.id !== id && log.latest(1)[0]!.state === 'done')
      expect(intercept.count).toBe(0)
      // One too many gets no answer, like one too many request.
      const waiting = Array.from({ length: 50 }, () => ask(port, '/wait'))
      await until(() => intercept.count === 50)
      expect((await ask(port, '/more')).status).toBe(503)
      intercept.dropAll()
      expect(new Set((await Promise.all(waiting)).map(({ status }) => status))).toEqual(new Set([403]))
    })
  })
})

describe('a paused request', () => {
  const paused = (intercept: Intercept): Promise<Paused> => until(() => intercept.shown())
  const rows = ({ headers }: Paused): { name: string; value: string; from: number }[] => headers.map(([name, value], from) => ({ name, value, from }))

  test('is masked everywhere, and goes out exactly as it came when nobody changed it', async () => {
    await running(async ({ port, ca, intercept, log }) => {
      intercept.on = true
      const before = heard.length
      const body = '{"password":"SECRET-BODY","note":"Bearer SECRET-1234"}'
      const answered = ask(port, '/v1?api_key=SECRET-QUERY&a=%20', { trust: ca.certificate()!, method: 'POST', body, headers: { authorization: 'Bearer SECRET-HEADER', 'x-note': 'Bearer SECRET-9876', cookie: 'a=SECRET-COOKIE' } })
      const shown = await paused(intercept)
      expect(JSON.stringify(shown)).not.toContain('SECRET')
      expect(shown).toMatchObject({ method: 'POST', path: `/v1?api_key=${MASK}&a=%20`, editable: true, body: { text: `{"password":"${MASK}","note":"Bearer ${MASK}"}`, bytes: body.length } })
      expect([log.latest(1)[0]!.intercept, outcomeOf(log.latest(1)[0]!).text, heard.length]).toEqual(['paused', 'paused', before])
      // The page sends what it showed. All of it is as before.
      expect(intercept.forward(shown.id, { method: shown.method, path: shown.path, headers: rows(shown), body: shown.body.text! })).toBe(true)
      expect((await answered).status).toBe(200)
      expect(last()).toMatchObject({ url: '/v1?api_key=SECRET-QUERY&a=%20', body })
      expect(['authorization', 'x-note', 'cookie'].map(name => headerOf(last(), name)[0])).toEqual(['Bearer SECRET-HEADER', 'Bearer SECRET-9876', 'a=SECRET-COOKIE'])
      expect(log.latest(1)).toMatchObject([{ intercept: 'forwarded', state: 'done' }])
    })
  })

  test('takes the changes of the user, and keeps each key with its own header', async () => {
    await running(async ({ port, intercept, log }) => {
      intercept.on = true
      const answered = ask(port, '/old', { method: 'POST', body: 'old', headers: { 'x-token': ['SECRET-ONE', 'SECRET-TWO'], 'x-plain': 'yes' } })
      const shown = await paused(intercept)
      const [, ...others] = rows(shown).filter(({ name }) => name === 'x-token')
      const kept = rows(shown).filter(({ name }) => name !== 'x-token')
      expect(intercept.forward(shown.id, { method: 'PUT', path: '/new?a=1', headers: [...kept, ...others, { name: 'X-Mine', value: 'more' }], body: 'new body' })).toBe(true)
      expect((await answered).status).toBe(200)
      expect(last()).toMatchObject({ method: 'PUT', url: '/new?a=1', body: 'new body' })
      expect(['x-token', 'x-mine', 'x-plain', 'content-length'].map(name => headerOf(last(), name))).toEqual([['SECRET-TWO'], ['more'], ['yes'], ['8']])
      expect(log.latest(1)).toMatchObject([{ method: 'PUT', intercept: 'changed', sent: 8 }])
    })
  })

  test('still waits after a change that cannot be sent, and bundsh goes on', async () => {
    await running(async ({ port, intercept }) => {
      intercept.on = true
      const answered = ask(port, '/v1?token=SECRET-QUERY', { method: 'POST', body: '{"token":"SECRET-BODY"}', headers: { 'x-token': 'SECRET-HEADER' } })
      const { id } = await paused(intercept)
      const header = (name: string, value: string): { headers: { name: string; value: string }[] } => ({ headers: [{ name, value }] })
      for (const edit of [
        { path: '/a b' }, { path: 'a' }, { path: '' }, { path: '/\r\nX: y' }, { path: '/ü' }, { path: `/${'a'.repeat(70_000)}` }, { path: `/v2?token=${MASK}` },
        { method: 'A B' }, { method: '' }, { method: 'CONNECT' }, { body: `{"token":"${MASK}","a":1}` },
        header('a b', ''), header('', 'x'), header('a', 'b\r\nc: d'), header('a', '\0'), header('a', '\u{1f600}'), header('x-token', MASK), { headers: Array.from({ length: 201 }, () => ({ name: 'a', value: 'b' })) },
      ]) expect(() => intercept.forward(id, edit)).toThrow()
      expect(intercept.count).toBe(1)
      expect(intercept.drop(id)).toBe(true)
      expect(await answered).toMatchObject({ status: 403 })
      expect([intercept.drop(id), intercept.forward(id, {})]).toEqual([false, false])
    })
  })

  test('shows only the start of a long body, which still arrives whole, and says when it cannot be changed', async () => {
    await running(async ({ port, intercept, ca }) => {
      intercept.on = true
      const long = 'a'.repeat(MAX_BODY * 3)
      for (const [body, headers, change] of [
        [long, {}, 'cut'], [Buffer.from([1, 0, 2]), {}, 'binary'], [gzipSync('{"a":1}'), { 'content-encoding': 'gzip' }, 'packed'], ['a\r\nb', {}, 'line breaks'],
      ] as const) {
        const answered = ask(port, '/', { trust: ca.certificate()!, method: 'POST', body, headers })
        const shown = await paused(intercept)
        expect([change, shown.editable, shown.body.cut]).toEqual([change, false, change === 'cut' ? true : undefined])
        expect(() => intercept.forward(shown.id, { body: 'other' })).toThrow('cannot be changed')
        intercept.forward(shown.id, { headers: [...rows(shown), { name: 'x-more', value: '1' }] })
        expect((await answered).body).toContain(`"got":${body.length}}`)
        expect(headerOf(last(), 'x-more')).toEqual(['1'])
      }
    })
  }, 20_000)

  test('never gets by: one too many is refused, and only the chosen hosts wait', async () => {
    await running(async ({ port, intercept, hosts, log }) => {
      intercept.on = true
      const before = heard.length
      const waiting = Array.from({ length: 50 }, () => ask(port, '/wait'))
      await until(() => intercept.count === 50)
      expect((await ask(port, '/more')).status).toBe(503)
      expect(heard).toHaveLength(before)
      expect(log.latest(1)).toMatchObject([{ state: 'failed', error: 'TOO_MANY_PAUSED' }])
      intercept.dropAll()
      expect(new Set((await Promise.all(waiting)).map(({ status }) => status))).toEqual(new Set([403]))
      hosts.push('*.example')
      expect((await ask(port, '/free')).status).toBe(200)
    })
  }, 20_000)

  test('does not wait when pausing was turned off while its body still arrived', async () => {
    await running(async ({ port, intercept, log }) => {
      intercept.on = true
      const request = http.request({ host: '127.0.0.1', port, method: 'POST', path: `http://127.0.0.1:${plainPort}/late`, headers: { ...admitted, 'content-length': '10' } })
      const status = new Promise<number>((resolve, reject) => { request.on('response', (response) => { resolve(response.resume().statusCode!) }).on('error', reject) })
      // It also fails when this test does.
      status.catch(() => {})
      request.write('hello')
      await until(() => log.latest(1)[0])
      intercept.on = false
      intercept.forwardAll()
      request.end('world')
      await until(() => intercept.count > 0 || last().url === '/late')
      expect(intercept.count).toBe(0)
      expect(await status).toBe(200)
      expect(last()).toMatchObject({ url: '/late', body: 'helloworld' })
    })
  })

  test('can still be read after it was dropped, without keys, and counts as not sent', async () => {
    await running(async ({ port, intercept, log }) => {
      intercept.on = true
      const answered = ask(port, '/drop?api_key=SECRET-QUERY', { method: 'POST', headers: { authorization: 'Bearer SECRET-HEADER' }, body: '{"password":"SECRET-BODY"}' })
      intercept.drop((await paused(intercept)).id)
      expect((await answered).status).toBe(403)
      const [{ id, at, sent }] = log.latest(1) as [Exchange]
      const detail = log.detail(id, at)!
      expect([sent, detail]).toMatchObject([0, { method: 'POST', url: `http://127.0.0.1:${plainPort}/drop?api_key=${MASK}`, sent: { text: `{"password":"${MASK}"}`, bytes: 26 } }])
      expect(JSON.stringify(detail)).not.toContain('SECRET')
    })
  })

  test('leaves the list when its program gives up, and reaches no server when the proxy stops', async () => {
    await running(async ({ port, intercept, proxy, log }) => {
      intercept.on = true
      const before = heard.length
      const request = http.request({ host: '127.0.0.1', port, path: `http://127.0.0.1:${plainPort}/given-up`, headers: admitted }).on('error', () => {})
      request.end()
      await paused(intercept)
      request.destroy()
      await until(() => intercept.count === 0)
      expect(log.latest(1)).toMatchObject([{ state: 'failed', error: 'ABORTED' }])
      const stopped = ask(port, '/stopped').catch(() => 'closed')
      await paused(intercept)
      await proxy.stop()
      expect(await stopped).toBe('closed')
      await until(() => intercept.count === 0)
      expect(heard).toHaveLength(before)
    })
  })
})

describe('the page', () => {
  test('sets variables that no path can break out of', () => {
    const env = { A: "it's $HOME \\ \"x\"" }
    expect([setVariables(env, 'posix'), setVariables(env, 'fish'), setVariables(env, 'powershell')]).toEqual([
      ` export A='it'\\''s $HOME \\ "x"'`, ` set -gx A 'it\\'s $HOME \\\\ "x"'`, `$env:A = 'it''s $HOME \\ "x"'`,
    ])
    const two = { A: "it's", B: '$HOME' }
    expect([setVariables(two, 'fish'), setVariables(two, 'powershell')]).toEqual([` set -gx A 'it\\'s'; set -gx B '$HOME'`, `$env:A = 'it''s'; $env:B = '$HOME'`])
    if (unix) expect(Bun.spawnSync(['sh', '-c', `${setVariables(two, 'posix')}\nprintf '%s|%s' "$A" "$B"`]).stdout.toString()).toBe("it's|$HOME")
    const { mac, macUndo, linux } = trustCommands({ mode: 'saved', subject: '', fingerprint: 'AB:CD', notAfter: '', certificatePath: "/it's/ca.pem", bundlePath: '' })
    expect(mac).toEndWith(`'/it'\\''s/ca.pem'`)
    expect(macUndo).toContain('-Z ABCD ')
    expect(linux).toStartWith(`sudo install -m 644 '/it'\\''s/ca.pem' /usr/local/share/`)
  })

  test('knows the shell, and starts Chrome with a profile of its own', () => {
    expect([shellOf('darwin', '/bin/zsh'), shellOf('linux', '/usr/bin/fish'), shellOf('win32', undefined), shellOf('linux', undefined)]).toEqual(['posix', 'fish', 'powershell', 'posix'])
    const command = (platform: string, shell: Shell): string => browserCommand('--proxy-server=x', platform, shell)
    expect(command('darwin', 'posix')).toBe(`open -na 'Google Chrome' --args --no-first-run --user-data-dir="$(mktemp -d)" --proxy-server=x`)
    expect(command('linux', 'fish')).toBe('google-chrome --no-first-run --user-data-dir=(mktemp -d) --proxy-server=x')
    expect(command('win32', 'posix')).toStartWith('Start-Process chrome ')
  })

  test('knows hosts and how it went', () => {
    expect(parseHosts(' A.example, *.b.example\n[::1] a.example. ')).toEqual(['a.example', '*.b.example', '::1'])
    expect([['b.example', true], ['x.b.example', true], ['xb.example', false], ['a.example', true], ['x.a.example', false]].map(([host]) => matchesHost(host as string, ['*.b.example', 'a.example']))).toEqual([true, true, false, true, false])
    expect([['https', 'a', 443], ['http', 'a', 443], ['http', '::1', 80]].map(([protocol, host, port]) => targetOf({ protocol, host, port } as Exchange))).toEqual(['a', 'a:443', '[::1]'])
  })

  test('sends only what the user changed', () => {
    const request: Paused = { kind: 'request', id: 1, at: 1, protocol: 'https', host: 'a', port: 443, method: 'GET', path: '/', headers: [['a', '1'], ['b', '2']], body: { bytes: 0 }, editable: true }
    const draft = draftOf(request)
    expect(editOf(draft, request)).toEqual({})
    expect(editOf({ ...draft, path: '/x', body: 'y' }, request)).toEqual({ path: '/x', body: 'y' })
    expect(editOf({ ...draft, headers: [draft.headers[1]!, { key: 9, name: 'c', value: '3' }] }, request)).toEqual({ headers: [{ name: 'b', value: '2', from: 1 }, { name: 'c', value: '3' }] })
  })

  test('keeps its settings only once they were changed, and not what is damaged', () => {
    const directory = join(temp(), 'ssl-inspection')
    expect([0, 8_888, 80, 70_000, 8_888.5, '8888', undefined].map(isPort)).toEqual([true, true, false, false, false, false, false])
    const settings = new Settings(directory)
    settings.set({})
    expect(existsSync(directory)).toBe(false)
    settings.set({ port: 8_888, passthrough: ['A.example', 'a.example'] })
    expect(new Settings(directory).saved).toEqual({ autoStart: false, port: 8_888, mode: 'memory', passthrough: ['a.example'], interceptHosts: [] })
    if (unix) expect([directory, join(directory, 'state.json')].map(mode)).toEqual([0o700, 0o600])
    writeFileSync(join(directory, 'state.json'), '{"autoStart":1,"port":1,"mode":"x","passthrough":[1],"interceptHosts":"a"}')
    expect(new Settings(directory).saved).toEqual({ autoStart: false, port: 0, mode: 'memory', passthrough: [], interceptHosts: [] })
  })

  test('keeps its password in a file only beside a saved key, and makes a new one with a new certificate', () => {
    const directory = join(temp(), 'ssl-inspection')
    const file = join(directory, 'state.json')
    const one = new Settings(directory)
    const [first, other] = [one.password, new Settings(directory).password]
    expect([first, other]).toEqual([expect.stringMatching(/^[\w-]{32}$/u), expect.not.stringMatching(first)])
    one.set({ port: 8_888 })
    one.set({}, true)
    expect([one.password === first, readFileSync(file, 'utf8').includes('password')]).toEqual([false, false])
    const memory = one.password
    one.set({ mode: 'saved' })
    const saved = one.password
    expect(saved).not.toBe(memory)
    one.set({ port: 0 })
    expect([one.password, new Settings(directory).password]).toEqual([saved, saved])
    one.set({}, true)
    expect(one.password).not.toBe(saved)
    expect(new Settings(directory).password).toBe(one.password)
    // One that is missing, is not ours or could be read by others is replaced, but not before the proxy starts.
    const good = readFileSync(file, 'utf8')
    const { password: _, ...without } = JSON.parse(good) as Record<string, unknown>
    for (const [text, rights] of [[JSON.stringify(without), 0o600], [JSON.stringify({ ...without, password: 'a@b' }), 0o600], ...unix ? [[good, 0o644] as const] : []] as const) {
      writeFileSync(file, text)
      chmodSync(file, rights)
      const next = new Settings(directory)
      expect([next.password === one.password, next.password.length, readFileSync(file, 'utf8')]).toEqual([false, 32, text])
      next.set({})
      expect(new Settings(directory).password).toBe(next.password)
      if (unix) expect(mode(file)).toBe(0o600)
    }
    one.set({ mode: 'memory' })
    expect(readFileSync(file, 'utf8')).not.toContain('password')
  })

  test('keeps the port that the system chose only beside a saved key', () => {
    const directory = join(temp(), 'ssl-inspection')
    const one = new Settings(directory)
    one.set({ lastPort: 50_000 })
    expect(existsSync(directory)).toBe(false)
    one.set({ mode: 'saved' })
    expect(new Settings(directory).saved.lastPort).toBe(50_000)
    one.set({ mode: 'memory' })
    expect(new Settings(directory).saved.lastPort).toBeUndefined()
  })

  test('takes over the password that another bundsh made with a new certificate', () => {
    const directory = temp()
    const one = new Settings(directory)
    one.set({ mode: 'saved' })
    const two = new Settings(directory)
    const old = two.password
    one.set({ port: 8_888 }, true)
    expect(one.password).not.toBe(old)
    // Nothing of its own to save, so what the other one saved stays.
    two.set({})
    expect([two.password, new Settings(directory).saved.port]).toEqual([one.password, 8_888])
    one.set({}, true)
    two.set({ autoStart: true })
    expect([two.password, new Settings(directory).password]).toEqual([one.password, one.password])
    two.set({}, true)
    expect(two.password).not.toBe(one.password)
  })

  describe('of the plugin', () => {
    type Call = (route: string, body?: object) => Promise<Response>
    /** The plugin without the engine, so that it can stop and start in one process. */
    function boot(): { call: Call; end: () => Promise<void> } {
      const routes = new Map<string, (request: Request) => Promise<Response>>()
      const ends: (() => unknown)[] = []
      const effect = (run: () => () => unknown): void => { ends.push(run()) }
      const connection = { fetch: { register: ({ path, fetch: answerTo }: { path: string; fetch: (request: Request) => Promise<Response> }) => {
        routes.set(path, answerTo)
        return () => {}
      } } }
      plugin({ effect, inject: (_: unknown, run: (scope: unknown) => void) => { run({ effect, connection }) } } as never)
      return {
        call: (route, body) => routes.get(route.split('?')[0]!)!(new Request(`http://a${route}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })),
        end: async () => { for (const end of ends) await end() },
      }
    }
    const stateOf = async (call: Call): Promise<State> => await (await call(STATE_ROUTE)).json() as State
    async function atHome(use: () => Promise<void>): Promise<void> {
      const before = process.env.DSH_HOME
      process.env.DSH_HOME = temp()
      try { await use() } finally {
        if (before === undefined) delete process.env.DSH_HOME
        else process.env.DSH_HOME = before
      }
    }

    test('a page that stayed open over a restart gets the new password', async () => {
      await atHome(async () => {
        const first = boot()
        await first.call(SETTINGS_ROUTE, { autoStart: true })
        await first.end()
        const seen: State[] = []
        for (let index = 0; index < 2; index++) {
          const { call, end } = boot()
          await until(async () => (await stateOf(call)).running)
          await Bun.sleep(20)
          if (seen[0]) expect((await call(`${STATE_ROUTE}?since=${seen[0].revision}`)).status).toBe(200)
          seen.push(await stateOf(call))
          expect((await call(`${STATE_ROUTE}?since=${seen.at(-1)!.revision}`)).status).toBe(204)
          await end()
        }
        expect(seen[0]!.login!.password).not.toBe(seen[1]!.login!.password)
        expect(seen[1]!.revision).toBeGreaterThan(seen[0]!.revision)
      })
    })

    test('a saved certificate also keeps the port, and a port that is taken is not saved', async () => {
      await atHome(async () => {
        const first = boot()
        const begun = await (await first.call(SETTINGS_ROUTE, { mode: 'saved', running: true })).json() as State
        const refused = await first.call(SETTINGS_ROUTE, { port: plainPort })
        expect([refused.status, await refused.json()]).toEqual([500, { error: 'Another program uses this port.' }])
        expect(await stateOf(first.call)).toMatchObject({ running: true, port: begun.port, wantedPort: 0 })
        await first.end()
        const second = boot()
        const again = await (await second.call(SETTINGS_ROUTE, { running: true })).json() as State
        expect([again.port, again.env]).toEqual([begun.port, begun.env])
        await second.end()
      })
    })

    test('does not start the proxy once it was stopped for good', async () => {
      await atHome(async () => {
        const { call, end } = boot()
        const asked = call(SETTINGS_ROUTE, { running: true })
        await end()
        await asked
        const { running: on } = await stateOf(call)
        // Otherwise it would go on after a failure of this test.
        if (on) await call(SETTINGS_ROUTE, { running: false })
        expect(on).toBe(false)
      })
    })
  })

  test('masks as the network plugin does', () => {
    // Plugins cannot import each other, so this one has a copy. Change it there first.
    const [mine, theirs] = ['ssl-inspection', 'network'].map(name => readFileSync(join(packages, name, 'src/capture.ts'), 'utf8'))
    expect(mine === theirs).toBe(true)
  })
})

describe('in the real engine', () => {
  interface Engine { ask(path: string, init?: RequestInit): Promise<Response>; send(path: string, body: unknown, type?: string): Promise<Response>; state(): Promise<State>; url: string }

  async function start(env: Record<string, string | undefined>, use: (engine: Engine) => Promise<void>): Promise<void> {
    const app = launch({ env })
    try {
      await app.until('dsh web: http')
      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(url, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const ask: Engine['ask'] = (path, init = {}) => fetch(new URL(path, url), { ...init, headers: { cookie, ...init.headers as Record<string, string> } })
      const send: Engine['send'] = (path, body, type = 'application/json') => ask(path, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
      await use({ ask, send, url, state: async () => await (await ask(STATE_ROUTE)).json() as State })
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  }
  const on = async (): Promise<Record<string, string | undefined>> => {
    const env = freshEnv()
    await bundsh(env, 'plugin', 'enable', 'ssl-inspection')
    return env
  }
  const folder = (env: Record<string, string | undefined>): string => join(env.BUNDSH_HOME as string, 'ssl-inspection')

  test.concurrent('is off by default', async () => {
    const env = freshEnv()
    expect((await bundsh(env, 'plugin', 'list')).stdout).toMatch(/^off +ssl-inspection /mu)
    await start(env, async ({ ask }) => { expect((await ask(STATE_ROUTE)).headers.get('content-type') ?? '').not.toContain('json') })
  }, 60_000)

  test.concurrent('opens nothing by itself, and only the signed-in user can use it', async () => {
    const env = await on()
    await start(env, async ({ ask, send, state, url }) => {
      expect(await state()).toMatchObject({ running: false, waiting: 0, intercepting: false, autoStart: false, mode: 'memory', exchanges: [] })
      expect(existsSync(folder(env))).toBe(false)
      const post: RequestInit = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"running":true}' }
      for (const path of [STATE_ROUTE, `${PAUSED_ROUTE}?id=1`, `${REPEAT_ROUTE}?id=1&at=1`, `${DETAIL_ROUTE}?id=1&at=1`, CERTIFICATE_ROUTE]) expect([401, 403]).toContain((await fetch(new URL(path, url))).status)
      for (const path of [SETTINGS_ROUTE, CA_ROUTE, DECIDE_ROUTE, CLEAR_ROUTE]) {
        expect([401, 403]).toContain((await fetch(new URL(path, url), post)).status)
        expect((await ask(path, { ...post, headers: { 'content-type': 'application/json', origin: 'https://evil.example' } })).status).toBe(403)
        expect((await send(path, {}, 'text/plain')).status).toBe(415)
        expect((await send(path, null)).status).toBe(400)
      }
      for (const wrong of [{ running: 1 }, { mode: 'x' }, { port: 80 }, { passthrough: [1] }, { interceptHosts: 'a' }, { other: true }]) expect((await send(SETTINGS_ROUTE, wrong)).status).toBe(400)
      expect([(await ask(CERTIFICATE_ROUTE)).status, (await send(CA_ROUTE, { action: 'replace' })).status, (await send(CA_ROUTE, {})).status]).toEqual([404, 404, 400])
      expect((await state()).running).toBe(false)
      expect(existsSync(folder(env))).toBe(false)
    })
  }, 60_000)

  test.concurrent('pauses, changes and drops, and a change that cannot be sent does not stop bundsh', async () => {
    const env = await on()
    await start(env, async ({ ask, send, state }) => {
      const begun = await (await send(SETTINGS_ROUTE, { running: true, intercepting: true })).json() as State
      expect(begun).toMatchObject({ running: true, intercepting: true, ca: { mode: 'memory' }, login: { user: USER }, env: { HTTPS_PROXY: `http://${USER}:${begun.login!.password}@127.0.0.1:${begun.port}` } })
      const { password } = begun.login!
      expect((await ask0(begun.port!, '/engine-denied', 'wrong')).status).toBe(407)
      const certificate = await (await ask(CERTIFICATE_ROUTE)).text()
      expect(certificate).toContain('BEGIN CERTIFICATE')
      expect(certificate + JSON.stringify(begun)).not.toContain('PRIVATE')
      expect(readdirSync(folder(env)).some(name => name === 'ca')).toBe(false)

      const answered = ask0(begun.port!, '/engine?key=SECRET-QUERY', password)
      const waiting = await until(async () => { const now = await state(); return now.queue[0] && now })
      expect(await (await ask(`${STATE_ROUTE}?brief=1`)).json()).toEqual({ running: true, waiting: 1 })
      expect((await ask(`${STATE_ROUTE}?since=${waiting.revision}`)).status).toBe(204)
      expect(JSON.stringify(waiting)).not.toContain('SECRET')
      const { id } = waiting.queue[0]!
      const paused = await (await ask(`${PAUSED_ROUTE}?id=${id}`)).json() as Paused
      expect([paused.path, JSON.stringify(paused).includes('SECRET')]).toEqual(['/engine?key=[masked]', false])
      expect((await ask(`${PAUSED_ROUTE}?id=99`)).status).toBe(404)
      for (const edit of [{ path: '/a b' }, { method: 'A B' }, { headers: [{ name: 'a\r\nb', value: '' }] }, { headers: [{ name: 'a', value: 'b\r\nc' }] }]) {
        const refused = await send(DECIDE_ROUTE, { action: 'forward', id, edit })
        expect([refused.status, Object.keys(await refused.json() as object)]).toEqual([400, ['error']])
      }
      for (const wrong of [{ action: 'x', id }, { action: 'forward' }, { action: 'forward', id, edit: { headers: [1] } }, { action: 'forward', id, edit: { path: 1 } }]) expect((await send(DECIDE_ROUTE, wrong)).status).toBe(400)
      expect((await state()).waiting).toBe(1)
      expect((await send(DECIDE_ROUTE, { action: 'forward', id, edit: { headers: [{ name: 'X-Mine', value: '1' }] } })).status).toBe(200)
      expect((await answered).status).toBe(200)
      expect(heard.find(({ url }) => url === '/engine?key=SECRET-QUERY')?.headers.find(([name]) => name.toLowerCase() === 'x-mine')).toBeDefined()
      expect((await send(DECIDE_ROUTE, { action: 'drop', id })).status).toBe(404)
      const done = await until(async () => (await state()).exchanges.find(({ state: how }) => how === 'done'))
      const detail = await (await ask(`${DETAIL_ROUTE}?id=${done.id}&at=${done.at}`)).json() as Detail
      expect([detail.url, done.intercept]).toEqual([`http://127.0.0.1:${plainPort}/engine?key=${MASK}`, 'changed'])
      const form = await (await ask(`${REPEAT_ROUTE}?id=${done.id}&at=${done.at}`)).json() as Paused
      expect([form.path, JSON.stringify(form).includes('SECRET')]).toEqual([`/engine?key=${MASK}`, false])
      for (const wrong of [{}, { id: done.id }, { id: done.id, at: done.at, edit: { path: 1 } }, { id: done.id, at: done.at, edit: { path: '/a b' } }]) expect((await send(SEND_ROUTE, wrong)).status).toBe(400)
      expect((await send(SEND_ROUTE, { id: 99, at: done.at })).status).toBe(404)
      const { opened } = await (await send(SEND_ROUTE, { id: done.id, at: done.at, edit: { path: '/engine-again' } })).json() as State
      const repeated = await until(async () => (await state()).exchanges.find(({ id: one, state: how }) => one === opened && how === 'done'))
      expect([repeated.repeated, repeated.status, heard.filter(({ url }) => url === '/engine-again').length]).toEqual([true, 200, 1])
      expect((await (await send(CLEAR_ROUTE, {})).json() as State).exchanges).toEqual([])
      expect((await ask(`${REPEAT_ROUTE}?id=${done.id}&at=${done.at}`)).status).toBe(404)
      expect((await ask(`${DETAIL_ROUTE}?id=${done.id}&at=${done.at}`)).status).toBe(404)
      const second = ask0(begun.port!, '/off', password)
      await until(async () => (await state()).waiting === 1)
      expect((await (await send(SETTINGS_ROUTE, { intercepting: false })).json() as State).waiting).toBe(0)
      expect((await second).status).toBe(200)
      const held = await (await send(SETTINGS_ROUTE, { interceptingAnswers: true })).json() as State
      expect([held.intercepting, held.interceptingAnswers]).toEqual([false, true])
      const withAnswer = ask0(begun.port!, '/answered', password)
      const [waits] = (await until(async () => { const now = await state(); return now.waiting === 1 && now })).queue
      expect([waits!.kind, waits!.status]).toEqual(['answer', 200])
      const whole = await (await ask(`${PAUSED_ROUTE}?id=${waits!.id}&kind=answer`)).json() as Paused
      expect([whole.body.text!.includes(MASK), JSON.stringify(whole).includes('SECRET')]).toEqual([true, false])
      // Without its kind, neither is the answer.
      expect([(await ask(`${PAUSED_ROUTE}?id=${waits!.id}`)).status, (await send(DECIDE_ROUTE, { action: 'forward', id: waits!.id })).status]).toEqual([404, 404])
      for (const wrong of [{ kind: 'x' }, { edit: { status: '200' } }, { edit: { status: 99 } }]) expect((await send(DECIDE_ROUTE, { action: 'forward', id: waits!.id, kind: 'answer', ...wrong })).status).toBe(400)
      expect((await send(DECIDE_ROUTE, { action: 'forward', id: waits!.id, kind: 'answer', edit: { status: 503, body: 'mine' } })).status).toBe(200)
      expect(await withAnswer).toMatchObject({ status: 503, body: 'mine' })
      await send(SETTINGS_ROUTE, { interceptingAnswers: false })
      // Stopping sends nothing that the user did not let go.
      await send(SETTINGS_ROUTE, { intercepting: true })
      const third = ask0(begun.port!, '/engine-stopped', password).catch(() => undefined)
      await until(async () => (await state()).waiting === 1)
      expect(await (await send(SETTINGS_ROUTE, { running: false })).json()).toMatchObject({ running: false, waiting: 0 })
      expect((await third)?.status ?? 403).toBe(403)
      const { port } = await (await send(SETTINGS_ROUTE, { running: true })).json() as State
      const fourth = ask0(port!, '/engine-stopped', password).catch(() => undefined)
      await until(async () => (await state()).waiting === 1)
      void fourth
    })
    expect(heard.some(({ url }) => ['/engine-stopped', '/engine-denied'].includes(url))).toBe(false)
    expect(readdirSync(folder(env))).toEqual([])
  }, 60_000)

  test.concurrent('starts by itself when the user wants that, with the same certificate, and never pauses then', async () => {
    const env = await on()
    let first: State | undefined
    const probe = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('') })
    const port = probe.port!
    await start(env, async ({ send }) => {
      const taken = await send(SETTINGS_ROUTE, { port, running: true })
      expect([taken.status, (await taken.json() as { error: string }).error]).toEqual([500, 'Another program uses this port.'])
      await probe.stop(true)
      first = await (await send(SETTINGS_ROUTE, { mode: 'saved', autoStart: true, running: true, intercepting: true })).json() as State
      expect(first).toMatchObject({ running: true, port, ca: { mode: 'saved' } })
      expect(first.error).toBeUndefined()
    })
    expect(readdirSync(folder(env)).sort()).toEqual(['ca', 'state.json'])
    await start(env, async ({ send, state }) => {
      const now = await until(async () => { const one = await state(); return one.running && one })
      expect(now).toMatchObject({ port, intercepting: false, ca: { fingerprint: first!.ca!.fingerprint }, login: first!.login })
      const replaced = await (await send(CA_ROUTE, { action: 'replace' })).json() as State
      expect(replaced.ca!.fingerprint).not.toBe(first!.ca!.fingerprint)
      expect(replaced.login!.password).not.toBe(first!.login!.password)
      expect([(await ask0(port, '/', first!.login!.password)).status, (await ask0(port, '/', replaced.login!.password)).status]).toEqual([407, 200])
      // The key does not stay in its file.
      const memory = await (await send(SETTINGS_ROUTE, { mode: 'memory' })).json() as State
      expect(memory).toMatchObject({ running: true, ca: { mode: 'memory' } })
      expect(existsSync(join(folder(env), 'ca'))).toBe(false)
      expect(memory.login!.password).not.toBe(replaced.login!.password)
      expect(readFileSync(join(folder(env), 'state.json'), 'utf8')).not.toContain('password')
      const gone = await (await send(CA_ROUTE, { action: 'delete' })).json() as State
      expect([gone.running, gone.ca, gone.env, gone.login]).toEqual([false, undefined, undefined, undefined])
    })
    expect(readdirSync(folder(env))).toEqual(['state.json'])
  }, 60_000)

  const ask0 = (port: number, path: string, password: string): Promise<Got> => ask(port, path, { password })

  test.concurrent('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
