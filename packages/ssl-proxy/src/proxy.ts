/**
 * The proxy. It listens only on 127.0.0.1 and asks for a password, so that no other user of this computer and no page in
 * a browser can send through it. It decrypts with certificates of our own authority, and always checks those of the
 * servers.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import https from 'node:https'
import net, { type AddressInfo, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import tls, { type TLSSocket } from 'node:tls'
import type { CertificateAuthority } from './ca.ts'
import { pairs, type Captures } from './capture.ts'
import { matchesHost, MAX_EDITABLE, type Held } from './held.ts'
import type { Headers } from './mask.ts'
import type { ProxyEvent, TlsInfo } from './shared.ts'
import type { Store } from './store.ts'

export const USER = 'bundsh'
/** The first byte of every TLS connection. */
const TLS_HANDSHAKE = 0x16

export interface Limits {
  clients: number
  /** For a client to say what it wants, and to finish the handshake. */
  startMs: number
  connectMs: number
  /** Without a single byte in either direction. */
  idleMs: number
}
const LIMITS: Limits = { clients: 512, startMs: 30_000, connectMs: 30_000, idleMs: 30 * 60_000 }

export interface ProxyOptions {
  ca: CertificateAuthority
  store: Store
  captures: Captures
  held: Held
  password: () => string
  untouched: () => readonly string[]
  /** For tests, whose servers have a certificate that nobody trusts. */
  upstreamCa?: string
  limits?: Partial<Limits>
}

interface Target { secure: boolean; host: string; port: number; sni?: string; origin: string; path: string }
interface Outgoing { method: string; path: string; headers: Headers; start: Buffer[]; length: number | undefined }

/** Between two neighbors only. Bun answers `expect` itself. */
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'expect'])

const bare = (host: string): string => host.replaceAll(/^\[|\]$/gu, '').toLowerCase()
const codeOf = (error: unknown): string => {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  return typeof code === 'string' && /^[\w-]{1,64}$/u.test(code) ? code : typeof name === 'string' ? name : 'Error'
}
const digest = (text: string): Buffer => createHash('sha256').update(text).digest()

/** As a client writes it in `Host`: without the usual port. */
function authority({ secure, host, port }: Pick<Target, 'secure' | 'host' | 'port'>): string {
  const name = host.includes(':') ? `[${host}]` : host
  return port === (secure ? 443 : 80) ? name : `${name}:${port}`
}

function parseAuthority(text: string): { host: string; port: number } | undefined {
  // `URL` leaves out port 80 and reads more than a host and a port.
  const port = Number(/^(?:\[[\da-f:.]+\]|[^\s:/?#@\\[\]]+):(\d{1,5})$/iu.exec(text)?.[1])
  if (!(port > 0 && port <= 65_535)) return undefined
  try { return { host: bare(new URL(`http://${text}`).hostname), port } } catch { return undefined }
}

function withoutHops(headers: Headers): Headers {
  const named = headers.filter(([name]) => name.toLowerCase() === 'connection').flatMap(([, value]) => value.toLowerCase().split(',').map(part => part.trim()))
  const drop = new Set([...HOP_BY_HOP, ...named])
  return headers.filter(([name]) => !drop.has(name.toLowerCase()))
}

/** Names that come more than once, such as `Set-Cookie`, stay apart. */
function record(headers: Headers): Record<string, string | string[]> {
  const found = new Map<string, [string, string[]]>()
  for (const [name, value] of headers) {
    const entry = found.get(name.toLowerCase())
    if (entry) entry[1].push(value)
    else found.set(name.toLowerCase(), [name, [value]])
  }
  return Object.fromEntries([...found.values()].map(([name, values]) => [name, values.length === 1 ? values[0]! : values]))
}

function tlsOf(socket: TLSSocket, sni: string): TlsInfo {
  const { issuer, valid_to: validTo } = socket.getPeerCertificate(false) ?? {}
  const [version, cipher, by] = [socket.getProtocol(), socket.getCipher()?.name, issuer?.CN ?? issuer?.O]
  return { sni, ...version && { version }, ...cipher && { cipher }, ...socket.alpnProtocol && { alpn: socket.alpnProtocol }, ...by && { issuer: String(by) }, ...validTo && { validTo } }
}

/** `text` must not hold anything that a client sent. */
function answer(response: ServerResponse, status: number, text: string, headers: Record<string, string> = {}): void {
  if (response.headersSent || response.destroyed) {
    response.destroy()
    return
  }
  response.writeHead(status, { 'content-type': 'text/plain', connection: 'close', ...headers })
  response.end(`bundsh SSL proxy: ${text}\n`)
}
const refuse = (socket: Duplex, status: string, headers = ''): void => { socket.end(`HTTP/1.1 ${status}\r\n${headers}Content-Length: 0\r\nConnection: close\r\n\r\n`) }

export class InspectionProxy {
  private servers: { outer: http.Server; inner: http.Server; idle: ReturnType<typeof setInterval> } | undefined
  /** One start or stop after the other. Two at once could leave a server that nobody can stop. */
  private work: Promise<unknown> = Promise.resolve()
  private readonly limits: Limits
  /** Every connection of ours, with the bytes at the last look and how long they are the same. */
  private readonly sockets = new Map<Socket, { bytes: number; quiet: number }>()
  private readonly clients = new Set<Socket>()
  private readonly starting = new WeakMap<object, ReturnType<typeof setTimeout>>()
  private readonly tunnels = new WeakMap<object, { host: string; port: number; sni: string; secure: boolean }>()
  port: number | undefined

  constructor(private readonly options: ProxyOptions) {
    this.limits = { ...LIMITS, ...options.limits }
  }

  /** Listen on this port, or on any with 0. Does nothing when it already does. */
  start(port = 0): Promise<void> {
    return this.next(async () => {
      if (this.port !== undefined && (port === 0 || port === this.port)) return
      await this.close()
      await this.open(port)
    })
  }

  stop(): Promise<void> {
    return this.next(() => this.close())
  }

  private next(run: () => Promise<void>): Promise<void> {
    const result = this.work.then(run)
    this.work = result.catch(() => {})
    return result
  }

  private async open(port: number): Promise<void> {
    const inner = http.createServer((request, response) => { this.decrypted(request, response) })
    const outer = http.createServer((request, response) => { this.plain(request, response) })
    for (const server of [inner, outer]) {
      server.on('clientError', (_, socket) => { socket.destroy() })
      server.on('upgrade', (request: IncomingMessage, socket: Duplex) => { this.upgrade(request, socket) })
    }
    outer.on('connection', (socket: Socket) => { this.connected(socket) })
    outer.on('connect', (request: IncomingMessage, socket: Duplex, head: Buffer) => { this.connect(request, socket as Socket, head) })
    await new Promise<void>((resolve, reject) => {
      outer.once('error', reject)
      outer.listen(port, '127.0.0.1', () => {
        outer.off('error', reject)
        resolve()
      })
    })
    outer.on('error', () => {})
    const idle = setInterval(() => { this.look() }, Math.max(10, this.limits.idleMs / 10))
    idle.unref()
    this.servers = { outer, inner, idle }
    this.port = (outer.address() as AddressInfo).port
  }

  private async close(): Promise<void> {
    const { servers } = this
    this.servers = undefined
    this.port = undefined
    // They must not go out because someone turned the proxy off.
    this.options.held.dropAll('gone')
    if (!servers) return
    clearInterval(servers.idle)
    const closed = new Promise<void>((resolve) => { servers.outer.close(() => { resolve() }) })
    for (const socket of [...this.sockets.keys()]) socket.destroy()
    await closed
  }

  /** Connections on which nothing happened for long. A request that waits for the user is quiet, too. */
  private look(): void {
    if (this.options.held.size > 0) return
    for (const [socket, seen] of this.sockets) {
      const bytes = (socket.bytesRead ?? 0) + (socket.bytesWritten ?? 0)
      seen.quiet = bytes === seen.bytes ? seen.quiet + 1 : 0
      seen.bytes = bytes
      if (seen.quiet >= 10) socket.destroy()
    }
  }

  private track(socket: Socket): void {
    if (this.sockets.has(socket)) return
    this.sockets.set(socket, { bytes: -1, quiet: 0 })
    // Without a listener, a connection that breaks would stop bundsh.
    socket.on('error', () => {})
    socket.once('close', () => { this.sockets.delete(socket) })
  }

  private connected(socket: Socket): void {
    this.track(socket)
    if (this.clients.size >= this.limits.clients) {
      socket.destroy()
      return
    }
    this.clients.add(socket)
    const timer = setTimeout(() => { socket.destroy() }, this.limits.startMs)
    this.starting.set(socket, timer)
    socket.once('close', () => {
      clearTimeout(timer)
      this.clients.delete(socket)
    })
  }

  private admits(request: IncomingMessage): boolean {
    const [, given = ''] = /^Basic\s+([\w+/=-]+)$/iu.exec(request.headers['proxy-authorization'] ?? '') ?? []
    if (!timingSafeEqual(digest(given), digest(Buffer.from(`${USER}:${this.options.password()}`).toString('base64')))) return false
    clearTimeout(this.starting.get(request.socket))
    return true
  }

  // -- What clients ask for

  private plain(request: IncomingMessage, response: ServerResponse): void {
    // A page in a browser can only send a path here, not an address.
    const url = URL.parse(request.url ?? '')
    if (url?.protocol !== 'http:' || !/^http:\/\//iu.test(request.url ?? '')) return answer(response, 400, 'This is a proxy, not a website.')
    if (!this.admits(request)) return answer(response, 407, 'The user name or password is missing or wrong.', { 'proxy-authenticate': 'Basic realm="bundsh"' })
    const target = { secure: false, host: bare(url.hostname), port: Number(url.port) || 80 }
    void this.handle(request, response, { ...target, origin: `http://${authority(target)}`, path: `${url.pathname}${url.search}` })
  }

  private connect(request: IncomingMessage, socket: Socket, head: Buffer): void {
    this.track(socket)
    if (!this.admits(request)) return refuse(socket, '407 Proxy Authentication Required', 'Proxy-Authenticate: Basic realm="bundsh"\r\n')
    const goal = parseAuthority(request.url ?? '')
    if (!goal) return refuse(socket, '400 Bad Request')
    if (matchesHost(goal.host, this.options.untouched())) this.pass(goal, socket, head)
    else this.tunnel(goal, socket, head)
  }

  private pass({ host, port }: { host: string; port: number }, client: Socket, head: Buffer): void {
    const { store } = this.options
    const event = store.open({ protocol: 'https', host, port, untouched: true })
    const server = net.connect({ host, port })
    this.track(server)
    const timer = setTimeout(() => { server.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })) }, this.limits.connectMs)
    let open = false
    server.once('connect', () => {
      open = true
      clearTimeout(timer)
      store.update(event, { ...server.remoteAddress && { address: server.remoteAddress } })
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      client.on('data', (chunk: Buffer) => { event.sent += chunk.length })
      server.on('data', (chunk: Buffer) => { event.received += chunk.length })
      if (head.length > 0) {
        event.sent += head.length
        server.write(head)
      }
      client.pipe(server)
      server.pipe(client)
    })
    server.once('error', (error) => {
      store.update(event, { state: 'failed', error: codeOf(error) })
      if (!open) refuse(client, '502 Bad Gateway')
    })
    server.once('close', () => {
      clearTimeout(timer)
      store.update(event, { state: 'done' })
      if (open) client.destroy()
    })
    client.once('close', () => {
      store.update(event, { state: 'done' })
      server.destroy()
    })
  }

  /** Node asks for a tunnel for http:// too, so only the first byte tells what is inside. */
  private tunnel({ host, port }: { host: string; port: number }, client: Socket, head: Buffer): void {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    const begin = (first: Buffer): void => {
      clearTimeout(timer)
      client.pause()
      client.unshift(first)
      if (first[0] === TLS_HANDSHAKE) return this.decrypt({ host, port }, client)
      this.tunnels.set(client, { host, port, sni: host, secure: false })
      if (this.servers) this.servers.inner.emit('connection', client)
      else client.destroy()
    }
    const timer = setTimeout(() => { client.destroy() }, this.limits.startMs)
    client.once('close', () => { clearTimeout(timer) })
    if (head.length > 0) begin(head)
    else client.once('data', begin)
  }

  private decrypt({ host, port }: { host: string; port: number }, client: Socket): void {
    const { ca, store, untouched } = this.options
    const { servers } = this
    const failed = (error: string, refused = false): void => {
      store.update(store.open({ protocol: 'https', host, port, ...refused && { refused } }), { state: 'failed', error })
      client.destroy()
    }
    let secureContext: tls.SecureContext
    try {
      secureContext = ca.issue(host).context
    } catch (error) {
      return failed(codeOf(error))
    }
    if (!servers) return void client.destroy()

    const tunnel = { host, port, sni: host, secure: true }
    let done = false
    let problem: string | undefined
    const socket = new tls.TLSSocket(client, {
      isServer: true, secureContext, ALPNProtocols: ['http/1.1'],
      SNICallback: (name, reply) => {
        try {
          const asked = name ? bare(name) : host
          // It connected by another name or an address. It is too late to pass it on, but not to leave it alone.
          if (asked !== host && matchesHost(asked, untouched())) {
            problem = 'ONLY_PASS_THROUGH'
            throw new Error(problem)
          }
          tunnel.sni = asked
          reply(null, ca.issue(asked).context)
        } catch (error) {
          reply(error as Error)
        }
      },
    })
    this.tunnels.set(socket, tunnel)
    this.track(socket)
    const timer = setTimeout(() => { socket.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })) }, this.limits.startMs)
    const ended = (code: string): void => {
      clearTimeout(timer)
      if (done) return
      done = true
      failed(problem ?? code, problem === undefined && code !== 'ETIMEDOUT')
    }
    socket.once('secure', () => {
      done = true
      clearTimeout(timer)
    })
    socket.once('error', (error) => { ended(codeOf(error)) })
    socket.once('close', () => { ended('HANDSHAKE_ENDED') })
    client.once('close', () => { ended('HANDSHAKE_ENDED') })
    servers.inner.emit('connection', socket)
  }

  private decrypted(request: IncomingMessage, response: ServerResponse): void {
    const tunnel = this.tunnels.get(request.socket)
    if (!tunnel) return answer(response, 400, 'This connection is not known.')
    void this.handle(request, response, { ...tunnel, origin: `${tunnel.secure ? 'https' : 'http'}://${authority(tunnel)}`, path: request.url ?? '/' })
  }

  /** WebSockets and the like. They would need a second way through, so they must be passed on untouched. */
  private upgrade(request: IncomingMessage, socket: Duplex): void {
    const tunnel = this.tunnels.get(request.socket) ?? this.tunnels.get(socket)
    if (!tunnel && !this.admits(request)) return refuse(socket, '407 Proxy Authentication Required', 'Proxy-Authenticate: Basic realm="bundsh"\r\n')
    const url = tunnel ? undefined : URL.parse(request.url ?? '')
    const { host, port } = tunnel ?? { host: bare(url?.hostname ?? 'unknown'), port: Number(url?.port) || 80 }
    const { store } = this.options
    store.update(store.open({ protocol: tunnel?.secure ? 'https' : 'http', host, port, method: request.method ?? 'GET' }), { state: 'failed', error: 'WEBSOCKET_NOT_SUPPORTED', status: 501 })
    refuse(socket, '501 Not Implemented')
  }

  // -- One request

  /** Whatever goes wrong here ends this request, never bundsh. */
  private async handle(request: IncomingMessage, response: ServerResponse, target: Target): Promise<void> {
    const { captures, store } = this.options
    const { method = 'GET' } = request
    const headers = withoutHops(pairs([...request.rawHeaders]))
    const given = headers.filter(([name]) => name.toLowerCase() === 'host').map(([, value]) => value)
    // The address says where it goes, and a proxy must not pass on another `Host` (RFC 9112, 3.2.2).
    if (!target.secure || given.length !== 1) {
      const others = headers.filter(([name]) => name.toLowerCase() !== 'host')
      headers.splice(0, headers.length, ['Host', authority(target)], ...others)
    }
    const event = store.open({ protocol: target.secure ? 'https' : 'http', method, host: target.host, port: target.port, ...this.names(headers, target) })
    request.on('error', () => {})
    response.on('error', () => {})
    response.once('close', () => { store.update(event, { state: 'failed', error: 'CLIENT_CLOSED' }) })
    try {
      let outgoing: Outgoing | undefined = { method, path: target.path, headers, start: [], length: undefined }
      if (this.options.held.wants(target.host)) outgoing = await this.wait(request, response, target, event, outgoing)
      if (!outgoing || response.destroyed) return
      captures.start(event.id, event.at, outgoing.method, `${target.origin}${outgoing.path}`, outgoing.headers)
      this.send(request, response, target, event, outgoing)
    } catch (error) {
      this.fail(event, response, error)
    }
  }

  private names(headers: Headers, target: Target): { names?: string } {
    const host = headers.find(([name]) => name.toLowerCase() === 'host')?.[1]
    const name = parseAuthority(host?.replace(/(?<!:\d{1,5})$/u, ':443') ?? '')?.host
    return name !== undefined && name !== target.host ? { names: name } : {}
  }

  private fail(event: ProxyEvent, response: ServerResponse, error: unknown): void {
    this.options.store.update(event, { state: 'failed', error: codeOf(error) })
    answer(response, 502, `The server could not be reached (${codeOf(error)}).`)
  }

  /** Undefined when it must not go on. Then the client has its answer. */
  private async wait(request: IncomingMessage, response: ServerResponse, target: Target, event: ProxyEvent, outgoing: Outgoing): Promise<Outgoing | undefined> {
    const { held, store } = this.options
    const { chunks, whole } = await readStart(request)
    const body = whole ? Buffer.concat(chunks) : undefined
    const announced = Number(outgoing.headers.find(([name]) => name.toLowerCase() === 'content-length')?.[1])
    const stop = new AbortController()
    response.once('close', () => { stop.abort() })
    if (response.destroyed) stop.abort()
    const decided = held.hold({
      id: event.id, at: event.at, protocol: event.protocol, host: target.host, port: target.port, method: outgoing.method,
      origin: target.origin, path: outgoing.path, headers: outgoing.headers, body,
    }, body?.length ?? (Number.isSafeInteger(announced) ? announced : undefined), stop.signal)
    store.update(event, { held: 'waiting' })
    const decision = await decided
    if (decision.action === 'drop') {
      const { reason } = decision
      store.update(event, { state: 'failed', held: 'dropped', error: reason === 'user' ? 'DROPPED' : reason === 'full' ? 'TOO_MANY_WAITING' : 'CLIENT_CLOSED' })
      if (reason === 'full') answer(response, 503, 'Too many requests wait for the user.')
      else if (reason === 'user') answer(response, 403, 'The user dropped this request.')
      else response.destroy()
      return undefined
    }
    store.update(event, { held: decision.edited ? 'edited' : 'forwarded', method: decision.method, names: undefined, ...this.names(decision.headers, target) })
    const content = decision.body ?? body
    const { method, path, headers } = decision
    return { method, path, headers, start: decision.body ? [decision.body] : chunks, length: content?.length }
  }

  private send(request: IncomingMessage, response: ServerResponse, target: Target, event: ProxyEvent, { method, path, headers: wanted, start, length }: Outgoing): void {
    const { captures, store, upstreamCa } = this.options
    const isLength = ([name]: [string, string]): boolean => name.toLowerCase() === 'content-length'
    // An edit can change the content, but not what this says about it.
    const original = pairs([...request.rawHeaders]).filter(isLength)
    const headers = withoutHops(wanted).filter(header => !isLength(header))
    if (length === undefined) headers.push(...original)
    else if (length > 0 || original.length > 0) headers.push(['Content-Length', String(length)])

    const sni = target.sni ?? target.host
    const outgoing = (target.secure ? https : http).request({
      hostname: target.host, port: target.port, path, method, headers: record(headers), agent: false,
      ...target.secure && { servername: net.isIP(sni) ? '' : sni, rejectUnauthorized: true, ALPNProtocols: ['http/1.1'], ...upstreamCa !== undefined && { ca: upstreamCa } },
    })
    const timer = setTimeout(() => { outgoing.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })) }, this.limits.connectMs)
    outgoing.once('close', () => { clearTimeout(timer) })
    outgoing.once('error', (error) => { this.fail(event, response, error) })
    outgoing.once('socket', (socket: Socket) => {
      this.track(socket)
      const ready = (): void => {
        clearTimeout(timer)
        store.update(event, { ...socket.remoteAddress && { address: socket.remoteAddress }, ...target.secure && { tls: tlsOf(socket as TLSSocket, sni) } })
      }
      socket.once(target.secure ? 'secureConnect' : 'connect', ready)
    })
    // A server that switches protocols although nobody asked. Without this, the client would wait for an answer that never comes.
    outgoing.once('upgrade', (_, socket) => {
      socket.destroy()
      this.fail(event, response, Object.assign(new Error('switched'), { code: 'UNEXPECTED_UPGRADE' }))
    })
    outgoing.once('response', (reply) => {
      clearTimeout(timer)
      const back = withoutHops(pairs([...reply.rawHeaders]))
      captures.respond(event.id, back)
      store.update(event, { status: reply.statusCode ?? 502 })
      reply.on('data', (chunk: Buffer) => {
        event.received += chunk.length
        captures.add(event.id, 'received', chunk)
      })
      reply.once('end', () => { store.update(event, { state: 'done' }) })
      reply.once('error', (error) => { this.fail(event, response, error) })
      reply.once('close', () => { if (!reply.complete) this.fail(event, response, Object.assign(new Error('closed'), { code: 'ECONNRESET' })) })
      try {
        response.writeHead(reply.statusCode ?? 502, reply.statusMessage, record(back))
        reply.pipe(response)
      } catch (error) {
        // A server can send what Bun does not write.
        outgoing.destroy()
        this.fail(event, response, error)
      }
    })
    response.once('close', () => { if (!response.writableFinished) outgoing.destroy() })

    const count = (chunk: Buffer): void => {
      event.sent += chunk.length
      captures.add(event.id, 'sent', chunk)
    }
    for (const chunk of start) {
      count(chunk)
      outgoing.write(chunk)
    }
    if (length !== undefined) outgoing.end()
    else {
      request.on('data', count)
      request.pipe(outgoing)
    }
  }
}

/** All of the content, or its start when it is too long. Then the client is held back until somebody reads on. */
function readStart(request: IncomingMessage): Promise<{ chunks: Buffer[]; whole: boolean }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let bytes = 0
    const stop = (): void => {
      request.off('data', add)
      request.off('end', end)
      request.off('error', fail)
      request.off('close', gone)
    }
    const add = (chunk: Buffer): void => {
      chunks.push(chunk)
      bytes += chunk.length
      if (bytes <= MAX_EDITABLE) return
      request.pause()
      stop()
      resolve({ chunks, whole: false })
    }
    const end = (): void => {
      stop()
      resolve({ chunks, whole: true })
    }
    const fail = (error: Error): void => {
      stop()
      reject(error)
    }
    const gone = (): void => { fail(Object.assign(new Error('closed'), { code: 'CLIENT_CLOSED' })) }
    request.on('data', add)
    request.once('end', end)
    request.once('error', fail)
    request.once('close', gone)
  })
}
