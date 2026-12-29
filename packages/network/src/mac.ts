/**
 * Asks macOS for the sockets of a process, as `lsof` does, but through the system's own library and without starting a
 * program. The offsets are those of `socket_fdinfo` in <sys/proc_info.h>, which is part of what macOS promises to
 * programs. The tests compare them with real sockets.
 */
import { dlopen } from 'bun:ffi'
import { toAddress } from './address.ts'
import { sort, type Connection, type Reader, type Row } from './sockets.ts'

// By its full path, so that nothing else can stand in for it.
const open = () => dlopen('/usr/lib/libSystem.B.dylib', {
  proc_pidinfo: { args: ['i32', 'i32', 'u64', 'ptr', 'i32'], returns: 'i32' },
  proc_pidfdinfo: { args: ['i32', 'i32', 'i32', 'ptr', 'i32'], returns: 'i32' },
}).symbols

let library: ReturnType<typeof open> | undefined
const system = (): ReturnType<typeof open> => library ??= open()

const PROC_PIDLISTFDS = 1
const PROC_PIDFDSOCKETINFO = 3
const FILE_SIZE = 8
const SOCKET_FILE = 2
const SOCKET_SIZE = 792

/** Kept for the next time, because this runs once a second. */
let files = new Int32Array(2_048)

async function sockets(pid: number): Promise<Connection[]> {
  const found: Row[] = []
  const socket = new Uint8Array(SOCKET_SIZE)
  let length = system().proc_pidinfo(pid, PROC_PIDLISTFDS, 0, files, files.byteLength)
  // A full list may be cut off. Cap growth to avoid looping indefinitely.
  for (let attempt = 0; length >= files.byteLength; attempt++) {
    if (attempt >= 8) throw new Error('macOS open file list exceeded maximum buffer size')
    files = new Int32Array(files.length * 2)
    length = system().proc_pidinfo(pid, PROC_PIDLISTFDS, 0, files, files.byteLength)
  }
  if (length <= 0) throw new Error('macOS did not list the open files')
  for (let index = 0; index < Math.floor(length / FILE_SIZE); index++) {
    if (files[index * 2 + 1] !== SOCKET_FILE) continue
    // It may have been closed since.
    if (system().proc_pidfdinfo(pid, files[index * 2]!, PROC_PIDFDSOCKETINFO, socket, SOCKET_SIZE) !== SOCKET_SIZE) continue
    const row = parseSocket(socket)
    if (row) found.push(row)
  }
  return sort(found)
}

export function parseSocket(bytes: Uint8Array): Row | undefined {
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
    state: !tcp ? 'open' : ({ 1: 'listens', 2: 'connecting' } as const)[view.getInt32(344, true)] ?? 'open',
  }
}

export const mac: Reader = sockets
