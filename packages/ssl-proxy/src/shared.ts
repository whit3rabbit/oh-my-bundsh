/** What the engine and the page say to each other. */
export const STREAM_ROUTE = '/api/bundsh-ssl-proxy/stream'
export const DETAIL_ROUTE = '/api/bundsh-ssl-proxy/detail'
export const CHANGE_ROUTE = '/api/bundsh-ssl-proxy/change'
export const CERT_ROUTE = '/api/bundsh-ssl-proxy/certificate'
export const HELD_ROUTE = '/api/bundsh-ssl-proxy/held'
export const DECIDE_ROUTE = '/api/bundsh-ssl-proxy/decide'

export interface TlsInfo { version?: string; cipher?: string; sni?: string; alpn?: string; issuer?: string; validTo?: string }

/** One request, or one connection that is not decrypted. It never holds a path, a header or a body. */
export interface ProxyEvent {
  id: number
  at: number
  protocol: 'http' | 'https'
  /** Of a request. Only those have a `Detail`. */
  method?: string
  /** Where the client connected to. */
  host: string
  port: number
  address?: string
  /** The site that the request names, when it is not `host`. */
  names?: string
  /** Passed on without looking inside. */
  untouched?: true
  /** The client ended the handshake, mostly because it does not trust our certificate. */
  refused?: true
  /** What the user did with it while it waited. */
  held?: 'waiting' | 'forwarded' | 'edited' | 'dropped'
  tls?: TlsInfo
  state: 'open' | 'done' | 'failed'
  status?: number
  /** A code, never a message. */
  error?: string
  ms?: number
  sent: number
  received: number
}

/** `text` is missing when the content is no text. `bytes` counts all of it, also what was cut off. */
export interface Body { text?: string; bytes: number; cut?: true }

/** What is inside a request. Keys and tokens are masked before it leaves the engine. */
export interface Detail {
  method: string
  url: string
  requestHeaders: [string, string][]
  responseHeaders?: [string, string][]
  sent?: Body
  received?: Body
}

export interface HeldSummary {
  id: number
  at: number
  protocol: 'http' | 'https'
  host: string
  port: number
  method: string
  url: string
}

export interface HeldRequest extends HeldSummary {
  path: string
  headers: [string, string][]
  /** Missing when it is no text, or too long. */
  body?: string
  bytes?: number
  long?: true
}

export interface CaInfo {
  /** Its key is in a file. Otherwise it is only in memory. */
  saved: boolean
  name: string
  fingerprint256: string
  /** For Chromium, which can trust a certificate by the hash of its public key. */
  spkiSha256: string
  notAfter: string
  certPath: string
  bundlePath: string
}

export interface State {
  port?: number
  /** What programs need in their environment to use the proxy. */
  env?: Record<string, string>
  login?: { user: string; password: string }
  ca?: CaInfo
  /** Keep the authority and the password over restarts. */
  saved: boolean
  autoStart: boolean
  /** 0 for any that is free. */
  wantedPort: number
  untouched: readonly string[]
  /** Saved authorities that are gone. The system may still trust them. */
  retired: readonly string[]
  error?: string
  intercept: boolean
  interceptHosts: readonly string[]
  held: HeldSummary[]
}

/** What the user can change. Each is optional. */
export interface Change {
  on?: boolean
  saved?: boolean
  autoStart?: boolean
  port?: number
  addUntouched?: string[]
  removeUntouched?: string
  intercept?: boolean
  addInterceptHosts?: string[]
  removeInterceptHost?: string
  authority?: 'create' | 'renew' | 'delete'
  forgetRetired?: true
}

export interface StreamMessage {
  /** The first one holds everything so far. */
  reset?: true
  events: ProxyEvent[]
  state: State
}
