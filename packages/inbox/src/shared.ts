/** What the engine half and the page both need. */

export const LIST_ROUTE = '/api/bundsh-inbox/list'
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
