/**
 * Listens to what Bun reports about the engine's own requests and sockets. It changes none of them: no function is
 * replaced, and an error in here never reaches the code that made the request.
 */
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { errorMonitor } from 'node:events'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { isIP, type Socket } from 'node:net'
import type { TLSSocket } from 'node:tls'
import { type Captures, pairs } from './capture.ts'
import type { NetworkEvent, TlsInfo } from './shared.ts'
import type { Store } from './store.ts'

export type Owner = Pick<NetworkEvent, 'session' | 'parents'>
/** The two ends of a connection, by which the system's list knows it too. */
export type Ends = { address: string; port: number; localPort: number }

interface FetchRequest { origin: unknown; method: string; path: string; headers: unknown }

const ports: Record<string, number> = { 'http:': 80, 'https:': 443 }
const MAX_ADDRESSES = 2_000

/** Only a code. A message can hold the address with its path. */
export function codeOf(error: unknown): string {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  for (const value of [code, name]) if (typeof value === 'string' && /^\w{1,64}$/u.test(value)) return value
  return 'unknown'
}

/** A host as people write it: without the brackets of an IPv6 address. */
export const bare = (host: string): string => host.replace(/^\[|\]$/gu, '').slice(0, 253).toLowerCase()

/** Extracts public TLS session metadata from a connected TLS socket. */
export function tlsInfoOf(socket: TLSSocket, host?: string): TlsInfo {
  const version = socket.getProtocol() ?? undefined
  const rawCipher = socket.getCipher()?.name
  const cipher = typeof rawCipher === 'string' && rawCipher.length > 0 ? rawCipher : undefined
  const alpn = typeof socket.alpnProtocol === 'string' && socket.alpnProtocol.length > 0 ? socket.alpnProtocol : undefined
  const peer = socket.getPeerCertificate(false)
  const issuer = peer?.issuer?.CN ?? peer?.issuer?.O
  const validTo = typeof peer?.valid_to === 'string' ? peer.valid_to : undefined
  const servername = (socket as TLSSocket & { servername?: string }).servername || host
  return {
    ...version && { version },
    ...cipher && { cipher },
    // An address is never sent as a server name.
    ...servername && !isIP(servername) && { sni: servername },
    ...alpn && { alpn },
    ...typeof issuer === 'string' && issuer.length > 0 && { issuer },
    ...validTo && { validTo },
  }
}

/** Safely parse a `node:http` / `node:https` request target URL, handling IPv6 and missing headers. */
function parseRequestUrl(request: ClientRequest): URL | undefined {
  const protocol = request.protocol === 'https:' || request.protocol === 'http:' ? request.protocol : 'http:'
  const rawHeader = request.getHeader('host')
  const rawHost = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader ?? request.host
  if (typeof rawHost !== 'string' || rawHost.length === 0) return undefined
  // Bracket unbracketed IPv6 literals (more than one colon without brackets).
  const host = !rawHost.startsWith('[') && rawHost.indexOf(':') !== rawHost.lastIndexOf(':') ? `[${rawHost}]` : rawHost
  try {
    return new URL(`${protocol}//${host}`)
  } catch {
    return undefined
  }
}

/** What a socket learned before anyone knew what it is for. */
interface Tracked { host?: string; addresses: string[]; event?: NetworkEvent; http?: boolean }

export function observe(
  store: Store,
  captures: Captures,
  owner: () => Owner,
  connected: (ends: Ends) => void,
  failed: (error: unknown) => void,
): () => void {
  /** The requests that run, by the object that Bun passes to every event of one. */
  const requests = new WeakMap<object, NetworkEvent>()
  /** Those without an answer yet, by host and port, because the events of a connection do not say which request it is for. */
  const waiting = new Map<string, NetworkEvent[]>()
  /** Last resolved remote IP seen for a `(host, port)`, used to backfill pooled keep-alive requests. */
  const lastAddress = new Map<string, string>()
  const sockets = new WeakMap<object, Tracked>()

  const guard = <A extends unknown[]>(run: (...args: A) => void) => (...args: A): void => { try { run(...args) } catch (error) { failed(error) } }
  const tell = ({ remoteAddress, remotePort, localPort }: Socket): void => {
    if (remoteAddress && remotePort && localPort) connected({ address: remoteAddress, port: remotePort, localPort })
  }
  const keyOf = (host: string, port: number | undefined): string => `${bare(host)} ${port}`
  const rememberAddress = (key: string, address: string): void => {
    lastAddress.delete(key)
    lastAddress.set(key, address)
    if (lastAddress.size > MAX_ADDRESSES) lastAddress.delete(lastAddress.keys().next().value!)
  }
  const stopWaiting = (event: NetworkEvent): void => {
    const key = keyOf(event.host ?? '', event.port)
    const rest = waiting.get(key)?.filter(other => other !== event) ?? []
    if (rest.length > 0) waiting.set(key, rest)
    else waiting.delete(key)
  }
  /** Told with the next change, not for each part: an answer can have thousands. */
  const count = (event: NetworkEvent, side: 'sent' | 'received', chunk: string | Uint8Array): void => {
    event[side] = (event[side] ?? 0) + (typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength)
    captures.add(event.id, side, chunk)
  }
  const eventOf = ({ request }: { request: object }): NetworkEvent | undefined => requests.get(request)
  const end = (event: NetworkEvent, reason: unknown): void => {
    // Someone who has an answer and stops reading it did not fail.
    const error = codeOf(reason)
    store.update(event, event.status !== undefined && error === 'AbortError' ? { state: 'done' } : { state: 'failed', error })
  }

  const handlers: Record<string, (message: any) => void> = {
    'undici:request:create': ({ request }: { request: FetchRequest }) => {
      const { protocol, hostname, port, origin } = new URL(String(request.origin))
      const event = store.open({
        ...owner(), protocol: protocol === 'https:' ? 'https' : 'http', method: request.method, host: bare(hostname), port: Number(port) || ports[protocol], sent: 0, received: 0,
      })
      requests.set(request, event)
      const key = keyOf(event.host!, event.port)
      waiting.set(key, [...waiting.get(key) ?? [], event])
      captures.start(event.id, event.at, request.method, `${origin}${request.path}`, pairs(request.headers))
    },
    'undici:client:connected': ({ connectParams, socket }: { connectParams: { hostname: string; port: string; protocol: string }; socket?: Socket }) => {
      if (socket) tell(socket)
      const address = socket?.remoteAddress
      const key = keyOf(connectParams.hostname, Number(connectParams.port) || ports[connectParams.protocol])
      if (address) rememberAddress(key, address)
      const event = waiting.get(key)?.find(({ address: known }) => known === undefined)
      if (event && address) store.update(event, { address, ...isIP(event.host!) ? {} : { addresses: [address] } })
    },
    'undici:request:bodyChunkSent': (message: { request: object; chunk: string | Uint8Array }) => {
      const event = eventOf(message)
      if (event) count(event, 'sent', message.chunk)
    },
    'undici:request:headers': (message: { request: object; response: { statusCode: number; headers: unknown } }) => {
      const event = eventOf(message)
      if (!event) return
      stopWaiting(event)
      captures.respond(event.id, pairs(message.response.headers))
      const cached = event.address === undefined ? lastAddress.get(keyOf(event.host ?? '', event.port)) : undefined
      store.update(event, { status: message.response.statusCode, ...cached !== undefined && { address: cached } })
    },
    'undici:request:bodyChunkReceived': (message: { request: object; chunk: Uint8Array }) => {
      const event = eventOf(message)
      if (event) count(event, 'received', message.chunk)
    },
    'undici:request:trailers': (message) => {
      const event = eventOf(message)
      if (!event) return
      stopWaiting(event)
      store.update(event, { state: 'done' })
    },
    'undici:request:error': (message) => {
      const event = eventOf(message)
      if (!event) return
      stopWaiting(event)
      end(event, message.error)
    },

    // `node:http` and `node:https`. Bun does not report their content, and reading it here would take it from its reader.
    'http.client.request.start': ({ request }: { request: ClientRequest }) => {
      if ((request as ClientRequest & { socketPath?: string }).socketPath) return
      const url = parseRequestUrl(request)
      if (!url) return
      const secure = url.protocol === 'https:'
      const event = store.open({
        ...owner(), protocol: secure ? 'https' : 'http', method: request.method, host: bare(url.hostname), port: Number(url.port) || ports[url.protocol],
      })
      requests.set(request, event)
      captures.start(event.id, event.at, request.method, `${url.origin}${request.path}`, Object.entries(request.getHeaders()).map(([name, value]) => [name, String(value)]), false)
      const join = (socket: Socket): void => {
        const known = sockets.get(socket)
        if (known) {
          known.http = true
          // Reassign on keep-alive reuse so a later request doesn't stay bound to the first one.
          known.event = event
        }
        const address = socket.remoteAddress
        // One that is used again needed no lookup.
        if (address) store.update(event, { address })
        if ('encrypted' in socket && (socket as TLSSocket).encrypted) {
          const tlsSocket = socket as TLSSocket
          if (tlsSocket.authorized && tlsSocket.getCipher()?.name) {
            store.update(event, { tls: tlsInfoOf(tlsSocket, event.host) })
          } else {
            tlsSocket.once('secureConnect', guard(() => {
              store.update(event, { tls: tlsInfoOf(tlsSocket, event.host) })
            }))
          }
        }
      }
      if (request.socket) join(request.socket)
      else request.once('socket', guard(join))
      request.once(errorMonitor, guard((error: unknown) => { end(event, error) }))
      request.once('close', guard(() => { store.update(event, { state: 'done' }) }))
    },
    'http.client.response.finish': (message: { request: ClientRequest; response: IncomingMessage }) => {
      const event = eventOf(message)
      if (!event) return
      captures.respond(event.id, pairs(message.response.rawHeaders))
      store.update(event, { status: message.response.statusCode })
    },

    // What is neither: `node:net` and `node:tls`.
    'net.client.socket': ({ socket }: { socket: Socket }) => {
      const who = owner()
      const known: Tracked = { addresses: [] }
      sockets.set(socket, known)
      // A socket with a path has neither, and is not on the network.
      const begin = (address: string | undefined, port: number | undefined): NetworkEvent => {
        const { host, addresses } = known
        const found = { ...addresses.length > 0 && { addresses }, ...address && { address } }
        if (known.event) store.update(known.event, found)
        return known.event ??= store.open({ ...who, protocol: 'tcp', ...host && { host }, ...found, ...port && { port } })
      }
      socket.on('lookup', guard((_error: unknown, address: unknown, _family: unknown, name: unknown) => {
        if (typeof name === 'string' && !isIP(name)) known.host = bare(name)
        if (typeof address === 'string' && address !== known.host && !known.addresses.includes(address)) known.addresses.push(address)
      }))
      socket.on('connect', guard(() => {
        tell(socket)
        if (!socket.remoteAddress) return
        if (known.http) {
          if (known.event) store.update(known.event, { address: socket.remoteAddress, ...known.addresses.length > 0 && { addresses: known.addresses } })
        } else {
          begin(socket.remoteAddress, socket.remotePort)
        }
      }))
      if ('encrypted' in socket && (socket as TLSSocket).encrypted) {
        const tlsSocket = socket as TLSSocket
        tlsSocket.on('secureConnect', guard(() => {
          if (known.event) store.update(known.event, { tls: tlsInfoOf(tlsSocket, known.host) })
        }))
      }
      // A plain `error` listener would hide an error that nobody handles.
      socket.on(errorMonitor, guard((error: Error & { port?: number; address?: string; errors?: { port?: number; address?: string }[] }) => {
        const { port, address } = error.errors?.[0] ?? error
        if (!known.event && !known.host && !port) return
        store.update(begin(port ? address : undefined, port), { state: 'failed', error: codeOf(error) })
      }))
      socket.on('close', guard(() => { if (known.event) store.update(known.event, { state: 'done' }) }))
    },
  }

  const stops = Object.entries(handlers).map(([channel, handle]) => {
    // What a listener throws, Node reports as an uncaught exception, which would end the engine.
    const listener = guard(handle)
    subscribe(channel, listener)
    return () => { unsubscribe(channel, listener) }
  })
  return () => { for (const stop of stops) stop() }
}
