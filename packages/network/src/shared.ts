/** What the engine half sends to the page. */

export const STREAM_ROUTE = '/api/bundsh-network/stream'
export const AUDIT_ROUTE = '/api/bundsh-network/audit'
export const SETTINGS_ROUTE = '/api/bundsh-network/settings'
export const CLEAR_ROUTE = '/api/bundsh-network/audit/clear'

/**
 * One connection or request. It never holds a path, a query, a header, a body, a user name or a command line: those can be
 * secrets, and this is shown, kept and exported.
 */
export interface NetworkEvent {
  /** Unique while the engine runs. A later message with the same one replaces it. */
  id: number
  /** When it started, in milliseconds since 1970. */
  at: number
  session?: string
  /** The sessions that this subagent works for, nearest first. */
  parents?: string[]
  /** `engine` was reported by the engine as it happened. `program` was found in the system's list of sockets. */
  source: 'engine' | 'program'
  program?: string
  protocol: 'http' | 'https' | 'tcp' | 'udp'
  /** The name that was asked for. Unknown for a program. */
  host?: string
  /** What the name was resolved to for this connection. Missing when an open one was used again, or a proxy resolved it. */
  addresses?: string[]
  /** The address it connected to. */
  address?: string
  port?: number
  state: 'open' | 'done' | 'failed'
  status?: number
  /** The code of an error, such as ENOTFOUND. Never its message, which can hold an address with its path. */
  error?: string
  ms?: number
}

export interface Status {
  audit: boolean
  /** Why the log could not be written. */
  auditError?: string
  /** False on a system where programs cannot be seen. */
  programs: boolean
  /** Why the last look at the sockets failed. */
  programsError?: string
}

export interface StreamMessage {
  /** The first message of a stream replaces everything the page has. */
  reset?: true
  events: NetworkEvent[]
  status: Status
}

/** A line of the audit log. */
export type AuditEntry = Omit<NetworkEvent, 'id'>
