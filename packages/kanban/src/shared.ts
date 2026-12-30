/** What the page and the engine agree on. No imports, because the browser build reads it too. */

export const STREAM_ROUTE = '/api/bundsh-kanban/stream'
export const CARD_ROUTE = '/api/bundsh-kanban/card'
export const CHANGE_ROUTE = '/api/bundsh-kanban/change'
export const CLIENT_MARKER_HEADER = 'x-bundsh-kanban'
/** For agents outside bundsh. It exists only while a workspace has a token. */
export const MCP_ROUTE = '/mcp/kanban'

export const STATUSES = ['todo', 'running', 'blocked', 'review', 'done'] as const
export type Status = (typeof STATUSES)[number]

/** Why a card is blocked. Agents choose from `AGENT_BLOCKS`; the others say how its session ended. */
export const AGENT_BLOCKS = ['needs-input', 'missing-access', 'failed'] as const
export type AgentBlock = (typeof AGENT_BLOCKS)[number]
export type BlockKind = AgentBlock | 'error' | 'stopped' | 'interrupted'

/**
 * Who did something. Always from the runtime, never from what a model or a page says about itself. `mcp` is any agent outside
 * bundsh. `person` wrote the text of a card on a host such as GitHub, and can do nothing here.
 */
export type Actor = { readonly kind: 'user' } | { readonly kind: 'person'; readonly login: string; readonly host: string } | { readonly kind: 'agent'; readonly session: string } | { readonly kind: 'mcp' }

export interface Block { readonly kind: BlockKind; readonly reason: string }

/** A card as a column shows it, without its text. */
export interface CardSummary {
  readonly id: number
  readonly title: string
  readonly status: Status
  readonly revision: number
  readonly author: Actor
  /** Who wrote the text as it is now, which decides how far to trust it. */
  readonly editor: Actor
  readonly block?: Block
  readonly archived: boolean
  readonly comments: number
  /** The session of the latest run. */
  readonly session?: string
  readonly updatedAt: number
}

export interface Card extends CardSummary { readonly workspace: string; readonly body: string; readonly createdAt: number }
export interface Comment { readonly id: number; readonly author: Actor; readonly text: string; readonly at: number }
export interface Run { readonly id: number; readonly session: string; readonly startedAt: number; readonly endedAt?: number; readonly outcome?: string; readonly summary?: string }
export interface History { readonly at: number; readonly actor: Actor | { readonly kind: 'system' }; readonly what: string }

/** Everything about one card. `mode` is the sandbox mode that a session started now would get. */
export interface CardDetail { readonly card: Card; readonly comments: readonly Comment[]; readonly runs: readonly Run[]; readonly history: readonly History[]; readonly mode: string }

export interface WorkspaceEntry { readonly id: string; readonly title: string; readonly board: boolean; /** Agents outside bundsh can reach the board. */ readonly mcp: boolean }
export interface Snapshot {
  readonly workspaces: readonly WorkspaceEntry[]
  /** The shown workspace's cards, or none while it has no board. */
  readonly cards: readonly CardSummary[]
  /** Sessions that wait for an answer or an approval of the user. */
  readonly waiting: readonly string[]
  /** Where agents outside bundsh can reach a board, or none if they cannot, as in a container. */
  readonly mcp?: string
}

export type Change =
  | { readonly action: 'create-board' | 'delete-board' | 'mcp-on' | 'mcp-off'; readonly workspace: string }
  | { readonly action: 'create'; readonly workspace: string; readonly title: string; readonly body?: string }
  | { readonly action: 'edit'; readonly id: number; readonly revision: number; readonly title?: string; readonly body?: string }
  | { readonly action: 'move'; readonly id: number; readonly revision: number; readonly status: Status; readonly before?: number }
  | { readonly action: 'archive'; readonly id: number; readonly revision: number; readonly archived: boolean }
  | { readonly action: 'delete'; readonly id: number; readonly revision: number }
  | { readonly action: 'start'; readonly id: number; readonly revision: number; readonly mode?: string }
  | { readonly action: 'comment'; readonly id: number; readonly text: string }

/** Characters that show nothing or reorder what is around them could hide part of a text from the person who approves it. */
export function spellOut(text: string): string {
  return text.replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, character =>
    character === '\n' || character === '\t' ? character : `[U+${(character.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}]`)
}
