/**
 * Asks Windows for the TCP connections of a process, through its own libraries and without starting a program. The
 * offsets are those of `MIB_TCPROW_OWNER_PID` and `MIB_TCP6ROW_OWNER_PID`. For UDP it does not say who the other side is.
 */
import { dlopen } from 'bun:ffi'
import { toAddress } from './address.ts'
import { sort, type Connection, type Reader, type Row } from './sockets.ts'

function open() {
  // Windows always takes this one from its own folder, whatever is in the current one. The other is named by its full path.
  const kernel = dlopen('kernel32.dll', {
    GetSystemDirectoryW: { args: ['ptr', 'u32'], returns: 'u32' },
  }).symbols
  const path = new Uint16Array(260)
  const length = kernel.GetSystemDirectoryW(path, path.length)
  if (length === 0 || length >= path.length) throw new Error('Windows did not name its system folder')
  const network = dlopen(`${text(path.subarray(0, length))}\\iphlpapi.dll`, {
    GetExtendedTcpTable: { args: ['ptr', 'ptr', 'i32', 'u32', 'i32', 'u32'], returns: 'u32' },
  }).symbols
  return network
}

let library: ReturnType<typeof open> | undefined
const system = (): ReturnType<typeof open> => library ??= open()

const text = (units: Uint16Array): string => String.fromCharCode(...units)

const TCP_TABLE_OWNER_PID_ALL = 5
const ERROR_INSUFFICIENT_BUFFER = 122
const [AF_INET, AF_INET6] = [2, 23]

/** Kept for the next time, because this runs once a second. */
let table = new Uint8Array(64 * 1_024)

function tcp(family: number): Uint8Array {
  const size = new Uint32Array(1)
  // More can open between two calls, so there is room for some, and another try.
  for (let attempt = 0; attempt < 5; attempt++) {
    size[0] = table.length
    const error = system().GetExtendedTcpTable(table, size, 0, family, TCP_TABLE_OWNER_PID_ALL, 0)
    if (error === 0) return table
    if (error !== ERROR_INSUFFICIENT_BUFFER) throw new Error(`Windows did not list its connections (${error})`)
    table = new Uint8Array(size[0] + 16 * 1_024)
  }
  throw new Error('Windows did not list its connections')
}

export function parseTcp(bytes: Uint8Array, six: boolean, pid: number): Row[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const row = six ? { size: 56, state: 48, localPort: 20, remote: 24, port: 44, pid: 52 } : { size: 24, state: 0, localPort: 8, remote: 12, port: 16, pid: 20 }
  const count = Math.min(view.getUint32(0, true), Math.floor((bytes.length - 4) / row.size))
  return Array.from({ length: count }, (_, index) => 4 + index * row.size).filter(at => view.getUint32(at + row.pid, true) === pid).map(at => ({
    protocol: 'tcp', port: view.getUint16(at + row.port), localPort: view.getUint16(at + row.localPort),
    address: toAddress(bytes.subarray(at + row.remote, at + row.remote + (six ? 16 : 4))),
    state: ({ 2: 'listens', 3: 'connecting' } as const)[view.getUint32(at + row.state, true)] ?? 'open',
  }))
}

async function sockets(pid: number): Promise<Connection[]> {
  return sort([...parseTcp(tcp(AF_INET!), false, pid), ...parseTcp(tcp(AF_INET6!), true, pid)])
}

export const windows: Reader = sockets
