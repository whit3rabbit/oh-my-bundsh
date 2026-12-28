/**
 * Listens to what Bun reports about the engine's own requests, sockets and child processes. It changes none of them: no
 * function is replaced, and an error in here never reaches the code that made the request.
 */
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { errorMonitor } from 'node:events'
import { isIP, type Socket } from 'node:net'
import type { NetworkEvent } from './shared.ts'
import type { Store } from './store.ts'

export type Owner = Pick<NetworkEvent, 'session' | 'parents'>

interface Child { pid?: number; spawnfile?: string; once(name: 'exit', listener: () => void): unknown }

const ports: Record<string, number> = { 'http:': 80, 'https:': 443 }
const PROGRAM_NAME = 64

/** Only a code. A message can hold the address with its path. */
export function codeOf(error: unknown): string {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  for (const value of [code, name]) if (typeof value === 'string' && /^\w{1,64}$/u.test(value)) return value
  return 'unknown'
}

/** A host as people write it: without the brackets of an IPv6 address. */
export const bare = (host: string): string => host.replace(/^\[|\]$/gu, '').slice(0, 253).toLowerCase()

/** Without control characters, which a program can have in its name. */
export const programName = (path: string): string => (path.split('/').at(-1) ?? '').replaceAll(/\p{C}/gu, '').slice(0, PROGRAM_NAME)

export function observe(store: Store, owner: () => Owner, spawned: (pid: number, owner: Owner, child: Child) => void, failed: (error: unknown) => void): () => void {
  /** The engine's requests that run, by the object that Bun passes to every event of one. */
  const requests = new WeakMap<object, NetworkEvent>()
  /** Those without an answer yet, by host and port, because the events of a connection do not say which request it is for. */
  const waiting = new Map<string, NetworkEvent[]>()

  const keyOf = (host: string, port: number | undefined): string => `${bare(host)} ${port}`
  const stopWaiting = (event: NetworkEvent): void => {
    const key = keyOf(event.host ?? '', event.port)
    const rest = waiting.get(key)?.filter(other => other !== event) ?? []
    if (rest.length > 0) waiting.set(key, rest)
    else waiting.delete(key)
  }
  const eventOf = ({ request }: { request: object }): NetworkEvent | undefined => requests.get(request)

  const handlers: Record<string, (message: any) => void> = {
    'undici:request:create': ({ request }: { request: { origin: unknown } }) => {
      const { protocol, hostname, port } = new URL(String(request.origin))
      const event = store.open({
        ...owner(), source: 'engine', protocol: protocol === 'https:' ? 'https' : 'http', host: bare(hostname), port: Number(port) || ports[protocol],
      })
      requests.set(request, event)
      const key = keyOf(event.host!, event.port)
      waiting.set(key, [...waiting.get(key) ?? [], event])
    },
    'undici:client:connected': ({ connectParams, socket }: { connectParams: { hostname: string; port: string; protocol: string }; socket?: Socket }) => {
      const address = socket?.remoteAddress
      const event = waiting.get(keyOf(connectParams.hostname, Number(connectParams.port) || ports[connectParams.protocol]))?.find(({ address: known }) => known === undefined)
      if (event && address) store.update(event, { address, ...isIP(event.host!) ? {} : { addresses: [address] } })
    },
    'undici:request:headers': (message: { request: object; response: { statusCode: number } }) => {
      const event = eventOf(message)
      if (!event) return
      stopWaiting(event)
      store.update(event, { status: message.response.statusCode })
    },
    'undici:request:trailers': (message) => {
      const event = eventOf(message)
      if (event) store.update(event, { state: 'done' })
    },
    'undici:request:error': (message) => {
      const event = eventOf(message)
      if (!event) return
      stopWaiting(event)
      // Someone who has an answer and stops reading it did not fail.
      const error = codeOf(message.error)
      store.update(event, event.status !== undefined && error === 'AbortError' ? { state: 'done' } : { state: 'failed', error })
    },
    // What does not go through `fetch`: `node:net`, `node:tls` and `node:http`.
    'net.client.socket': ({ socket }: { socket: Socket }) => {
      const who = owner()
      const addresses: string[] = []
      let host: string | undefined
      let event: NetworkEvent | undefined
      // A socket with a path has neither, and is not on the network.
      const begin = (address: string | undefined, port: number | undefined): NetworkEvent => event ??= store.open({
        ...who, source: 'engine', protocol: 'tcp', ...host && { host }, ...addresses.length > 0 && { addresses }, ...address && { address }, ...port && { port },
      })
      const guard = <A extends unknown[]>(run: (...args: A) => void) => (...args: A): void => { try { run(...args) } catch (error) { failed(error) } }
      socket.on('lookup', guard((_error: unknown, address: unknown, _family: unknown, name: unknown) => {
        if (typeof name === 'string' && !isIP(name)) host = bare(name)
        if (typeof address === 'string' && address !== host && !addresses.includes(address)) addresses.push(address)
      }))
      socket.on('connect', guard(() => { if (socket.remoteAddress) begin(socket.remoteAddress, socket.remotePort) }))
      // A plain `error` listener would hide an error that nobody handles.
      socket.on(errorMonitor, guard((error: Error & { port?: number; address?: string; errors?: { port?: number; address?: string }[] }) => {
        const { port, address } = error.errors?.[0] ?? error
        if (!event && !host && !port) return
        store.update(begin(port ? address : undefined, port), { state: 'failed', error: codeOf(error) })
      }))
      socket.on('close', guard(() => { if (event) store.update(event, { state: 'done' }) }))
    },
    'tracing:child_process.spawn:end': ({ process: child }: { process?: Child }) => {
      if (child?.pid !== undefined) spawned(child.pid, owner(), child)
    },
  }

  const stops = Object.entries(handlers).map(([channel, handle]) => {
    // What a listener throws, Node reports as an uncaught exception, which would end the engine.
    const listener = (message: unknown): void => { try { handle(message) } catch (error) { failed(error) } }
    subscribe(channel, listener)
    return () => { unsubscribe(channel, listener) }
  })
  return () => { for (const stop of stops) stop() }
}
