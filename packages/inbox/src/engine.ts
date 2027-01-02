/** The services `bundshForgeEvents` of @bundsh/git and `bundshKanbanCards` of @bundsh/kanban. Plugins never import each other, so their types are repeated here. */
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

/** The parts of engine services that a run uses. Their packages would add dozens of dependencies for these types. */
export interface Execution { readonly name: string; readonly arguments: unknown }
export interface SessionLike { readonly id: string; append(type: string, data: object): void }
export interface AgentLike {
  readonly id: string
  readonly status: string
  readonly session: SessionLike
  readonly ctx: {
    on(name: 'session/before-append', listener: (session: unknown, event: { type: string; data: { mode?: string } }) => Error | undefined, options?: { global?: boolean }): () => void
    readonly tools: {
      restrict(filter: { allow: string[] }): unknown
      guard(guard: (execution: Execution) => string | undefined): unknown
      getRegistration(name: string, agent: unknown): unknown
    }
  }
  cancel(cause: { kind: 'user' }): void
}
export interface Engine {
  readonly agents: { get(id: string): AgentLike | undefined }
  readonly sandboxPolicy: { overrideOf(session: SessionLike): string | undefined }
  readonly sessionController: {
    create(request: { sessionId: string; workspaceId: string; agentPreset: string }): Promise<{ sessionId: string }>
    prompt(request: { sessionId: string; requestId: string; mode: 'queue'; content: { type: 'text'; text: string }[] }, signal: AbortSignal): Promise<unknown>
  }
  readonly workspaceRegistry: {
    readonly environments: { mainDirectory(environment: string): string }
    list(): readonly { readonly id: string; readonly title: string; readonly defaultEnvironmentId: string }[]
  }
}
/** The service of @bundsh/git (worktrees enabled by default). */
export interface Worktrees { create(agent: AgentLike, request: object, signal: AbortSignal): Promise<{ readonly path: string; readonly branch: string; readonly baseCommit: string }> }

/** The service `bundshForgeBot` of @bundsh/git: what may be sent as the separate account. It keeps the token to itself. */
export interface Proposal {
  readonly target: string
  readonly ahead: number
  readonly files: readonly { readonly path: string; readonly before: string | null; readonly after: string }[]
  open(branch: string, title: string, body: string, signal: AbortSignal): Promise<string>
}
export interface Bot {
  has(repository: Repository, account: string): Promise<boolean>
  save(repository: Repository, account: string, token: string, signal: AbortSignal): Promise<void>
  forget(repository: Repository, account: string): Promise<void>
  comment(repository: Repository, account: string, thread: { readonly number: number; readonly request: boolean }, body: string, signal: AbortSignal): Promise<string>
  compare(repository: Repository, account: string, base: string, files: readonly { readonly path: string; readonly text: string }[], signal: AbortSignal): Promise<Proposal>
}
