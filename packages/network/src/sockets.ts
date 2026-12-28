/**
 * Reads the system's list of processes and sockets, without starting a program. Linux shows it in `/proc`, which is the
 * kernel's memory and not on the disk.
 */
import { readdir, readFile, readlink } from 'node:fs/promises'
import { toAddress } from './address.ts'
import { mac } from './mac.ts'
import type { Process } from './processes.ts'
import { windows } from './windows.ts'

export interface Connection {
  pid: number
  protocol: 'tcp' | 'udp'
  address: string
  port: number
  localPort: number
}

export interface Reader {
  processes(): Promise<Map<number, Process>>
  /** The connections that these processes made. Those that others made to them are left out. */
  connections(pids: readonly number[]): Promise<Connection[]>
}

/** One for each system. None of them starts a program. */
export const reader = (platform: NodeJS.Platform = process.platform): Reader | undefined =>
  platform === 'darwin' ? mac : platform === 'win32' ? windows : platform === 'linux' ? { processes: linuxProcesses, connections: linuxConnections } : undefined

/** Leave out what came in: the local port is one that the same process listens on. */
export function outgoing(connections: Connection[], listening: ReadonlySet<string>): Connection[] {
  return connections.filter(({ pid, protocol, localPort }) => !listening.has(`${pid} ${protocol} ${localPort}`))
}

/** The numbers of all processes. */
const running = async (): Promise<number[]> => (await readdir('/proc')).filter(name => /^\d+$/u.test(name)).map(Number)

let boot: number | undefined

async function linuxProcesses(): Promise<Map<number, Process>> {
  boot ??= Number(/^btime (\d+)$/mu.exec(await readFile('/proc/stat', 'utf8'))?.[1] ?? 0) * 1_000
  const table = new Map<number, Process>()
  await Promise.all((await running()).map(async (pid) => {
    // It may have ended since.
    const process = parseStat(await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => ''), boot!)
    if (process) table.set(pid, process)
  }))
  return table
}

/** Linux counts in hundredths of a second for programs, on every system that Bun runs on. */
const TICK_MS = 10

export function parseStat(text: string, boot: number): Process | undefined {
  // The name is in brackets, and may hold brackets and spaces itself.
  const [open, close] = [text.indexOf('('), text.lastIndexOf(')')]
  if (open < 0 || close < open) return undefined
  const rest = text.slice(close + 2).split(' ')
  return { parent: Number(rest[1]), group: Number(rest[2]), start: boot + Number(rest[19]) * TICK_MS, name: text.slice(open + 1, close) }
}

async function linuxConnections(pids: readonly number[]): Promise<Connection[]> {
  const found: Connection[] = []
  const listening = new Set<string>()
  /** A program in a sandbox can have a network of its own. */
  const networks = new Map<string, Promise<Map<string, NetRow>>>()
  await Promise.all(pids.map(async (pid) => {
    try {
      const network = await readlink(`/proc/${pid}/ns/net`)
      let rows = networks.get(network)
      if (!rows) networks.set(network, rows = readRows(pid))
      const [table, files] = await Promise.all([rows, readdir(`/proc/${pid}/fd`)])
      const links = await Promise.all(files.map(file => readlink(`/proc/${pid}/fd/${file}`).catch(() => '')))
      for (const link of new Set(links)) {
        const row = table.get(/^socket:\[(\d+)\]$/u.exec(link)?.[1] ?? '')
        if (!row) continue
        const { protocol, address, port, localPort, listens } = row
        if (listens) listening.add(`${pid} ${protocol} ${localPort}`)
        else if (port) found.push({ pid, protocol, address, port, localPort })
      }
    } catch { /* It ended, or it belongs to another user. */ }
  }))
  return outgoing(found, listening)
}

interface NetRow { protocol: 'tcp' | 'udp'; address: string; port: number; localPort: number; listens: boolean }

async function readRows(pid: number): Promise<Map<string, NetRow>> {
  const rows = new Map<string, NetRow>()
  for (const name of ['tcp', 'tcp6', 'udp', 'udp6']) {
    // Without IPv6 the files for it are missing.
    const text = await readFile(`/proc/${pid}/net/${name}`, 'utf8').catch(() => '')
    for (const [inode, row] of parseNet(text, name.startsWith('tcp') ? 'tcp' : 'udp')) rows.set(inode, row)
  }
  return rows
}

export function parseNet(text: string, protocol: 'tcp' | 'udp'): Map<string, NetRow> {
  const rows = new Map<string, NetRow>()
  for (const line of text.split('\n').slice(1)) {
    const [, local, remote, state, , , , , , inode] = line.trim().split(/ +/u)
    if (!local || !remote || !inode || inode === '0') continue
    const [address = '', port = ''] = remote.split(':')
    rows.set(inode, {
      protocol, address: fromHex(address), port: Number.parseInt(port, 16), localPort: Number.parseInt(local.split(':')[1] ?? '', 16),
      listens: protocol === 'tcp' && state === '0A',
    })
  }
  return rows
}

/** The kernel prints an address as numbers of 32 bits, each with its bytes in reverse. */
const fromHex = (hex: string): string =>
  toAddress(Uint8Array.from((hex.match(/.{8}/gu) ?? []).flatMap(word => (word.match(/../gu) ?? []).reverse()), byte => Number.parseInt(byte, 16)))
