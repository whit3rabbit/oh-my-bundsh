/**
 * Reads the system's list of processes and sockets. On macOS this takes two programs of the system, which are named by
 * their full path, so that nothing in `PATH` or in a repository can stand in for them. Linux has files for it.
 */
import { readdir, readFile, readlink } from 'node:fs/promises'
import type { Process } from './processes.ts'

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

export const reader = (platform: NodeJS.Platform = process.platform): Reader | undefined =>
  platform === 'darwin' ? { processes: macProcesses, connections: macConnections }
    : platform === 'linux' ? { processes: linuxProcesses, connections: linuxConnections } : undefined

/** An IPv4 address inside an IPv6 one, as IPv4. */
const plain = (address: string): string => address.replace(/^::ffff:(?=\d+\.)/iu, '')

/** Leave out what came in: the local port is one that the same process listens on. */
function outgoing(connections: Connection[], listening: ReadonlySet<string>): Connection[] {
  return connections.filter(({ pid, protocol, localPort }) => !listening.has(`${pid} ${protocol} ${localPort}`))
}

const TIMEOUT_MS = 5_000

/** With `Bun.spawn`, which reports nothing to `observe.ts`, so that we do not watch ourselves. */
async function run(command: string[]): Promise<string> {
  const child = Bun.spawn(command, { env: { LC_ALL: 'C', TZ: 'UTC' }, cwd: '/', stdin: 'ignore', stdout: 'pipe', stderr: 'ignore', timeout: TIMEOUT_MS })
  const text = await new Response(child.stdout).text()
  await child.exited
  if (child.signalCode) throw new Error(`${command[0]} took too long`)
  return text
}

const macProcesses = async (): Promise<Map<number, Process>> => parsePs(await run(['/bin/ps', '-axo', 'pid=,ppid=,pgid=,lstart=,ucomm=']))

const macConnections = async (pids: readonly number[]): Promise<Connection[]> =>
  // It fails when one of the processes has ended or has no socket. What it prints is right even so.
  parseLsof(await run(['/usr/sbin/lsof', '-nP', '-w', '-a', '-i', '-p', pids.join(','), '-F', 'pfPnT']))

export function parsePs(text: string): Map<number, Process> {
  const table = new Map<number, Process>()
  for (const line of text.split('\n')) {
    const [, pid, parent, group, start, name] = /^ *(\d+) +(\d+) +(\d+) +(\w{3} +\w{3} +\d+ [\d:]{8} \d{4}) +(\S.*)$/u.exec(line) ?? []
    if (name !== undefined) table.set(Number(pid), { parent: Number(parent), group: Number(group), start: Date.parse(`${start} UTC`), name: name.trimEnd() })
  }
  return table
}

/** Split `1.2.3.4:80`, `[::1]:80` or `*:80`. */
function endpoint(text: string): { address: string; port: number } {
  const colon = text.lastIndexOf(':')
  return { address: plain(text.slice(0, colon).replace(/^\[|\]$/gu, '').split('%')[0]!), port: Number(text.slice(colon + 1)) }
}

/** The output for other programs: a letter for each field, and a line for each. */
export function parseLsof(text: string): Connection[] {
  const connections: Connection[] = []
  const listening = new Set<string>()
  let pid = 0
  let file: { protocol?: string; name?: string; state?: string } = {}
  const finish = (): void => {
    const protocol = file.protocol?.toLowerCase()
    if ((protocol !== 'tcp' && protocol !== 'udp') || !file.name) return
    const [local, remote] = file.name.split('->') as [string, string | undefined]
    if (remote === undefined) {
      if (file.state === 'LISTEN') listening.add(`${pid} ${protocol} ${endpoint(local).port}`)
      return
    }
    const { address, port } = endpoint(remote)
    if (port) connections.push({ pid, protocol, address, port, localPort: endpoint(local).port })
  }
  for (const line of text.split('\n')) {
    const value = line.slice(1)
    if (line[0] === 'p') { finish(); file = {}; pid = Number(value) } else if (line[0] === 'f') { finish(); file = {} } else if (line[0] === 'P') file.protocol = value
    else if (line[0] === 'n') file.name = value
    else if (line.startsWith('TST=')) file.state = value.slice(3)
  }
  finish()
  return outgoing(connections, listening)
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
function fromHex(hex: string): string {
  const bytes = (hex.match(/.{8}/gu) ?? []).flatMap(word => (word.match(/../gu) ?? []).reverse())
  if (bytes.length === 4) return bytes.map(byte => Number.parseInt(byte, 16)).join('.')
  const mapped = bytes.slice(0, 12).join('').toLowerCase() === '00000000000000000000ffff'
  if (mapped) return bytes.slice(12).map(byte => Number.parseInt(byte, 16)).join('.')
  // `URL` writes the short form.
  return new URL(`http://[${bytes.join('').match(/.{4}/gu)!.join(':')}]`).hostname.slice(1, -1)
}
