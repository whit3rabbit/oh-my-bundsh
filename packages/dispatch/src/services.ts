/** Structural accessors for optional engine services consumed via `ctx.get()`. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'

export interface CreatedWorktreeInfo {
  readonly path: string
  readonly branch: string
  readonly baseCommit: string
  readonly repositoryRoot: string
}

export interface WorktreeSourceLike {
  readonly commit: string | null
  readonly blocker: string | null
}

export interface WorktreesServiceLike {
  /** The checkout the session works in and why it cannot host a worktree, or undefined outside Git. */
  inspectSource(session: Agent['session'], signal: AbortSignal): Promise<WorktreeSourceLike | undefined>
  create(
    agent: Agent,
    request?: { name?: string; from?: string },
    signal?: AbortSignal,
  ): Promise<CreatedWorktreeInfo>
}

export interface TrustedPathLike {
  trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>>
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

export interface ApprovalServiceLike {
  request(request: {
    agent: Agent
    toolName: string
    callId: ToolCallId
    reason: string
    signal: AbortSignal
  }): Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'>
}

function getOptionalService<T>(ctx: Context, name: string): T | undefined {
  // Avoid global Context augmentation collisions with sibling plugins (such as @bundsh/herdr).
  return (ctx.get as (key: string) => unknown)(name) as T | undefined
}

export const getWorktrees = (ctx: Context): WorktreesServiceLike | undefined =>
  getOptionalService<WorktreesServiceLike>(ctx, 'worktrees')

/** Where the engine finds the programs that it starts, without the entries that a repository can fill. */
export const getSubprocess = (ctx: Context): TrustedPathLike | undefined =>
  getOptionalService<TrustedPathLike>(ctx, 'subprocess')

export const getSessionController = (ctx: Context): SessionControllerLike | undefined =>
  getOptionalService<SessionControllerLike>(ctx, 'sessionController')

export const getWorkspaceRegistry = (ctx: Context): WorkspaceRegistryLike | undefined =>
  getOptionalService<WorkspaceRegistryLike>(ctx, 'workspaceRegistry')

export const getApproval = (ctx: Context): ApprovalServiceLike | undefined =>
  getOptionalService<ApprovalServiceLike>(ctx, 'approval')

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
