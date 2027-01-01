/** What the engine and the page of `@bundsh/ssl-inspection` tell each other. */

export const STATE_ROUTE = '/api/bundsh-ssl-inspection/state'
export const DETAIL_ROUTE = '/api/bundsh-ssl-inspection/detail'
export const CERTIFICATE_ROUTE = '/api/bundsh-ssl-inspection/certificate'
export const SETTINGS_ROUTE = '/api/bundsh-ssl-inspection/settings'
export const CA_ROUTE = '/api/bundsh-ssl-inspection/ca'
export const PAUSED_ROUTE = '/api/bundsh-ssl-inspection/paused'
export const DECIDE_ROUTE = '/api/bundsh-ssl-inspection/decide'
/** A request as a form, and the changed one to send. */
export const REPEAT_ROUTE = '/api/bundsh-ssl-inspection/repeat'
export const SEND_ROUTE = '/api/bundsh-ssl-inspection/send'
export const CLEAR_ROUTE = '/api/bundsh-ssl-inspection/clear'

/** `memory`: the key is gone when bundsh stops. `saved`: it is in a file, so that a trusted certificate keeps working. */
export type KeyMode = 'memory' | 'saved'

export type Shell = 'posix' | 'fish' | 'powershell'

/** What the connection to the server agreed on, and who issued its certificate. */
export interface TlsInfo { version?: string; cipher?: string; sni?: string; alpn?: string; issuer?: string; validTo?: string }

/** One request or connection of a program that uses the proxy. Headers and content are only in a `Detail`. */
export interface Exchange {
  id: number
  at: number
  protocol: 'http' | 'https'
  /** Missing for a connection that was not opened up. */
  method?: string
  host: string
  port: number
  /** With its query, masked and cut. */
  path?: string
  /** What the answer holds, such as `application/json`. */
  type?: string
  address?: string
  sent: number
  received: number
  state: 'open' | 'done' | 'failed'
  status?: number
  /** A code, never a message, which can hold an address with its path. */
  error?: string
  ms?: number
  tls?: TlsInfo
  /** Passed on without a look inside, because the user listed the host. */
  passthrough?: true
  /** The program did not accept our certificate. */
  rejected?: true
  /** The user sent it from the page. */
  repeated?: true
  intercept?: 'paused' | 'forwarded' | 'changed' | 'dropped'
  /** The same for the answer. */
  answer?: 'paused' | 'forwarded' | 'changed' | 'dropped'
}

export interface Body {
  /** Missing when it is not text. */
  text?: string
  /** As sent, which is fewer than the text has if it was compressed. */
  bytes: number
  /** The text is only the start of it. */
  cut?: true
}

/** What is inside a request. Keys are masked before it leaves the engine. */
export interface Detail {
  method: string
  url: string
  requestHeaders: [string, string][]
  responseHeaders?: [string, string][]
  sent?: Body
  received?: Body
}

export type Kind = 'request' | 'answer'

/** What waits, for the list of it. The path is masked. */
export interface Waiting { kind: Kind; id: number; at: number; protocol: 'http' | 'https'; host: string; port: number; method: string; path: string; /** Only of an answer. */ status?: number }

/** All of it, masked like a `Detail`. */
export interface Paused extends Waiting {
  headers: [string, string][]
  body: Body
  /** Only text that is all here can be changed, and in a request only if it was not compressed. */
  editable: boolean
}

/** What the user changed. A part that is missing, or that is as it was shown, goes out as it came. */
export interface Edit {
  method?: string
  path?: string
  /** Of an answer, which has no method and path. */
  status?: number
  /** All headers in their order. `from` is the place of the one that this was in `Paused.headers`. */
  headers?: { name: string; value: string; from?: number }[]
  body?: string
}

export interface CaInfo {
  mode: KeyMode
  subject: string
  fingerprint: string
  notAfter: string
  certificatePath: string
  bundlePath: string
}

/** What the icon needs. */
export interface Brief { running: boolean; waiting: number }

export interface State extends Brief {
  /** Moves with every change. */
  revision: number
  port?: number
  /** Of the computer that bundsh runs on, as Node names it. */
  platform: string
  /** The one that the user most likely has. */
  shell: Shell
  wantedPort: number
  autoStart: boolean
  mode: KeyMode
  passthrough: string[]
  intercepting: boolean
  interceptingAnswers: boolean
  interceptHosts: string[]
  ca?: CaInfo
  /** The variables that send a program through the proxy. */
  env?: Record<string, string>
  browserFlags?: string
  /** For browsers, which ask for it. It is also in `env`. */
  login?: { user: string; password: string }
  error?: string
  /** The latest first. All of them if `whole`, and otherwise those that changed since the revision that the page named. */
  exchanges: Exchange[]
  whole: boolean
  /** The number of the first one that is still kept. */
  oldest: number
  /** What waits, the longest first. */
  queue: Waiting[]
  /** The one that this answer started. */
  opened?: number
}

export interface SettingsChange {
  running?: boolean
  mode?: KeyMode
  autoStart?: boolean
  port?: number
  passthrough?: string[]
  intercepting?: boolean
  interceptingAnswers?: boolean
  interceptHosts?: string[]
}
