/** The services `bundshForgeEvents` of @bundsh/forge and `bundshKanbanCards` of @bundsh/kanban. Plugins never import each other, so their types are repeated here. */
import type { CardText } from './card.ts'
import type { Repository } from './shared.ts'

export interface ForgeEvent {
  readonly id: string
  readonly kind: 'subject' | 'comment'
  readonly number: number
  readonly request: boolean
  readonly title: string
  readonly open: boolean
  readonly url: string
  readonly author: { readonly id: string; readonly login: string; readonly bot: boolean } | null
  readonly assignees: readonly string[]
  readonly body: string
  readonly at: string
  readonly edited: boolean | null
}

export interface EventReader {
  repository(address: string): Repository | undefined
  recent(repository: Repository, since: Date, signal: AbortSignal): Promise<{ readonly events: readonly ForgeEvent[]; readonly truncated: boolean }>
}

export interface Cards {
  boards(): { readonly id: string; readonly title: string }[]
  has(card: number): boolean
  add(board: string, card: CardText): number
}
