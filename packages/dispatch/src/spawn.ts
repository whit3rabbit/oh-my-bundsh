/**
 * `dispatch_task` (confined read-only non-code subagent) and `dispatch_code_task`
 * (coding subagent with optional isolated Git worktree creation before step 1).
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-shell'
import type {} from '@deepseek-ai/dsh-subagent'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import { getSubagentModelSelection, getWorktrees, type CreatedWorktreeInfo } from './services.ts'

/** Marks a read-only dispatched task in its durable subagent descriptor label. */
export const TASK_LABEL_PREFIX = '[dispatch:ro] '

/** Strict allowlist for `dispatch_task` children; editing and delegation tools are excluded. */
export const READ_ONLY_TOOLS: readonly string[] = [
  'read',
  'read_image',
  'glob',
  'grep',
  'ast_grep',
  'bash',
  'pwsh',
  'job_output',
  'job_list',
  'job_kill',
  'web_search',
  'web_fetch',
  'send_message',
  'list_agents',
  'wait_agent',
  'read_transcript',
  'team_task_list',
  'team_task_get',
  'team_task_create',
  'team_task_update',
]

const WORKTREE_MISSING_MESSAGE
  = 'Git worktree isolation requires the worktree plugin. Run `bundsh plugin enable worktree` (and restart), or pass worktree: false to run in the shared workspace.'

interface PendingWorktree {
  readonly name?: string
  readonly from?: string
  readonly signal: AbortSignal
  onCreated(created: CreatedWorktreeInfo): void
}

const startingReadOnly = new WeakMap<Context, Set<SessionId>>()

function readOnlySet(ctx: Context): Set<SessionId> {
  let set = startingReadOnly.get(ctx)
  if (!set) {
    set = new Set()
    startingReadOnly.set(ctx, set)
  }
  return set
}

/** Whether `agent` is a read-only child started by `dispatch_task` (new or cold-resumed). */
export function isReadOnlyTaskAgent(ctx: Context, agent: Agent): boolean {
  if (readOnlySet(ctx).has(agent.id)) return true
  const label = ctx.sessionProjections.getProjections(agent.session, ['subagent']).values.subagent?.label
  if (typeof label !== 'string' || !label.startsWith(TASK_LABEL_PREFIX)) return false
  return ctx.sandboxPolicy.overrideOf(agent.session) === 'read-only'
}

interface ModelArgs {
  provider?: string
  model?: string
  reasoning_effort?: string
}

/** Validate optional model overrides against `subagentModelSelection` or the parent's current route. */
function resolveChildModelOptions(ctx: Context, parent: Agent, args: ModelArgs, fork: boolean): AgentOptions | undefined {
  const provider = args.provider?.trim() || undefined
  const model = args.model?.trim() || undefined
  const reasoningEffort = args.reasoning_effort?.trim() || undefined

  if (reasoningEffort !== undefined && (provider === undefined || model === undefined)) {
    throw new ToolArgsError(['reasoning_effort requires both provider and model'])
  }
  if ((provider === undefined) !== (model === undefined)) {
    throw new ToolArgsError(['provider and model must be specified together'])
  }

  const selection = getSubagentModelSelection(ctx)
  if (provider !== undefined && model !== undefined) {
    const allowed = selection?.allowedRoutes()
    if (allowed !== undefined) {
      if (!allowed.some(route => route.provider === provider && route.model === model)) {
        throw new ToolArgsError([`Model route "${provider}/${model}" is not allowed by subagent model selection settings.`])
      }
    } else {
      const current = parent.model.current()
      if (current === undefined || current.provider !== provider || current.model !== model) {
        throw new ToolArgsError([
          `Model route "${provider}/${model}" is not allowed while subagent model selection is disabled; use the parent route or enable it in settings.`,
        ])
      }
    }
    return {
      provider,
      model,
      reasoningEffort: reasoningEffort as AgentOptions['reasoningEffort'],
    }
  }

  // Forked children inherit the parent's exact model route for KV-cache prefix reuse.
  if (fork) return undefined

  const fallback = selection?.defaultRoute()
  if (fallback !== undefined) {
    return { provider: fallback.provider, model: fallback.model, reasoningEffort: undefined }
  }
  return undefined
}

const forkParameter = {
  type: 'boolean' as const,
  description: 'When true, fork this session through its last completed turn (excludes the current in-flight turn) for shared context and KV-cache reuse, and report back automatically when finished.',
}

export interface StartTaskRequest extends ModelArgs {
  readonly title: string
  readonly prompt: string
  readonly name?: string
  readonly fork?: boolean
}

export interface StartCodeTaskRequest extends StartTaskRequest {
  readonly worktree?: boolean
  readonly base_branch?: string
  readonly branch_name?: string
}

export interface StartTaskResult {
  readonly kind: 'dispatch_task'
  readonly name: string
  readonly sessionId: SessionId
  readonly sandbox: 'read-only'
  readonly forked: boolean
}

export interface StartCodeTaskResult {
  readonly kind: 'dispatch_code_task'
  readonly name: string
  readonly sessionId: SessionId
  readonly forked: boolean
  readonly worktree?: {
    readonly path: string
    readonly branch: string
    readonly baseCommit: string
  }
}

export interface DispatchSpawner {
  startTask(parent: Agent, args: StartTaskRequest, signal: AbortSignal): Promise<StartTaskResult>
  startCodeTask(parent: Agent, args: StartCodeTaskRequest, signal: AbortSignal): Promise<StartCodeTaskResult>
}

const modelParameters = {
  provider: {
    type: 'string' as const,
    description: 'Optional LLM provider id. Must be set together with model.',
  },
  model: {
    type: 'string' as const,
    description: 'Optional model id within that provider. Must be set together with provider.',
  },
  reasoning_effort: {
    type: 'string' as const,
    description: 'Optional reasoning effort id. Requires both provider and model.',
  },
}

const nameParameter = {
  type: 'string' as const,
  description: 'Optional short name unique among your children (1-32 lower-case letters, digits, or hyphens, starting with a letter; "lead" is reserved).',
}

export function registerSpawnTools(ctx: Context): DispatchSpawner {
  const newReadOnly = readOnlySet(ctx)
  const pendingWorktrees = new Map<SessionId, PendingWorktree>()

  ctx.on('agent/created', async ({ agent }) => {
    const isNewReadOnly = newReadOnly.has(agent.id)
    if (isNewReadOnly || isReadOnlyTaskAgent(ctx, agent)) {
      // Re-apply restriction and guard on every cold resume so reopened read-only tasks never widen scope.
      if (isNewReadOnly) agent.session.append('sandbox/mode', { mode: 'read-only', source: 'delegation' })
      const { tools } = agent.ctx
      tools.restrict({ allow: READ_ONLY_TOOLS.filter(name => tools.getRegistration(name, agent) !== undefined) })
      tools.guard(({ name }) => READ_ONLY_TOOLS.includes(name) ? undefined : `Read-only dispatch task may not use ${name}.`)
    }

    const worktreeRequest = pendingWorktrees.get(agent.id)
    if (worktreeRequest !== undefined) {
      const worktrees = getWorktrees(ctx)
      if (worktrees === undefined) throw new Error(WORKTREE_MISSING_MESSAGE)
      const created = await worktrees.create(
        agent,
        {
          ...worktreeRequest.name === undefined ? {} : { name: worktreeRequest.name },
          ...worktreeRequest.from === undefined ? {} : { from: worktreeRequest.from },
        },
        worktreeRequest.signal,
      )
      worktreeRequest.onCreated(created)
    }
  }, { global: true })

  ctx.effect(() => () => {
    newReadOnly.clear()
    pendingWorktrees.clear()
  }, 'bundsh-dispatch.spawn-cleanup')

  const spawner: DispatchSpawner = {
    async startTask(parent, args, signal) {
      if (ctx.shell.sandboxMode === undefined) {
        throw new Error('Commands are not sandboxed in this setup, so a read-only task cannot be enforced. No task was started.')
      }
      const title = args.title.trim()
      if (!title) throw new ToolArgsError(['title must be non-empty'])
      if (args.prompt.trim().length === 0) throw new ToolArgsError(['prompt must be non-empty'])
      const fork = args.fork === true
      const agentOptions = resolveChildModelOptions(ctx, parent, args, fork)
      const maxDepth = ctx.subagents.resolveMaxDepth()
      const childId = SessionId(randomUUID())
      newReadOnly.add(childId)
      try {
        const started = await ctx.subagents.startActivation({
          provider: fork ? 'fork' : 'spawn',
          label: `${TASK_LABEL_PREFIX}${title}`,
          childId,
          ...args.name === undefined ? {} : { name: args.name },
          prompt: [{ type: 'text', text: args.prompt }],
          parent,
          signal,
          delivery: 'parent',
          // The `fork` provider inherits the parent's preset and rejects an explicit `agentPreset`.
          ...fork ? {} : { agentPreset: 'standard' },
          ...agentOptions === undefined ? {} : { agentOptions },
          ...maxDepth === undefined ? {} : { maxDepth },
        })
        return { kind: 'dispatch_task' as const, name: started.name, sessionId: started.childId, sandbox: 'read-only' as const, forked: fork }
      } finally {
        newReadOnly.delete(childId)
      }
    },

    async startCodeTask(parent, args, signal) {
      const title = args.title.trim()
      if (!title) throw new ToolArgsError(['title must be non-empty'])
      if (args.prompt.trim().length === 0) throw new ToolArgsError(['prompt must be non-empty'])
      const hasWorktreeOptions = args.branch_name !== undefined || args.base_branch !== undefined
      if (args.worktree === false && hasWorktreeOptions) {
        throw new ToolArgsError(['branch_name and base_branch cannot be used when worktree is false'])
      }
      const worktrees = getWorktrees(ctx)
      const useWorktree = args.worktree ?? (hasWorktreeOptions || worktrees !== undefined)
      if (useWorktree && worktrees === undefined) throw new Error(WORKTREE_MISSING_MESSAGE)

      const fork = args.fork === true
      const agentOptions = resolveChildModelOptions(ctx, parent, args, fork)
      const maxDepth = ctx.subagents.resolveMaxDepth()
      const childId = SessionId(randomUUID())
      let createdWorktree: CreatedWorktreeInfo | undefined
      if (useWorktree) {
        pendingWorktrees.set(childId, {
          ...args.branch_name === undefined ? {} : { name: args.branch_name },
          ...args.base_branch === undefined ? {} : { from: args.base_branch },
          signal,
          onCreated: (info) => { createdWorktree = info },
        })
      }
      try {
        const started = await ctx.subagents.startActivation({
          provider: fork ? 'fork' : 'spawn',
          label: title,
          childId,
          ...args.name === undefined ? {} : { name: args.name },
          prompt: [{ type: 'text', text: args.prompt }],
          parent,
          signal,
          delivery: 'parent',
          ...agentOptions === undefined ? {} : { agentOptions },
          ...maxDepth === undefined ? {} : { maxDepth },
        })
        return {
          kind: 'dispatch_code_task' as const,
          name: started.name,
          sessionId: started.childId,
          forked: fork,
          ...createdWorktree === undefined ? {} : {
            worktree: {
              path: createdWorktree.path,
              branch: createdWorktree.branch,
              baseCommit: createdWorktree.baseCommit,
            },
          },
        }
      } finally {
        pendingWorktrees.delete(childId)
      }
    },
  }

  ctx.tools.register(defineTool({
    name: 'dispatch_task',
    host: 'independent',
    description:
      'Start an isolated read-only subagent for non-code work: research, analysis, planning, or summarizing. '
      + 'It cannot edit files or spawn nested subagents even when the parent has full access. '
      + 'Set fork: true to seed it with this conversation\'s completed turns (excluding the current in-flight turn). '
      + 'Returns immediately; you will be notified when it finishes, or call read_transcript to wait or check progress.',
    parameters: {
      title: {
        type: 'string',
        required: true,
        description: 'A short (3-5 word) title describing the task.',
      },
      prompt: {
        type: 'string',
        required: true,
        description: 'Complete instructions for the task (or what is new when fork is true).',
      },
      name: nameParameter,
      fork: forkParameter,
      ...modelParameters,
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', required: true, const: 'dispatch_task' },
          name: { type: 'string', required: true },
          sessionId: { type: 'string', required: true },
          sandbox: { type: 'string', required: true, const: 'read-only' },
          forked: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `started${value.forked ? ' forked' : ''} read-only task ${value.name} (sessionId: ${value.sessionId}, sandbox: ${value.sandbox})`,
      }],
    },
    async execute(args, exec) {
      const parent = exec.agent
      if (!parent) throw new ToolContextUnavailableError('dispatch_task requires a calling agent')
      return await spawner.startTask(parent, args, exec.signal)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'dispatch_code_task',
    host: 'independent',
    description:
      'Start a coding subagent against the workspace, optionally inside an isolated Git worktree so edits do not disturb the parent checkout. '
      + 'Prefer this over dispatch_task for editing a repository, running tests, or fixing a bug. '
      + 'Set fork: true to seed it with this conversation\'s completed turns (excluding the current in-flight turn). '
      + 'Returns immediately; you will be notified when it finishes, or call read_transcript to wait or check progress.',
    parameters: {
      title: {
        type: 'string',
        required: true,
        description: 'A short (3-5 word) title describing the coding task.',
      },
      prompt: {
        type: 'string',
        required: true,
        description: 'Complete coding instructions for the subagent (or what is new when fork is true).',
      },
      name: nameParameter,
      fork: forkParameter,
      worktree: {
        type: 'boolean',
        description: 'Run the child in an isolated Git worktree without moving the parent session. Defaults to true when the worktree plugin is enabled.',
      },
      base_branch: {
        type: 'string',
        description: 'Optional local Git ref to base the worktree on (defaults to HEAD).',
      },
      branch_name: {
        type: 'string',
        description: 'Optional branch/worktree name to create.',
      },
      ...modelParameters,
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', required: true, const: 'dispatch_code_task' },
          name: { type: 'string', required: true },
          sessionId: { type: 'string', required: true },
          forked: { type: 'boolean', required: true },
          worktree: {
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string', required: true },
              branch: { type: 'string', required: true },
              baseCommit: { type: 'string', required: true },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: value.worktree
          ? `started${value.forked ? ' forked' : ''} code task ${value.name} (sessionId: ${value.sessionId}, branch: ${value.worktree.branch}, worktree: ${value.worktree.path})`
          : `started${value.forked ? ' forked' : ''} code task ${value.name} (sessionId: ${value.sessionId}, shared workspace)`,
      }],
    },
    async execute(args, exec) {
      const parent = exec.agent
      if (!parent) throw new ToolContextUnavailableError('dispatch_code_task requires a calling agent')
      return await spawner.startCodeTask(parent, args, exec.signal)
    },
  }))

  return spawner
}
