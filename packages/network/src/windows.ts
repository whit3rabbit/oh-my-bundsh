/**
 * Asks Windows for its processes and their TCP connections, through its own libraries and without starting a program.
 * The offsets are those of `PROCESSENTRY32W`, `MIB_TCPROW_OWNER_PID` and `MIB_TCP6ROW_OWNER_PID` on 64-bit Windows. For
 * UDP it does not say who the other side is.
 */
import { dlopen } from 'bun:ffi'
import { toAddress } from './address.ts'
import type { Process } from './processes.ts'
import { outgoing, type Connection, type Reader } from './sockets.ts'

function open() {
  // Windows always takes this one from its own folder, whatever is in the current one. The other is named by its full path.
  const kernel = dlopen('kernel32.dll', {
    GetSystemDirectoryW: { args: ['ptr', 'u32'], returns: 'u32' },
    CreateToolhelp32Snapshot: { args: ['u32', 'u32'], returns: 'i64' },
    Process32FirstW: { args: ['i64', 'ptr'], returns: 'i32' },
    Process32NextW: { args: ['i64', 'ptr'], returns: 'i32' },
    OpenProcess: { args: ['u32', 'i32', 'u32'], returns: 'i64' },
    GetProcessTimes: { args: ['i64', 'ptr', 'ptr', 'ptr', 'ptr'], returns: 'i32' },
    CloseHandle: { args: ['i64'], returns: 'i32' },
  }).symbols
  const path = new Uint16Array(260)
  const length = kernel.GetSystemDirectoryW(path, path.length)
  if (length === 0 || length >= path.length) throw new Error('Windows did not name its system folder')
  const network = dlopen(`${text(path.subarray(0, length))}\\iphlpapi.dll`, {
    GetExtendedTcpTable: { args: ['ptr', 'ptr', 'i32', 'u32', 'i32', 'u32'], returns: 'u32' },
  }).symbols
  return { ...kernel, ...network }
}

let libraries: ReturnType<typeof open> | undefined
const system = (): ReturnType<typeof open> => libraries ??= open()

const text = (units: Uint16Array): string => String.fromCharCode(...units)

const TH32CS_SNAPPROCESS = 2
const ENTRY_SIZE = 568
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

async function processes(): Promise<Map<number, Process>> {
  const { CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, CloseHandle } = system()
  const snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
  if (snapshot === -1n) throw new Error('Windows did not list its processes')
  const found: { pid: number; parent: number; start: number; name: string }[] = []
  try {
    const entry = new Uint8Array(ENTRY_SIZE)
    const view = new DataView(entry.buffer)
    view.setUint32(0, ENTRY_SIZE, true)
    for (let more = Process32FirstW(snapshot, entry); more !== 0; more = Process32NextW(snapshot, entry)) {
      const pid = view.getUint32(8, true)
      found.push({ pid, parent: view.getUint32(32, true), start: startOf(pid), name: parseName(entry) })
    }
  } finally {
    CloseHandle(snapshot)
  }
  return arrange(found)
}

export function parseName(entry: Uint8Array): string {
  const name = new Uint16Array(entry.slice(44, 564).buffer)
  const end = name.indexOf(0)
  return text(end < 0 ? name : name.subarray(0, end)).replace(/\.exe$/iu, '')
}

/** 1601, where Windows starts to count, to 1970, in milliseconds. */
const EPOCH_MS = 11_644_473_600_000

/** In milliseconds since 1970, or `Infinity` for a process that Windows keeps from us, which is none of ours. */
function startOf(pid: number): number {
  const { OpenProcess, GetProcessTimes, CloseHandle } = system()
  const handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
  if (handle === 0n) return Infinity
  try {
    const [created, other] = [new BigUint64Array(1), new BigUint64Array(3)]
    const ok = GetProcessTimes(handle, created, other.subarray(0, 1), other.subarray(1, 2), other.subarray(2, 3))
    return ok === 0 ? Infinity : Math.floor(Number(created[0]! / 10_000n)) - EPOCH_MS
  } finally {
    CloseHandle(handle)
  }
}

/**
 * Windows has no process groups. It keeps the number of a parent that ended, and may give that number out again, so a
 * parent that is younger than its child is another program.
 */
export function arrange(found: readonly { pid: number; parent: number; start: number; name: string }[]): Map<number, Process> {
  const starts = new Map(found.map(({ pid, start }) => [pid, start]))
  return new Map(found.map(({ pid, parent, start, name }) => {
    // Without a start, nothing can show that the number still means its parent.
    if (start === Infinity) return [pid, { parent: 0, group: pid, start, name }]
    const older = starts.get(parent)
    // Without its parent, the number of that one stands for the group, as after the first program of a group ended.
    return [pid, { parent: older !== undefined && older > start ? 0 : parent, group: older === undefined ? parent : pid, start, name }]
  }))
}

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

export function parseTcp(bytes: Uint8Array, six: boolean): (Connection & { listens: boolean })[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const row = six ? { size: 56, state: 48, localPort: 20, remote: 24, port: 44, pid: 52 } : { size: 24, state: 0, localPort: 8, remote: 12, port: 16, pid: 20 }
  const count = Math.min(view.getUint32(0, true), Math.floor((bytes.length - 4) / row.size))
  return Array.from({ length: count }, (_, index) => {
    const at = 4 + index * row.size
    return {
      pid: view.getUint32(at + row.pid, true), protocol: 'tcp' as const, port: view.getUint16(at + row.port), localPort: view.getUint16(at + row.localPort),
      address: toAddress(bytes.subarray(at + row.remote, at + row.remote + (six ? 16 : 4))), listens: view.getUint32(at + row.state, true) === 2,
    }
  })
}

async function connections(pids: readonly number[]): Promise<Connection[]> {
  const wanted = new Set(pids)
  const found: Connection[] = []
  const listening = new Set<string>()
  for (const family of [AF_INET, AF_INET6]) {
    for (const { listens, ...rest } of parseTcp(tcp(family!), family === AF_INET6)) {
      if (!wanted.has(rest.pid)) continue
      if (listens) listening.add(`${rest.pid} tcp ${rest.localPort}`)
      else if (rest.port) found.push(rest)
    }
  }
  return outgoing(found, listening)
}

export const windows: Reader = { processes, connections }
