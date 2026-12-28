/**
 * Asks macOS for its processes and their sockets, as `ps` and `lsof` do, but through the system's own library and
 * without starting a program. The offsets are those of `kinfo_proc` in <sys/sysctl.h> and `socket_fdinfo` in
 * <sys/proc_info.h>, which are part of what macOS promises to programs. The tests compare them with real sockets.
 */
import { dlopen } from 'bun:ffi'
import { toAddress } from './address.ts'
import type { Process } from './processes.ts'
import { outgoing, type Connection, type Reader } from './sockets.ts'

// By its full path, so that nothing else can stand in for it.
const open = () => dlopen('/usr/lib/libSystem.B.dylib', {
  sysctl: { args: ['ptr', 'u32', 'ptr', 'ptr', 'ptr', 'u64'], returns: 'i32' },
  proc_pidinfo: { args: ['i32', 'i32', 'u64', 'ptr', 'i32'], returns: 'i32' },
  proc_pidfdinfo: { args: ['i32', 'i32', 'i32', 'ptr', 'i32'], returns: 'i32' },
}).symbols

let library: ReturnType<typeof open> | undefined
const system = (): ReturnType<typeof open> => library ??= open()

/** CTL_KERN, KERN_PROC, KERN_PROC_ALL */
const ALL_PROCESSES = new Int32Array([1, 14, 0])
const PROCESS_SIZE = 648

async function processes(): Promise<Map<number, Process>> {
  const size = new BigUint64Array(1)
  // More can start between the two calls, so there is room for some, and another try.
  for (let attempt = 0; attempt < 5; attempt++) {
    if (system().sysctl(ALL_PROCESSES, 3, null, size, null, 0) !== 0) break
    const bytes = new Uint8Array(Number(size[0]) + 64 * PROCESS_SIZE)
    size[0] = BigInt(bytes.length)
    if (system().sysctl(ALL_PROCESSES, 3, bytes, size, null, 0) === 0) return parseProcesses(bytes.subarray(0, Number(size[0])))
  }
  throw new Error('macOS did not list its processes')
}

export function parseProcesses(bytes: Uint8Array): Map<number, Process> {
  const table = new Map<number, Process>()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 0; at + PROCESS_SIZE <= bytes.length; at += PROCESS_SIZE) {
    const name = bytes.subarray(at + 243, at + 260)
    const end = name.indexOf(0)
    table.set(view.getInt32(at + 40, true), {
      parent: view.getInt32(at + 560, true),
      group: view.getInt32(at + 564, true),
      start: Number(view.getBigInt64(at, true)) * 1_000,
      name: new TextDecoder().decode(end < 0 ? name : name.subarray(0, end)),
    })
  }
  return table
}

const PROC_PIDLISTFDS = 1
const PROC_PIDFDSOCKETINFO = 3
const FILE_SIZE = 8
const SOCKET_FILE = 2
const SOCKET_SIZE = 792

/** Used again for each process, because this runs once a second. */
let files = new Int32Array(2_048)

async function connections(pids: readonly number[]): Promise<Connection[]> {
  const found: Connection[] = []
  const listening = new Set<string>()
  const socket = new Uint8Array(SOCKET_SIZE)
  for (const pid of pids) {
    let length = system().proc_pidinfo(pid, PROC_PIDLISTFDS, 0, files, files.byteLength)
    // A full list may be cut off.
    while (length >= files.byteLength) {
      files = new Int32Array(files.length * 2)
      length = system().proc_pidinfo(pid, PROC_PIDLISTFDS, 0, files, files.byteLength)
    }
    // Nothing for a process that ended or belongs to another user.
    for (let index = 0; index < Math.floor(length / FILE_SIZE); index++) {
      if (files[index * 2 + 1] !== SOCKET_FILE) continue
      // It may have been closed since.
      if (system().proc_pidfdinfo(pid, files[index * 2]!, PROC_PIDFDSOCKETINFO, socket, SOCKET_SIZE) !== SOCKET_SIZE) continue
      const row = parseSocket(socket)
      if (!row) continue
      const { listens, ...rest } = row
      if (listens) listening.add(`${pid} ${row.protocol} ${row.localPort}`)
      else if (row.port) found.push({ pid, ...rest })
    }
  }
  return outgoing(found, listening)
}

export function parseSocket(bytes: Uint8Array): Omit<Connection, 'pid'> & { listens: boolean } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const [protocol, kind] = [view.getInt32(180, true), view.getInt32(256, true)]
  const tcp = protocol === 6 && kind === 2
  if (!tcp && !(protocol === 17 && kind === 1)) return undefined
  const four = (bytes[288]! & 1) !== 0
  const remote = bytes.slice(four ? 308 : 296, 312)
  // The system keeps the number of the network interface inside a link-local address.
  if (!four && remote[0] === 0xfe && (remote[1]! & 0xc0) === 0x80) remote.fill(0, 2, 4)
  return {
    protocol: tcp ? 'tcp' : 'udp', address: toAddress(remote), port: view.getUint16(264), localPort: view.getUint16(268),
    listens: tcp && view.getInt32(344, true) === 1,
  }
}

export const mac: Reader = { processes, connections }
