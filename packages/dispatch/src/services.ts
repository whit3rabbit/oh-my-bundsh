/** Structural accessors for optional engine services consumed via `ctx.get()`. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'

export interface CreatedWorktreeInfo {
  readonly path: string
  readonly branch: string
  readonly baseCommit: string
  readonly repositoryRoot: string
}

export interface WorktreesServiceLike {
  create(
    agent: Agent,
    request?: { name?: string; from?: string },
    signal?: AbortSignal,
  ): Promise<CreatedWorktreeInfo>
}

export interface SessionControllerLike {
  resolveAgent(sessionId: SessionId): Promise<{ agent: Agent } | { error: Error & { code?: string } }>
}

export interface WorkspaceRegistryLike {
  readonly archivedSessionIds: readonly string[]
}

export interface SubagentModelSelectionLike {
  allowedRoutes(): Array<{ provider: string; model: string }> | undefined
  defaultRoute(): { provider: string; model: string } | undefined
}

function getOptionalService<T>(ctx: Context, name: string): T | undefined {
  // Avoid global Context augmentation collisions with sibling plugins (such as @bundsh/herdr).
  return (ctx.get as (key: string) => unknown)(name) as T | undefined
}

export const getWorktrees = (ctx: Context): WorktreesServiceLike | undefined =>
  getOptionalService<WorktreesServiceLike>(ctx, 'worktrees')

export const getSessionController = (ctx: Context): SessionControllerLike | undefined =>
  getOptionalService<SessionControllerLike>(ctx, 'sessionController')

export const getWorkspaceRegistry = (ctx: Context): WorkspaceRegistryLike | undefined =>
  getOptionalService<WorkspaceRegistryLike>(ctx, 'workspaceRegistry')

export const getSubagentModelSelection = (ctx: Context): SubagentModelSelectionLike | undefined =>
  getOptionalService<SubagentModelSelectionLike>(ctx, 'subagentModelSelection')

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'bundsh-dispatch': {
      readonly kind: 'bundsh-dispatch'
      readonly form?: 'notice'
      readonly summary?: string
    }
  }
}

export interface DispatchConfig {
  /** Default blocking wait duration in seconds for `read_transcript`. */
  defaultWaitSeconds: number
  /** UTF-8 byte limit for `read_transcript` `full` output. */
  maxTranscriptBytes: number
  /** Maximum queued completion notices retained per offline parent session. */
  maxPendingNotices: number
}
