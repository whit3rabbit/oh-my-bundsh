/**
 * An HTTP proxy on 127.0.0.1 that opens up HTTPS with certificates of its own. Programs use it only when the user gives
 * them its address and password, so no other user of this computer can. It always checks the certificate of the server,
 * and never accepts one that is wrong.
 *
 * It runs inside the engine, so an error that nobody catches would stop bundsh. Whatever can throw on what a program or a
 * server sent is therefore inside `attempt`, and every socket and request has a listener for errors.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import http, { type ClientRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import https from 'node:https'
import net, { type AddressInfo, type Socket } from 'node:net'
import { TLSSocket } from 'node:tls'
import type { CertificateAuthority } from './ca.ts'
import { pairs } from './capture.ts'
import { apply, MAX_BODY, show, type Answer, type Intercept, type Outgoing } from './intercept.ts'
import type { Log } from './log.ts'
import type { Target } from './originals.ts'
import type { Edit, Exchange, Paused, TlsInfo } from './shared.ts'
import { bare, matchesHost, targetOf } from './view.ts'

export interface ProxyOptions {
  ca: CertificateAuthority
  log: Log
  intercept: Intercept
  passthrough: () => readonly string[]
  password: () => string
  /** What the server's certificate is checked against, for tests. */
  serverCa?: string
  maxConnections?: number
  /** How long a program may take to agree on encryption, and a server to answer a connection. */
  connectMs?: number
  /** How long a request that the user sent again may take. No program is there that could give up. */
  repeatMs?: number
  /** How long the body of an answer may take until it is shown without the rest. */
  answerMs?: number
}

/** The program that asks. None when the user sends a request again. */
interface Program { source: IncomingMessage; response: ServerResponse; gone: AbortSignal }

/** Those are about one connection, and there are two. */
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade']
/** The first byte of every connection with TLS. */
const TLS_HANDSHAKE = 0x16
const NOBODY = 'HTTP/1.1 502 Bad Gateway\r\n\r\n'
export const USER = 'bundsh'
const CHALLENGE = 'Basic realm="SSL inspection of bundsh"'
const NOT_ADMITTED = `HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: ${CHALLENGE}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`

const digest = (text: string): Buffer => createHash('sha256').update(text).digest()

/** Only a code. A message can hold the address with its path. */
export function codeOf(error: unknown): string {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  return [code, name].find((value): value is string => typeof value === 'string' && /^\w{1,64}$/u.test(value)) ?? 'unknown'
}

function outgoing(rows: readonly [string, string][]): Record<string, string | string[]> {
  const named = rows.filter(([name]) => name.toLowerCase() === 'connection').flatMap(([, value]) => value.toLowerCase().split(',').map(part => part.trim()))
  const skipped = new Set([...HOP_BY_HOP, ...named])
  const kept = new Map<string, [string, string[]]>()
  for (const [name, value] of rows) {
    const key = name.toLowerCase()
    if (skipped.has(key)) continue
    const known = kept.get(key)
    if (!known) kept.set(key, [name, [value]])
    // Two of these would let the proxy and the server read the request in different ways.
    else if (key !== 'host' && key !== 'content-length') known[1].push(value)
  }
  return Object.fromEntries([...kept.values()].map(([name, values]) => [name, values.length === 1 ? values[0]! : values]))
}

function tlsOf(socket: TLSSocket, sni: string | undefined): TlsInfo {
  const { issuer, valid_to: validTo } = socket.getPeerCertificate(false) ?? {}
  const by = issuer?.CN ?? issuer?.O
  const values = { version: socket.getProtocol(), cipher: socket.getCipher()?.name, sni, alpn: socket.alpnProtocol, issuer: by, validTo }
  return Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === 'string' && value !== '')) as TlsInfo
}

/** The start of a body, up to `MAX_BODY` or as much as comes in time. It is stopped there. Undefined when the other side gave up. */
function startOf(request: IncomingMessage, gone: AbortSignal, ms?: number): Promise<{ body: Buffer; whole: boolean } | undefined> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let length = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (whole?: boolean): void => {
      clearTimeout(timer)
      request.off('data', take).off('end', end).off('error', leave)
      gone.removeEventListener('abort', leave)
      resolve(whole === undefined ? undefined : { body: Buffer.concat(chunks), whole })
    }
    const take = (chunk: Buffer): void => {
      chunks.push(chunk)
      length += chunk.length
      if (length > MAX_BODY) stop()
    }
    const stop = (): void => {
      request.pause()
      finish(false)
    }
    const end = (): void => { finish(true) }
    const leave = (): void => { finish() }
    gone.addEventListener('abort', leave, { once: true })
    if (ms !== undefined) timer = setTimeout(stop, ms)
    request.on('data', take).once('end', end).once('error', leave)
  })
}

export class InspectionProxy {
  private server: http.Server | undefined
  private inner: http.Server | undefined
  private listening: number | undefined
  /** Where it listened before. Programs are set up for that port. */
  private last = 0
  private readonly sockets = new Set<Socket>()
  private readonly tunnels = new WeakMap<object, Target>()
  /** Starting and stopping take a moment, so each waits for the one before. */
  private work: Promise<unknown> = Promise.resolve()

  constructor(private readonly options: ProxyOptions) {}

  get port(): number | undefined { return this.listening }

  /** The variables that send a program through the proxy. curl reads only the small letters for `http`. */
  env(): Record<string, string> | undefined {
    const ca = this.options.ca.info()
    if (this.listening === undefined || !ca) return undefined
    const address = `http://${USER}:${this.options.password()}@127.0.0.1:${this.listening}`
    const none = 'localhost,127.0.0.1,::1'
    return {
      HTTP_PROXY: address, HTTPS_PROXY: address, NO_PROXY: none, http_proxy: address, https_proxy: address, no_proxy: none,
      // Without the first, Node goes past the proxy and says nothing.
      NODE_USE_ENV_PROXY: '1', NODE_EXTRA_CA_CERTS: ca.certificatePath, DENO_CERT: ca.certificatePath,
      SSL_CERT_FILE: ca.bundlePath, REQUESTS_CA_BUNDLE: ca.bundlePath, CURL_CA_BUNDLE: ca.bundlePath, GIT_SSL_CAINFO: ca.bundlePath,
      // Git would save the password of the proxy with its own, such as in the keychain of a Mac. An empty helper means none.
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `credential.http://127.0.0.1:${this.listening}.helper`, GIT_CONFIG_VALUE_0: '',
    }
  }

  browserFlags(): string | undefined {
    const hash = this.options.ca.leafKeyHash()
    return this.listening === undefined || !hash ? undefined : `--proxy-server=http://127.0.0.1:${this.listening} --ignore-certificate-errors-spki-list=${hash}`
  }

  /**
   * Port 0 takes the last one again, or `earlier` after a restart, and any other if that is not free. One that runs on
   * another port moves, but only once the new port works.
   */
  start(port: number, earlier = 0): Promise<void> {
    return this.queue(async () => {
      if (this.listening !== undefined && (port === 0 || port === this.listening)) return
      const wanted = port === 0 ? this.last || earlier : port
      let opened
      try { opened = await this.open(wanted) } catch (error) {
        if (port !== 0 || wanted === 0) throw error
        opened = await this.open(0)
      }
      const ended = this.close()
      this.server = opened.server
      this.inner = opened.inner
      this.listening = this.last = (opened.server.address() as AddressInfo).port
      await ended
    })
  }

  private async open(port: number): Promise<{ server: http.Server; inner: http.Server }> {
    const inner = http.createServer((request, response) => {
      const target = this.tunnels.get(request.socket)
      if (target) this.take(request, response, target, request.url ?? '/')
      else response.destroy()
    })
    const server = http.createServer((request, response) => { this.plain(request, response) })
    for (const each of [inner, server]) each.on('clientError', (_, socket) => { socket.destroy() })
    server.on('connection', (socket: Socket) => {
      if (this.sockets.size >= (this.options.maxConnections ?? 1_000)) socket.destroy()
      else this.track(socket)
    })
    server.on('connect', (request: IncomingMessage, socket: Socket, head: Buffer) => {
      socket.on('error', () => { socket.destroy() })
      try { this.connect(request, socket, head) } catch { socket.destroy() }
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        resolve()
      })
    })
    return { server, inner }
  }

  stop(): Promise<void> {
    return this.queue(async () => {
      const closed = this.close()
      // Nothing new comes in after `close()` began.
      this.options.log.originals.clear()
      await closed
    })
  }

  private async close(): Promise<void> {
    const servers = [this.server, this.inner]
    this.server = this.inner = this.listening = undefined
    for (const socket of this.sockets) socket.destroy()
    await Promise.all(servers.map(server => server && new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
  }

  private queue(run: () => Promise<void>): Promise<void> {
    const result = this.work.then(run)
    this.work = result.catch(() => {})
    return result
  }

  private track(socket: Socket): void {
    this.sockets.add(socket)
    socket.on('error', () => { socket.destroy() })
    socket.once('close', () => { this.sockets.delete(socket) })
  }

  private admits(request: IncomingMessage): boolean {
    const [, given = ''] = /^Basic +([\w+/=-]+)$/iu.exec(request.headers['proxy-authorization'] ?? '') ?? []
    // As hashes, which have the same length and take the same time to compare.
    return timingSafeEqual(digest(given), digest(Buffer.from(`${USER}:${this.options.password()}`).toString('base64')))
  }

  /** It would connect to itself again and again. */
  private isSelf({ host, port }: Target): boolean {
    return port === this.listening && (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '::' || host === '0.0.0.0' || host.startsWith('127.') || host.startsWith('::ffff:'))
  }

  /** `http://`, where the program sends the whole address. A web page cannot do that, so it gets no further than here. */
  private plain(request: IncomingMessage, response: ServerResponse): void {
    const refuse = (status: number, text: string, more = {}): void => { response.writeHead(status, { 'content-type': 'text/plain', connection: 'close', ...more }).end(`${text}\n`) }
    const url = /^http:\/\//iu.test(request.url ?? '') ? URL.parse(request.url!) : null
    if (!url) {
      refuse(400, 'This is the proxy of SSL inspection in bundsh. It expects a whole http:// address.')
      return
    }
    if (!this.admits(request)) {
      refuse(407, 'SSL inspection of bundsh needs its password. Set the variables from its page again.', { 'proxy-authenticate': CHALLENGE })
      return
    }
    const target = { secure: false, host: bare(url.hostname), port: Number(url.port) || 80 }
    if (this.isSelf(target)) refuse(403, 'This address is the proxy itself.')
    else this.take(request, response, target, `${url.pathname}${url.search}`)
  }

  private connect(request: IncomingMessage, socket: Socket, head: Buffer): void {
    if (!this.admits(request)) {
      socket.end(NOT_ADMITTED)
      return
    }
    const url = URL.parse(`http://${request.url ?? ''}`)
    // `URL` leaves out port 80, which is the one of `http`.
    const port = Number(url?.port) || (/:80$/u.test(request.url ?? '') ? 80 : 443)
    const target = { secure: true, host: bare(url?.hostname ?? ''), port }
    if (!url || !target.host) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
    else if (this.isSelf(target)) socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    else if (matchesHost(target.host, this.options.passthrough())) this.passOn(target, socket, head)
    else this.tunnel(target, socket, head)
  }

  private passOn({ host, port }: Target, socket: Socket, head: Buffer): void {
    const { log } = this.options
    const exchange = log.open({ protocol: 'https', host, port, passthrough: true })
    const server = net.connect({ host, port })
    let open = false
    this.track(server)
    server.setTimeout(this.options.connectMs ?? 30_000, () => { server.destroy(Object.assign(new Error('Too slow'), { code: 'ETIMEDOUT' })) })
    server.once('connect', () => {
      open = true
      server.setTimeout(0)
      if (server.remoteAddress) log.update(exchange, { address: server.remoteAddress })
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      server.write(head)
      exchange.sent += head.length
      socket.on('data', (chunk) => { exchange.sent += chunk.length })
      server.on('data', (chunk) => { exchange.received += chunk.length })
      socket.pipe(server).pipe(socket)
    })
    server.on('error', (error) => {
      log.update(exchange, { state: 'failed', error: codeOf(error) })
      // Later, it would be taken for a part of what the server sent.
      if (!open && !socket.destroyed) socket.end(NOBODY)
    })
    server.once('close', () => {
      log.update(exchange, { state: 'done' })
      // What was written last must still arrive.
      if (!socket.writableEnded) socket.end()
    })
    // Not only when it finished asking. A server that goes on sending would otherwise do so for ever, to nobody.
    socket.once('close', () => {
      log.update(exchange, { state: 'done' })
      server.destroySoon()
    })
  }

  /** Node asks for a tunnel for `http://` as well, so only the first byte tells whether what follows is encrypted. */
  private tunnel(target: Target, socket: Socket, head: Buffer): void {
    const timer = setTimeout(() => { socket.destroy() }, this.options.connectMs ?? 30_000)
    socket.once('close', () => { clearTimeout(timer) })
    const begin = (first: Buffer): void => {
      clearTimeout(timer)
      socket.pause()
      socket.unshift(first)
      try {
        if (first[0] === TLS_HANDSHAKE) this.openUp(target, socket)
        else {
          this.tunnels.set(socket, { ...target, secure: false })
          this.inner?.emit('connection', socket)
          socket.resume()
        }
      } catch { socket.destroy() }
    }
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head.length > 0) begin(head)
    else socket.once('data', begin)
  }

  private openUp(target: Target, socket: Socket): void {
    const { ca, log } = this.options
    const failed = (error: string, rejected = false): void => {
      log.update(log.open({ protocol: 'https', host: target.host, port: target.port, ...rejected && { rejected } }), { state: 'failed', error })
      socket.destroy()
    }
    let context
    try { context = ca.issue(target.host).context } catch (error) {
      failed(codeOf(error))
      return
    }
    const tunnel: Target = { ...target }
    const secure = new TLSSocket(socket, {
      isServer: true, secureContext: context, ALPNProtocols: ['http/1.1'],
      SNICallback: (name, answer) => {
        try {
          if (name) tunnel.sni = bare(name)
          answer(null, ca.issue(name || target.host).context)
        } catch (error) { answer(error as Error) }
      },
    })
    let ready = false
    const timer = setTimeout(() => { secure.destroy() }, this.options.connectMs ?? 30_000)
    secure.once('secure', () => {
      ready = true
      clearTimeout(timer)
    })
    secure.once('close', () => { clearTimeout(timer) })
    secure.on('error', () => {
      // Programs that do not trust our certificate end the connection here.
      if (!ready) failed('CERTIFICATE_REJECTED', true)
      ready = true
      secure.destroy()
    })
    this.track(secure)
    this.tunnels.set(secure, tunnel)
    this.inner?.emit('connection', secure)
  }

  private take(request: IncomingMessage, response: ServerResponse, target: Target, path: string): void {
    const { host, port, secure, sni } = target
    const { log } = this.options
    const method = request.method ?? 'GET'
    const exchange = log.open({ protocol: secure ? 'https' : 'http', method, host, port, ...sni && { tls: { sni } } })
    request.on('error', () => {})
    response.on('error', () => {})
    // Our own password is no part of what the program sends to the server.
    const headers = pairs(request.rawHeaders).filter(([name]) => name.toLowerCase() !== 'proxy-authorization')
    this.exchange(request, response, target, exchange, { method, path, headers, body: Buffer.alloc(0), whole: false })
      .catch((error: unknown) => { this.fail(exchange, response, codeOf(error)) })
  }

  /** Tells the program, too, unless it already has a part of the answer. */
  private fail(exchange: Exchange, response: ServerResponse | undefined, error: string, status = 502, text = `The server cannot be reached: ${error}`): void {
    // It has its answer, whole or not. Closing the connection now could cut that off.
    if (exchange.state !== 'open') return
    this.options.log.update(exchange, { state: 'failed', error })
    if (!response) return
    if (response.headersSent) response.destroy()
    // The rest of what the program sends would be taken for the next request.
    else if (!response.destroyed) response.writeHead(status, { 'content-type': 'text/plain', connection: 'close' }).end(`${text}\n`)
  }

  private urlOf({ secure }: Target, exchange: Exchange, path: string): string {
    return `${secure ? 'https' : 'http'}://${targetOf(exchange)}${path}`
  }

  /** What was inside a request that no server gets, so that the user can still look. It does not count as sent. */
  private keep(exchange: Exchange, target: Target, request: Outgoing): void {
    const { captures } = this.options.log
    captures.start(exchange.id, exchange.at, request.method, this.urlOf(target, exchange, request.path), request.headers)
    captures.add(exchange.id, 'sent', request.body)
    this.remember(exchange, target, request)
  }

  private remember({ id, at }: Exchange, target: Target, request: Outgoing): void {
    // One that ends after the proxy stopped would stay.
    if (this.listening !== undefined) this.options.log.originals.start(id, at, target, request)
  }

  /** What the user gets to change before sending it again. Undefined when it is not kept, or not all of it. */
  form(id: number, at: number): Paused | undefined {
    const original = this.options.log.originals.get(id, at)
    return original && show({ id, at, protocol: original.target.secure ? 'https' : 'http', host: original.target.host, port: original.target.port }, original.request)
  }

  /** Sends one again, once, with its real keys. It throws when the changes cannot be sent. It gives the number of the new one. */
  repeat(id: number, at: number, edit: Edit): number | undefined {
    const { log } = this.options
    const original = log.originals.get(id, at)
    const shown = this.form(id, at)
    if (!original || !shown || this.listening === undefined) return undefined
    const { target } = original
    const request = apply(edit, original.request, shown)
    // The proxy can listen on another port by now.
    if (this.isSelf(target)) throw new Error('This address is the proxy itself.')
    const { host, port, protocol } = shown
    const exchange = log.open({ protocol, method: request.method, host, port, repeated: true, ...target.sni && { tls: { sni: target.sni } } })
    try {
      log.describe(exchange, request.path, request.headers)
      this.send(target, exchange, request)
    } catch (error) { this.fail(exchange, undefined, codeOf(error)) }
    return exchange.id
  }

  private async exchange(source: IncomingMessage, response: ServerResponse, target: Target, exchange: Exchange, sent: Outgoing): Promise<void> {
    const { intercept, log } = this.options
    log.describe(exchange, sent.path, sent.headers)
    const gone = new AbortController()
    response.once('close', () => { if (!response.writableFinished) gone.abort() })
    let request = sent
    if (intercept.wants(target.host)) {
      const start = await startOf(source, gone.signal)
      if (!start) {
        this.fail(exchange, response, 'ABORTED')
        return
      }
      log.update(exchange, { intercept: 'paused' })
      const decision = await intercept.hold(exchange, { ...sent, ...start }, gone.signal)
      if (decision.action !== 'forward') this.keep(exchange, target, { ...sent, ...start })
      if (decision.action === 'gone') this.fail(exchange, response, 'ABORTED')
      else if (decision.action === 'full') this.fail(exchange, response, 'TOO_MANY_PAUSED', 503, 'Too many requests are paused in SSL inspection of bundsh.')
      else if (decision.action === 'drop') {
        log.update(exchange, { intercept: 'dropped' })
        this.fail(exchange, response, 'DROPPED', 403, 'Dropped in SSL inspection of bundsh.')
      }
      if (decision.action !== 'forward') return
      request = decision.value
      log.update(exchange, { method: request.method, intercept: decision.changed ? 'changed' : 'forwarded' })
      log.describe(exchange, request.path, request.headers)
    }
    this.send(target, exchange, request, { source, response, gone: gone.signal })
  }

  private send(target: Target, exchange: Exchange, request: Outgoing, program?: Program): void {
    const { log, serverCa } = this.options
    const { method, path, headers: rows, body, whole } = request
    const { source, response } = program ?? {}
    const { secure, host, port, sni } = target
    const { id, at } = exchange
    log.captures.start(id, at, method, this.urlOf(target, exchange, path), rows)
    this.remember(exchange, target, request)
    const headers = outgoing(rows)
    const names = new Map(Object.keys(headers).map(name => [name.toLowerCase(), name]))
    if (!names.has('host')) headers.host = targetOf(exchange)
    if (whole) {
      const length = names.get('content-length')
      if (length !== undefined) delete headers[length]
      if (length !== undefined || body.length > 0) headers['content-length'] = String(body.length)
    } else if (source && !names.has('content-length') && (source.headers['transfer-encoding'] ?? source.headers['content-length']) !== undefined) {
      // Bun does this by itself only for methods that usually have a body. Without it, the server takes the body for the next request.
      headers['transfer-encoding'] = 'chunked'
    }
    const name = sni ?? host
    // Its own connection each time, so that nothing of one program gets to another.
    const options = { host, port, method, path, headers, agent: false as const, setHost: false }
    // An address has no name to send. It must be empty then, or the certificate would be checked against the `Host` header.
    const server = secure
      ? https.request({ ...options, servername: net.isIP(name) ? '' : name, rejectUnauthorized: true, ...serverCa !== undefined && { ca: serverCa } })
      : http.request(options)
    /** The server left, so that what it sent does not wait any more. */
    const lost = new AbortController()
    const failed = (error: unknown): void => {
      this.fail(exchange, response, codeOf(error))
      server.destroy()
      lost.abort()
    }
    const attempt = <A extends unknown[]>(run: (...args: A) => void) => (...args: A): void => { try { run(...args) } catch (error) { failed(error) } }
    let coming: IncomingMessage | undefined
    // A server can close badly after it sent everything, which may still wait for the user.
    server.on('error', (error) => { if (!coming?.complete) failed(error) })
    // Nobody asked the server for this, and without a listener the request would never end.
    server.on('upgrade', (_, socket) => {
      socket.destroy()
      failed({ code: 'UNEXPECTED_UPGRADE' })
    })
    const leave = (): void => {
      log.update(exchange, { state: 'failed', error: 'ABORTED' })
      server.destroy()
    }
    if (program?.gone.aborted) {
      leave()
      return
    }
    program?.gone.addEventListener('abort', leave, { once: true })
    if (!program) {
      const timer = setTimeout(() => { failed({ code: 'ETIMEDOUT' }) }, this.options.repeatMs ?? 300_000)
      server.once('close', () => { clearTimeout(timer) })
    }
    this.follow(server, exchange, secure ? name : undefined, failed)
    server.on('response', attempt((answer: IncomingMessage) => {
      coming = answer
      answer.on('error', failed)
      answer.once('close', () => { if (!answer.complete) failed({ code: 'ECONNRESET' }) })
      const answered = pairs(answer.rawHeaders)
      log.captures.respond(id, answered)
      log.describe(exchange, path, rows, answered)
      log.update(exchange, { status: answer.statusCode ?? 502 })
      if (program && this.options.intercept.wants(host, 'answer')) {
        this.pauseAnswer(answer, answered, program, exchange, request, lost.signal).catch(failed)
        return
      }
      response?.writeHead(answer.statusCode ?? 502, answer.statusMessage, outgoing(answered))
      // An event stream can start with nothing.
      response?.flushHeaders()
      this.passAnswer(answer, response, exchange)
    }))
    if (body.length > 0) {
      log.add(exchange, 'sent', body)
      server.write(body)
    }
    if (whole || !source) server.end()
    else {
      source.on('data', (chunk: Buffer) => {
        log.add(exchange, 'sent', chunk)
        log.originals.add(id, chunk)
      })
      source.once('end', () => { log.originals.end(id) })
      source.pipe(server)
    }
  }

  /** The answer as it comes, or what is left of it. */
  private passAnswer(answer: IncomingMessage, response: ServerResponse | undefined, exchange: Exchange): void {
    const { log } = this.options
    answer.on('data', (chunk: Buffer) => { log.add(exchange, 'received', chunk) })
    answer.once('end', () => { log.update(exchange, { state: 'done' }) })
    if (response) answer.pipe(response)
  }

  private async pauseAnswer(answer: IncomingMessage, headers: [string, string][], { response, gone }: Program, exchange: Exchange, request: Outgoing, lost: AbortSignal): Promise<void> {
    const { log, intercept, answerMs = 10_000 } = this.options
    const ended = AbortSignal.any([gone, lost])
    // It goes on for as long as the program listens, so there is nothing to wait for.
    const start = exchange.type === 'text/event-stream' ? { body: Buffer.alloc(0), whole: false } : await startOf(answer, ended, answerMs)
    // Whoever ended it has told the other side and the list.
    if (!start) return
    log.update(exchange, { answer: 'paused' })
    const decision = await intercept.holdAnswer(exchange, request, { status: answer.statusCode ?? 502, headers, ...start }, ended)
    if (decision.action === 'gone') return
    if (decision.action !== 'forward') {
      // The program does not get it, but the user can still look.
      log.captures.add(exchange.id, 'received', start.body)
      if (decision.action === 'drop') log.update(exchange, { answer: 'dropped' })
      if (decision.action === 'drop') this.fail(exchange, response, 'DROPPED', 403, 'Dropped in SSL inspection of bundsh.')
      else this.fail(exchange, response, 'TOO_MANY_PAUSED', 503, 'Too many answers are paused in SSL inspection of bundsh.')
      answer.destroy()
      return
    }
    const { value, changed } = decision
    log.update(exchange, { status: value.status, answer: changed ? 'changed' : 'forwarded' })
    if (changed) {
      // The details show what the program gets.
      log.captures.respond(exchange.id, value.headers)
      log.describe(exchange, request.path, request.headers, value.headers)
    }
    response.writeHead(value.status, value.status === answer.statusCode ? answer.statusMessage : http.STATUS_CODES[value.status] ?? '', outgoing(value.headers))
    response.flushHeaders()
    if (value.body.length > 0) {
      log.add(exchange, 'received', value.body)
      response.write(value.body)
    }
    if (!value.whole) {
      this.passAnswer(answer, response, exchange)
      return
    }
    log.update(exchange, { state: 'done' })
    response.end()
  }

  /** What the connection to the server is, and that it does not take for ever. */
  private follow(server: ClientRequest, exchange: Exchange, sni: string | undefined, failed: (error: unknown) => void): void {
    const { log } = this.options
    const timer = setTimeout(() => { failed({ code: 'ETIMEDOUT' }) }, this.options.connectMs ?? 30_000)
    server.once('close', () => { clearTimeout(timer) })
    server.once('socket', (socket) => {
      this.track(socket)
      const ready = (): void => {
        clearTimeout(timer)
        if (socket.remoteAddress) log.update(exchange, { address: socket.remoteAddress })
        if (socket instanceof TLSSocket) log.update(exchange, { tls: tlsOf(socket, sni && !net.isIP(sni) ? sni : undefined) })
      }
      socket.once(sni === undefined ? 'connect' : 'secureConnect', () => { try { ready() } catch { /* It is only shown. */ } })
    })
  }
}
