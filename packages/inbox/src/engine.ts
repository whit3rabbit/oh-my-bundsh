/** The service `bundshForgeEvents` of @bundsh/forge. Plugins never import each other, so its types are repeated here. */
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
