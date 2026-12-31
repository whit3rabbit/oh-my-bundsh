/** What the engine half and the page both need. */

export const LIST_ROUTE = '/api/bundsh-inbox/list'
/** Runs are not in the list, because it asks the hosts and this does not. */
export const RUNS_ROUTE = '/api/bundsh-inbox/runs'
/** What goes to a host as the separate account. */
export const SEND_ROUTE = '/api/bundsh-inbox/send'
export const CHANGE_ROUTE = '/api/bundsh-inbox/change'
export const CLIENT_MARKER_HEADER = 'x-bundsh-inbox-client'

/** How far back a check looks. */
export const DAYS = 14

export interface Repository { readonly forge: string; readonly host: string; readonly owner: string; readonly name: string }

export interface Item {
  readonly id: string
  readonly reason: 'mention' | 'assigned'
  readonly number: number
  readonly request: boolean
  readonly title: string
  readonly open: boolean
  readonly url: string
  readonly author: { readonly login: string; readonly bot: boolean } | null
  /** The start of the text. */
  readonly text: string
  readonly at: string
  readonly edited: boolean | null
  readonly done: boolean
  /** The number of the card that the user made of it, while that exists. */
  readonly card: number | null
}

export interface Source {
  readonly key: string
  readonly repository: Repository
  /** The name to look for. */
  readonly account: string
  /** Whether there is a token of the account. */
  readonly bot: boolean
  readonly items: readonly Item[]
  readonly truncated: boolean
  /** When it was last read, or null. */
  readonly checkedAt: number | null
  /** Why the last check failed. `items` are then those of the check before. */
  readonly error: string | null
}

export interface Snapshot {
  /** Whether the forge plugin, which does the reading, is on. */
  readonly available: boolean
  /** The boards that an entry can become a card on, or null while the kanban plugin is off. */
  readonly boards: readonly { readonly id: string; readonly title: string }[] | null
  readonly sources: readonly Source[]
}

export type Change =
  | { readonly action: 'add'; readonly address: string; readonly account: string }
  | { readonly action: 'remove'; readonly key: string }
  | { readonly action: 'done'; readonly key: string; readonly id: string; readonly done: boolean }
  /** Answers with the number of the card. */
  | { readonly action: 'card'; readonly key: string; readonly id: string; readonly board: string }

export const RUN_STATUSES = ['starting', 'running', 'done', 'needs-you', 'limit', 'stopped', 'failed', 'interrupted'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export interface Limits {
  /** Runs in 24 hours. */
  readonly runs: number
  /** Minutes for one run. */
  readonly minutes: number
  /** Tokens of all runs in 24 hours, sent and received. */
  readonly tokens: number
}
export const LIMIT_RANGES: Readonly<Record<keyof Limits, readonly [least: number, most: number]>> = { runs: [1, 100], minutes: [1, 480], tokens: [10_000, 1_000_000_000] }

/** One line of the log. It names an entry, but holds none of its text. */
export interface Run {
  readonly id: number
  /** Such as `issue #12 of team/demo`. */
  readonly what: string
  /** Who wrote the text, as the host says. */
  readonly writer: string
  readonly session: string
  readonly branch: string | null
  readonly startedAt: number
  readonly endedAt: number | null
  readonly status: RunStatus
  /** Why it ended, if it was not simply done. */
  readonly reason: string | null
  readonly tokens: number
  /** Calls that the session was not allowed to make. */
  readonly refused: number
  /** The key of its repository. */
  readonly repository: string
  /** How many files it may have written. */
  readonly files: number
  /** The address of what was sent about it, 'unknown' if no answer came, or null. */
  readonly reply: string | null
  readonly draft: string | null
}

export interface RunsView {
  /** Whether a run can start: only with the worktrees of the project picker. */
  readonly available: boolean
  readonly workspaces: readonly { readonly id: string; readonly title: string; readonly folder: string }[]
  readonly limits: Limits
  /** In the last 24 hours. */
  readonly used: { readonly runs: number; readonly tokens: number }
  /** The newest first. */
  readonly runs: readonly Run[]
}

export type RunChange =
  | { readonly action: 'view' }
  /** Answers with the exact text that `start` will send. */
  | { readonly action: 'prepare'; readonly key: string; readonly id: string }
  | { readonly action: 'start'; readonly prepared: string; readonly workspace: string }
  | { readonly action: 'stop'; readonly run: number }
  | { readonly action: 'limits'; readonly limits: Limits }
export interface Prepared { readonly prepared: string; readonly text: string; readonly writer: string }

export type SendChange =
  | { readonly action: 'token'; readonly key: string; readonly token: string }
  | { readonly action: 'forget'; readonly key: string }
  /** Both answer with what the user has to see before `send`. */
  | { readonly action: 'reply' | 'draft'; readonly run: number }
  /** Sends the files that were shown, and the title and text as the user left them. Answers with `Sent`. */
  | { readonly action: 'send'; readonly prepared: string; readonly title: string; readonly text: string }
export interface Sent { readonly url: string }
export interface Letter {
  readonly prepared: string
  readonly kind: 'reply' | 'draft'
  readonly account: string
  /** Such as `issue #12 of team/demo`. */
  readonly what: string
  readonly host: string
  /** Suggestions. Empty for a reply, and when bundsh was started again since the run. */
  readonly title: string
  readonly text: string
  /** Whether one was sent before, and no answer came. */
  readonly again: boolean
  readonly draft: { readonly branch: string; readonly target: string; readonly ahead: number; readonly files: readonly { readonly path: string; readonly isNew: boolean; readonly diff: string }[] } | null
}
