/** What the page says about a server. */
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConnectionStatus, Server } from '../shared.ts'
import type { Tr } from './locales.ts'

export interface Status { readonly dot: StateDotState; readonly text: string }

export function connectionText(status: ConnectionStatus | undefined, tr: Tr): Status {
  switch (status?.state) {
    case 'connected': return { dot: 'done', text: status.toolCount === 1 ? tr('toolOne') : tr('toolsCount', { count: status.toolCount }) }
    case 'waiting-credentials': return { dot: 'warning', text: tr('secretMissing') }
    case 'waiting-authorization': return { dot: 'warning', text: tr('signInNeeded') }
    case 'reconnecting': return { dot: 'ongoing', text: tr('reconnecting') }
    case 'failed': return { dot: 'error', text: tr('statusFailed') }
    case 'closed': return { dot: 'idle', text: tr('statusClosed') }
    case 'disabled': return { dot: 'idle', text: tr('statusOff') }
    default: return { dot: 'ongoing', text: tr('connecting') }
  }
}

export function statusOf(server: Server, tr: Tr): Status {
  if (server.state === 'off') return { dot: 'idle', text: tr('statusOff') }
  if (server.state === 'failed') return { dot: 'error', text: tr('statusFailed') }
  return connectionText(server.connection, tr)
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

export function targetOf({ raw }: Server, tr: Tr): string {
  if (raw === undefined) return tr('targetPatched')
  return raw.transport === 'stdio' ? commandLine(String(raw.command ?? ''), strings(raw.args)) : String(raw.url ?? '')
}
