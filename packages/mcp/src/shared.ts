/** What the page and its routes share. */
import type { McpManagedServerStatus } from '@deepseek-ai/dsh-mcp-manager/types'
import type { CustomServerView, DraftProblem, ServerDraft } from './engine/types.ts'

export type { AuthKind, DraftProblem, DraftRow, ServerDraft, Transport } from './engine/types.ts'

export const STATE_ROUTE = '/api/bundsh-mcp/state'
export const PROGRAM_ROUTE = '/api/bundsh-mcp/program'
export const SAVE_ROUTE = '/api/bundsh-mcp/save'
export const REMOVE_ROUTE = '/api/bundsh-mcp/remove'
export const SWITCH_ROUTE = '/api/bundsh-mcp/switch'
export const TEST_ROUTE = '/api/bundsh-mcp/test'
export const RECONNECT_ROUTE = '/api/bundsh-mcp/reconnect'
export const FOUND_ROUTE = '/api/bundsh-mcp/found'
/** A page of another site cannot send it without asking the browser, which then asks the engine. */
export const MARKER_HEADER = 'x-bundsh-mcp'

export type ConnectionStatus = McpManagedServerStatus

/** One server of the profile. `connection` is there while the engine holds it, so not while it is off. */
export type Server = CustomServerView & { readonly connection?: ConnectionStatus | undefined }

/** One that no row of the profile declares: a plugin or a setting of the engine added it. */
export interface OtherServer { readonly name: string; readonly connection: ConnectionStatus }

export type State =
  | { readonly available: false }
  | { readonly available: true; readonly revision: string; readonly servers: readonly Server[]; readonly others: readonly OtherServer[] }

/** What a local command would start, for the question before it does. */
export interface Program { readonly path: string; readonly folder: string }

/** Starts the `ref` of a value that stays in the engine, because it comes from the settings of another app. */
export const HELD = 'from-app:'

/** One server of another app. */
export interface FoundServer {
  readonly id: string
  /** Of everything that the app's settings say about it. A save repeats it, so that nothing else than what was shown is added. */
  readonly digest: string
  readonly name: string
  /** Claude Code uses it only in this folder. */
  readonly project?: string | undefined
  /** Whether it is off in the other app. */
  readonly disabled: boolean
  /** Without the values of headers, variables and tokens. */
  readonly draft?: ServerDraft | undefined
  /** Why it cannot be added. */
  readonly blocked?: string | undefined
  /** The server of the profile that does the same. */
  readonly added?: string | undefined
}

export interface AppServers {
  readonly key: string
  readonly label: string
  readonly files: readonly string[]
  readonly problems: readonly string[]
  readonly servers: readonly FoundServer[]
}

/** Which server of another app a new one is a copy of. */
export interface Origin { readonly app: string; readonly id: string; readonly digest: string }

export type TestResult =
  | { readonly ok: true; readonly tools: readonly string[]; readonly truncated: boolean }
  | { readonly ok: false; readonly message: string }

export const PROBLEMS: Record<DraftProblem, string> = {
  'name-invalid': 'The name needs 1 to 32 letters, digits, "-" or "_".',
  'name-taken': 'Another server has this name, or one that differs only in case, "-" or "_".',
  'name-oauth': 'With OAuth, the name must start with a small letter and hold only small letters, digits and "-".',
  'url-invalid': 'The address must start with http:// or https://.',
  'command-missing': 'Enter a command.',
  'token-missing': 'Enter the token.',
  'row-key-missing': 'Each header or variable needs a name.',
  'row-key-duplicate': 'Two headers or variables have the same name, or names that differ only in case, "-" or "_".',
  'row-key-reserved': 'The name "__jsExpr" is reserved.',
  'row-secret-missing': 'Enter a value for each new secret.',
  'authorization-header': 'The Authorization header is set by the sign-in. Remove it from the headers, or choose no sign-in.',
}
