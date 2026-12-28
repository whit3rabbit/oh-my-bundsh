/** CI runs this file on macOS and Windows too, without the engine or any package, so it must import neither. */
import { expect, test } from 'bun:test'
import { createSocket } from 'node:dgram'
import { parseSocket } from '../packages/network/src/mac.ts'
import { parseNet, reader, sort, type Connection } from '../packages/network/src/sockets.ts'
import { parseTcp } from '../packages/network/src/windows.ts'

const read = reader()!

test('this system can be read', () => { expect(read).toBeDefined() })

test.each(['127.0.0.1', '::1'])('both ends of a connection over %s are seen until it ends', async (hostname) => {
  const server = Bun.listen({ hostname, port: 0, socket: { data() {} } })
  const client = await Bun.connect({ hostname, port: server.port, socket: { data() {} } })
  const seen = async (): Promise<Connection[]> => (await read(process.pid)).filter(({ port, localPort }) => port === server.port || localPort === server.port)
  // The server has it a moment after the client.
  for (const deadline = Date.now() + 10_000; (await seen()).length < 2 && Date.now() < deadline;) await Bun.sleep(20)
  const by = (a: Connection, b: Connection): number => Number(a.incoming) - Number(b.incoming)
  expect((await seen()).sort(by)).toEqual([
    { protocol: 'tcp', address: hostname, port: server.port, localPort: client.localPort, incoming: false },
    { protocol: 'tcp', address: hostname, port: client.localPort, localPort: server.port, incoming: true },
  ])
  client.end()
  server.stop(true)
  for (const deadline = Date.now() + 10_000; (await seen()).length > 0; await Bun.sleep(50)) if (Date.now() > deadline) throw new Error('It is still there')
})

// Windows does not say who the other side is.
test.skipIf(process.platform === 'win32')('UDP is seen too', async () => {
  const socket = createSocket('udp4')
  await new Promise<void>((resolve) => { socket.connect(5_353, '127.0.0.1', resolve) })
  expect(await read(process.pid)).toContainEqual({ protocol: 'udp', address: '127.0.0.1', port: 5_353, localPort: socket.address().port, incoming: false })
  socket.close()
})

test('again and again does no harm', async () => {
  for (let round = 0; round < 200; round++) await read(process.pid)
})

test('macOS: a socket is read', () => {
  const bytes = new Uint8Array(792)
  expect(parseSocket(bytes)).toBeUndefined()
  const view = new DataView(bytes.buffer)
  view.setInt32(180, 6, true)
  view.setInt32(256, 2, true)
  view.setInt32(344, 4, true)
  bytes[288] = 2
  // With the number of the network interface inside.
  bytes.set([0xfe, 0x80, 0, 19, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 296)
  view.setUint16(264, 443)
  view.setUint16(268, 50_000)
  expect(parseSocket(bytes)).toEqual({ protocol: 'tcp', address: 'fe80::1', port: 443, localPort: 50_000, state: 'open' })
})

test('Windows: our rows are read, and never past the end', () => {
  const four = new Uint8Array(4 + 24)
  const view = new DataView(four.buffer)
  // It says there are more than it holds.
  view.setUint32(0, 9, true)
  view.setUint32(4, 5, true)
  view.setUint16(12, 50_000)
  four.set([10, 0, 0, 2], 16)
  view.setUint16(20, 443)
  view.setUint32(24, 77, true)
  expect(parseTcp(four, false, 77)).toEqual([{ protocol: 'tcp', address: '10.0.0.2', port: 443, localPort: 50_000, state: 'open' }])
  expect(parseTcp(four, false, 78)).toEqual([])

  const six = new Uint8Array(4 + 56)
  const wide = new DataView(six.buffer)
  wide.setUint32(0, 1, true)
  wide.setUint16(24, 50_000)
  six.set([0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 28)
  wide.setUint16(48, 443)
  wide.setUint32(52, 2, true)
  wide.setUint32(56, 77, true)
  expect(parseTcp(six, true, 77)).toEqual([{ protocol: 'tcp', address: '2001:db8::1', port: 443, localPort: 50_000, state: 'listens' }])
})

test('Linux: a table is read, also a long one', () => {
  const line = (local: string, remote: string, state: string, inode: number): string => `   0: ${local} ${remote} ${state} 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0000000000000000`
  const rows = parseNet(['  sl  local_address rem_address', line('0100007F:C350', '0200000A:01BB', '01', 5), line('00000000:0050', '00000000:0000', '0A', 6), line('0100007F:C351', '0200000A:01BB', '02', 7), line('0100007F:C352', '0200000A:01BB', '06', 0)].join('\n'), 'tcp')
  expect([...rows]).toEqual([
    ['5', { protocol: 'tcp', address: '10.0.0.2', port: 443, localPort: 50_000, state: 'open' }],
    ['6', { protocol: 'tcp', address: '0.0.0.0', port: 0, localPort: 80, state: 'listens' }],
    ['7', { protocol: 'tcp', address: '10.0.0.2', port: 443, localPort: 50_001, state: 'connecting' }],
  ])
  const started = performance.now()
  parseNet(`x\n${`${line('0100007F:C350', '0200000A:01BB', '01', 5)}\n`.repeat(50_000)}`, 'tcp')
  expect(performance.now() - started).toBeLessThan(2_000)
})

test('what comes in is told apart, and what is not connected is left out', () => {
  const row = { protocol: 'tcp', address: '10.0.0.2', port: 60_000, localPort: 3_000, state: 'open' } as const
  expect(sort([row, { ...row, localPort: 51_000 }, { ...row, state: 'connecting' }, { ...row, port: 0, state: 'listens' }]).map(({ localPort, incoming }) => [localPort, incoming])).toEqual([[3_000, true], [51_000, false]])
})
