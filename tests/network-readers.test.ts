/** CI runs this file on macOS and Windows too, without the engine or any package, so it must import neither. */
import { expect, test } from 'bun:test'
import { createSocket } from 'node:dgram'
import { parseProcesses, parseSocket } from '../packages/network/src/mac.ts'
import { Processes } from '../packages/network/src/processes.ts'
import { outgoing, reader, type Connection } from '../packages/network/src/sockets.ts'
import { arrange, parseName, parseTcp } from '../packages/network/src/windows.ts'

const system = reader()!

async function until<T>(find: () => Promise<T | undefined>): Promise<T> {
  for (const deadline = Date.now() + 15_000; Date.now() < deadline; await Bun.sleep(50)) {
    const found = await find()
    if (found) return found
  }
  throw new Error('It did not happen in time')
}

/** A program that runs `code`, says when it is ready, and waits. */
async function program(code: string): Promise<Bun.Subprocess<'ignore', 'pipe', 'inherit'>> {
  const child = Bun.spawn([process.execPath, '-e', `${code}; setInterval(() => {}, 1_000)`], { stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' })
  await child.stdout.getReader().read()
  return child
}

test('this system can be read', () => { expect(system).toBeDefined() })

test('a program is listed with its parent, name and start', async () => {
  const before = Date.now()
  const child = await program('console.log(1)')
  try {
    const table = await system.processes()
    const found = table.get(child.pid)!
    expect(found).toMatchObject({ parent: process.pid, name: expect.stringMatching(/^bun/u) })
    expect(Math.abs(found.start - before)).toBeLessThan(5_000)
    expect(table.get(process.pid)!.start).toBeLessThanOrEqual(found.start)
    const processes = new Processes(process.pid)
    processes.started(child.pid, { session: 'a' })
    expect(processes.owned(table).get(child.pid)).toEqual({ session: 'a' })
  } finally {
    child.kill()
    await child.exited
  }
  expect(await until(async () => !(await system.processes()).has(child.pid) || undefined)).toBe(true)
})

test.each([['127.0.0.1', '127.0.0.1'], ['::1', '::1'], ['::', '127.0.0.1']])('a connection to %s is seen until it ends, for the side that made it', async (hostname, address) => {
  const server = Bun.listen({ hostname, port: 0, socket: { data() {} } })
  const child = await program(`await Bun.connect({ hostname: '${address}', port: ${server.port}, socket: { data() {}, open() { console.log(1) } } })`)
  const seen = async (): Promise<Connection[]> => (await system.connections([process.pid, child.pid])).filter(({ port, localPort }) => port === server.port || localPort === server.port)
  try {
    expect(await seen()).toEqual([{ pid: child.pid, protocol: 'tcp', address, port: server.port, localPort: expect.any(Number) }])
    expect(await system.connections([])).toEqual([])
  } finally {
    child.kill()
    await child.exited
  }
  expect(await until(async () => (await seen()).length === 0 || undefined)).toBe(true)
  server.stop(true)
})

// Windows does not say who the other side is.
test.skipIf(process.platform === 'win32')('UDP is seen too', async () => {
  const socket = createSocket('udp4')
  await new Promise<void>((resolve) => { socket.connect(5_353, '127.0.0.1', resolve) })
  expect(await system.connections([process.pid])).toContainEqual({ pid: process.pid, protocol: 'udp', address: '127.0.0.1', port: 5_353, localPort: socket.address().port })
  socket.close()
})

test('many programs and sockets, again and again, do no harm', async () => {
  const pids = [...(await system.processes()).keys()]
  for (let round = 0; round < 50; round++) await system.connections(round % 2 ? pids : [...pids, 2 ** 30])
})

test('macOS: what does not fit is left out', () => {
  expect(parseProcesses(new Uint8Array(647)).size).toBe(0)
  const bytes = new Uint8Array(792)
  expect(parseSocket(bytes)).toBeUndefined()
  const view = new DataView(bytes.buffer)
  view.setInt32(180, 6, true)
  view.setInt32(256, 2, true)
  view.setInt32(344, 4, true)
  bytes[288] = 2
  bytes.set([0xfe, 0x80, 0, 19, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 296)
  view.setUint16(264, 443)
  view.setUint16(268, 50_000)
  expect(parseSocket(bytes)).toEqual({ protocol: 'tcp', address: 'fe80::1', port: 443, localPort: 50_000, listens: false })
})

test('Windows: rows are read, and never past the end', () => {
  const four = new Uint8Array(4 + 24)
  const view = new DataView(four.buffer)
  // It says there are more than it holds.
  view.setUint32(0, 9, true)
  view.setUint32(4, 5, true)
  view.setUint16(12, 50_000)
  four.set([10, 0, 0, 2], 16)
  view.setUint16(20, 443)
  view.setUint32(24, 77, true)
  expect(parseTcp(four, false)).toEqual([{ pid: 77, protocol: 'tcp', address: '10.0.0.2', port: 443, localPort: 50_000, listens: false }])

  const six = new Uint8Array(4 + 56)
  const wide = new DataView(six.buffer)
  wide.setUint32(0, 1, true)
  wide.setUint16(24, 50_000)
  six.set([0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 28)
  wide.setUint16(48, 443)
  wide.setUint32(52, 2, true)
  wide.setUint32(56, 77, true)
  expect(parseTcp(six, true)).toEqual([{ pid: 77, protocol: 'tcp', address: '2001:db8::1', port: 443, localPort: 50_000, listens: true }])

  const entry = new Uint8Array(568)
  entry.set(new Uint8Array(Uint16Array.from('Git.EXE', letter => letter.charCodeAt(0)).buffer), 44)
  expect(parseName(entry)).toBe('Git')
})

test('Windows: a number that was given out again makes no family', () => {
  const now = Date.now()
  const at = (pid: number, parent: number, start: number) => ({ pid, parent, start, name: 'x' })
  const processes = new Processes(10)
  processes.started(20, { session: 'a' })
  processes.started(30, { session: 'b' })
  processes.ended(30)
  const table = arrange([
    at(10, 1, now - 9_000), at(20, 10, now), at(21, 20, now + 10),
    // Older than what has its parent's number now.
    at(50, 20, now - 60_000),
    // Its parent ended, and was ours. The next one's ended long before ours had that number.
    at(31, 30, now + 10), at(51, 30, now - 60_000),
    // Windows does not say when these started.
    at(52, 20, Infinity), at(53, 30, Infinity),
  ])
  expect(table.get(50)).toEqual({ parent: 0, group: 50, start: now - 60_000, name: 'x' })
  expect(Object.fromEntries(processes.owned(table))).toEqual({ 10: {}, 20: { session: 'a' }, 21: { session: 'a' }, 31: { session: 'b' } })
})

test('what others opened to a program is left out', () => {
  const connection = { pid: 6, protocol: 'tcp', address: '127.0.0.1', port: 60_000, localPort: 3_000 } as const
  expect(outgoing([connection, { ...connection, localPort: 51_000 }, { ...connection, pid: 7 }], new Set(['6 tcp 3000']))).toEqual([{ ...connection, localPort: 51_000 }, { ...connection, pid: 7 }])
})
