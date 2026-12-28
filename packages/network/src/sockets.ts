/**
 * Reads the system's list of the connections of a process, without starting a program. Linux shows it in `/proc`, which
 * is the kernel's memory and not on the disk.
 */
import { readdir, readFile, readlink } from 'node:fs/promises'
import { toAddress } from './address.ts'
import { mac } from './mac.ts'
import { windows } from './windows.ts'

export interface Connection {
  protocol: 'tcp' | 'udp'
  /** The other end. */
  address: string
  port: number
  localPort: number
  incoming: boolean
}

export type Row = Omit<Connection, 'incoming'> & { state: 'listens' | 'connecting' | 'open' }
export type Reader = (pid: number) => Promise<Connection[]>

/** One for each system. None of them starts a program. */
export const reader = (platform: NodeJS.Platform = process.platform): Reader | undefined => ({ darwin: mac, win32: windows, linux } as Partial<Record<NodeJS.Platform, Reader>>)[platform]

/** What came in has a local port that the process listens on. What is not connected yet may never be. */
export function sort(rows: readonly Row[]): Connection[] {
  const listening = new Set(rows.flatMap(({ state, localPort }) => state === 'listens' ? [localPort] : []))
  return rows.flatMap(({ state, ...row }) => state === 'open' && row.port ? [{ ...row, incoming: row.protocol === 'tcp' && listening.has(row.localPort) }] : [])
}

async function linux(pid: number): Promise<Connection[]> {
  const links = await Promise.all((await readdir(`/proc/${pid}/fd`)).map(file => readlink(`/proc/${pid}/fd/${file}`).catch(() => '')))
  const own = new Set(links.flatMap(link => /^socket:\[(\d+)\]$/u.exec(link)?.[1] ?? []))
  const rows: Row[] = []
  for (const name of ['tcp', 'tcp6', 'udp', 'udp6']) {
    // Without IPv6 the files for it are missing.
    const text = await readFile(`/proc/${pid}/net/${name}`, 'utf8').catch(() => '')
    for (const [inode, row] of parseNet(text, name.startsWith('tcp') ? 'tcp' : 'udp')) if (own.has(inode)) rows.push(row)
  }
  return sort(rows)
}

export function parseNet(text: string, protocol: 'tcp' | 'udp'): Map<string, Row> {
  const rows = new Map<string, Row>()
  for (const line of text.split('\n').slice(1)) {
    const [, local, remote, state = '', , , , , , inode] = line.trim().split(/ +/u)
    if (!local || !remote || !inode || inode === '0') continue
    const [address = '', port = ''] = remote.split(':')
    rows.set(inode, {
      protocol, address: fromHex(address), port: Number.parseInt(port, 16), localPort: Number.parseInt(local.split(':')[1] ?? '', 16),
      state: protocol === 'udp' ? 'open' : ({ '0A': 'listens', '02': 'connecting' } as const)[state] ?? 'open',
    })
  }
  return rows
}

/** The kernel prints an address as numbers of 32 bits, each with its bytes in reverse. */
const fromHex = (hex: string): string =>
  toAddress(Uint8Array.from((hex.match(/.{8}/gu) ?? []).flatMap(word => (word.match(/../gu) ?? []).reverse()), byte => Number.parseInt(byte, 16)))
