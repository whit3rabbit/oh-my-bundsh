/** What the engine half sends to the page. */

export const STREAM_ROUTE = '/api/bundsh-network/stream'
export const DETAIL_ROUTE = '/api/bundsh-network/detail'
export const AUDIT_ROUTE = '/api/bundsh-network/audit'
export const SETTINGS_ROUTE = '/api/bundsh-network/settings'
export const CLEAR_ROUTE = '/api/bundsh-network/audit/clear'

/** What a TLS connection agreed on, and who issued the server's certificate. */
export interface TlsInfo {
  version?: string
  cipher?: string
  sni?: string
  alpn?: string
  issuer?: string
  validTo?: string
}

/**
 * One request or connection of bundsh itself. It never holds a path, a query, a header or a body: this is what the list
 * shows, and what the log keeps and exports. Those are in `Detail`, which the page asks for one at a time.
 */
export interface NetworkEvent {
  /** Unique while the engine runs. A later message with the same one replaces it. */
  id: number
  /** When it started, in milliseconds since 1970. */
  at: number
  session?: string
  /** The sessions that this subagent works for, nearest first. */
  parents?: string[]
  protocol: 'http' | 'https' | 'tcp' | 'udp'
  /** Of a request. Only those have a `Detail`. */
  method?: string
  /** The name that was asked for. */
  host?: string
  /** What the name was resolved to for this connection. Missing when an open one was used again, or a proxy resolved it. */
  addresses?: string[]
  /** The address at the other end. */
  address?: string
  /** The other end's, or our own for a connection that came in. */
  port?: number
  /** Someone connected to bundsh. */
  incoming?: true
  /** The system knows this connection, but Bun did not report who made it. */
  unreported?: true
  /** The first contact with this host. */
  first?: true
  /** Only of `node:https` and `node:tls`. Bun does not report it for `fetch`. */
  tls?: TlsInfo
  state: 'open' | 'done' | 'failed'
  status?: number
  /** The code of an error, such as ENOTFOUND. Never its message, which can hold an address with its path. */
  error?: string
  ms?: number
  /** How many bytes of content, as they were on the network. Missing when Bun does not report them, which is so for all but `fetch`. */
  sent?: number
  received?: number
}

export interface Body {
  /** Missing when it is not text. */
  text?: string
  /** As sent, which is fewer than the text has if it was compressed. */
  bytes: number
  /** The text is only the start of it. */
  cut?: true
}

/** What is inside a request, with keys and tokens masked. */
export interface Detail {
  method: string
  url: string
  requestHeaders: [string, string][]
  responseHeaders?: [string, string][]
  /** Missing when Bun does not report the content, which is so for `node:http`. */
  sent?: Body
  received?: Body
}

export interface Status {
  audit: boolean
  /** Whether the log also gets what is inside each request. */
  content: boolean
  /** Why the log could not be written. */
  auditError?: string
  /** False on a system whose list of connections cannot be read. */
  sockets: boolean
  /** Why the last look at them failed. */
  socketsError?: string
}

export interface StreamMessage {
  /** The first message of a stream replaces everything the page has. */
  reset?: true
  events: NetworkEvent[]
  status: Status
}
