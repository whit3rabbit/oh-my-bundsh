/** What the page says about a server. */
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConnectionStatus, Server } from '../shared.ts'

export interface Status { readonly dot: StateDotState; readonly text: string }

export function connectionText(status: ConnectionStatus | undefined): Status {
  switch (status?.state) {
    case 'connected': return { dot: 'done', text: status.toolCount === 1 ? '1 tool' : `${status.toolCount} tools` }
    case 'waiting-credentials': return { dot: 'warning', text: 'A secret is missing' }
    case 'waiting-authorization': return { dot: 'warning', text: 'Sign-in needed' }
    case 'reconnecting': return { dot: 'ongoing', text: 'Reconnecting' }
    case 'failed': return { dot: 'error', text: 'Failed' }
    case 'closed': return { dot: 'idle', text: 'Closed' }
    case 'disabled': return { dot: 'idle', text: 'Off' }
    default: return { dot: 'ongoing', text: 'Connecting' }
  }
}

export function statusOf(server: Server): Status {
  if (server.state === 'off') return { dot: 'idle', text: 'Off' }
  if (server.state === 'failed') return { dot: 'error', text: 'Failed' }
  return connectionText(server.connection)
}

/** Why a server does not work, in the words of the engine. */
export function errorOf(server: Pick<Server, 'connection'> & { readonly state?: Server['state']; readonly error?: string }): string | undefined {
  if (server.state === 'failed') return server.error
  const { connection } = server
  // Every server with OAuth starts so, and its status and account already say what to do.
  if (connection?.state === 'waiting-authorization' && connection.reason === 'missing') return undefined
  return connection !== undefined && 'lastError' in connection && connection.lastError !== undefined ? String(connection.lastError) : undefined
}

/** One line as someone would type it in a shell, so that the borders between arguments stay visible. */
export const commandLine = (command: string, args: readonly string[]): string =>
  [command, ...args].map(part => /^[\w@%+=:,./-]+$/u.test(part) ? part : JSON.stringify(part)).join(' ')

const strings = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : []

export function targetOf({ raw }: Server): string {
  if (raw === undefined) return 'Its settings can only be changed in cordis.patch.yml.'
  return raw.transport === 'stdio' ? commandLine(String(raw.command ?? ''), strings(raw.args)) : String(raw.url ?? '')
}
