/**
 * `dispatch_task` (confined read-only non-code subagent) and `dispatch_code_task`
 * (coding subagent with optional isolated Git worktree creation before step 1).
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import { SessionId, type Session, type SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-shell'
import type {} from '@deepseek-ai/dsh-subagent'
import { defineTool, ToolArgsError, ToolContextUnavailableError, type ToolExecution } from '@deepseek-ai/dsh-tools'
import { getSubagentModelSelection, getSubprocess, getWorktrees, type CreatedWorktreeInfo, type WorktreesServiceLike } from './services.ts'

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

/**
 * What a read-only task may call. `run_code` is the only tool that a session with the `ptc` preset offers, and its
 * programs reach other tools through the same guard and run in the same sandbox.
 */
const isAllowedForReadOnly = (name: string): boolean => name === 'run_code' || READ_ONLY_TOOLS.includes(name)

/** Tools whose programs are held back by the sandbox alone, and not by the name of the tool. */
const COMMAND_TOOLS: readonly string[] = ['bash', 'pwsh', 'run_code']

/**
 * Why a read-only task may not write to this agent, or undefined when it may. A message wakes the one who gets it, also
 * after its work was done, and that one acts with its own permissions. So it may go only to those that the task reports
 * to anyway, and to other read-only tasks. Names mean what they mean for the engine, which looks the name up again.
 */
async function recipientDenial(ctx: Context, agent: Agent, name: string, signal: AbortSignal): Promise<string | undefined> {
  const targetId = await ctx.subagents.resolveName(agent, name, signal)
  const root = ctx.subagents.rootOf(agent)
  if (targetId === root.id) return undefined
  const members = new Map((await ctx.subagents.listDescendants(root.id, signal)).map(entry => [entry.id, entry]))
  const ancestors = new Set([root.id])
  for (let id = members.get(agent.id)?.parentId; id !== undefined && !ancestors.has(id); id = members.get(id)?.parentId) ancestors.add(id)
  if (ancestors.has(targetId)) return undefined
  const target = members.get(targetId)
  // Only a continuable child has a session of ours, where the label brings the limits with it.
  const readOnly = target?.kind === 'child' && target.mode === 'continuable' && target.label.startsWith(TASK_LABEL_PREFIX)
  // The other task reports to its parent, so that one has to be an ancestor of this task too. Otherwise it could pass on
  // a message to a code task that this one may not reach.
  if (readOnly && ancestors.has(target.parentId)) return undefined
  return `Read-only dispatch task may not send a message to ${JSON.stringify(name)}. It can reach only the agents above it, such as "lead", and read-only tasks that one of them started. Report to the agent that started you instead.`
}

/** Why a read-only task may not make this call, or undefined when it may. */
function readOnlyDenial(ctx: Context, agent: Agent, checked: WeakSet<object>, execution: Readonly<ToolExecution>): string | undefined {
  const { name, arguments: args } = execution
  if (!isAllowedForReadOnly(name)) return `Read-only dispatch task may not use ${name}.`
  // Another plugin can allow a call before `recipientDenial` was asked.
  if (name === 'send_message' && !checked.has(execution)) return 'Read-only dispatch task may not send this message, because its recipient was not checked.'
  // An approved request widens the sandbox for one call, without an event that `holdReadOnly` could refuse.
  const wanted = (args as { sandbox_permissions?: unknown } | null | undefined)?.sandbox_permissions
  if (wanted !== undefined && wanted !== 'read-only') return 'Read-only dispatch task may not ask for wider permissions.'
  // Not reachable while `holdReadOnly` works. The engine's setup can also differ from the one the task began in.
  if (COMMAND_TOOLS.includes(name) && (ctx.shell.sandboxMode === undefined || ctx.sandboxPolicy.resolve({ session: agent.session }).mode !== 'read-only')) {
    return `Read-only dispatch task may not use ${name}, because commands do not run in a read-only sandbox here.`
  }
  return undefined
}

/**
 * Keep the sandbox of a read-only task at read-only. Every command, job and program reads its mode from the session's
 * last `sandbox/mode` event, so refusing a wider one covers them all, also while the task works.
 */
function holdReadOnly(ctx: Context, agent: Agent): void {
  const { session } = agent
  // A new task has the mode of its parent. A woken one can have a wider mode from a version that did not refuse it.
  if (ctx.sandboxPolicy.overrideOf(session) !== 'read-only') session.append('sandbox/mode', { mode: 'read-only', source: 'delegation' })
  // `session/event` comes after the event is in the log. An error here keeps it out, and reaches the user as the answer
  // to `/permission`. The engine's terminals refuse a change of mode in the same way.
  agent.ctx.on('internal/dispatch', (_mode, eventName, args) => {
    if (eventName !== 'session/event') return
    const [changed, event] = args as [Session, SessionEvent]
    if (changed !== session || event.type !== 'sandbox/mode' || event.data.mode === 'read-only') return
    throw new Error('This task is read-only, and its sandbox stays read-only. To change files, fork this session and widen the permissions of the fork, or have its parent start a code task.')
  }, { global: true })
}

const WORKTREE_MISSING_MESSAGE
  = 'Git worktree isolation requires Git and the project-picker plugin. Run `bundsh plugin enable project-picker` (and restart), or pass worktree: false to run in the shared workspace.'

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

/**
 * Whether `agent` is a read-only child started by `dispatch_task` (new or cold-resumed). The sandbox mode does not
 * count: a log can hold a wider one, and that must not give the child its other tools back. A session that the user forks
 * from such a child inherits the label but is an ordinary session, not a subagent.
 */
export function isReadOnlyTaskAgent(ctx: Context, agent: Agent): boolean {
  if (readOnlySet(ctx).has(agent.id)) return true
  if (agent.session.header.origin !== 'subagent') return false
  const label = ctx.sessionProjections.getProjections(agent.session, ['subagent']).values.subagent?.label
  return typeof label === 'string' && label.startsWith(TASK_LABEL_PREFIX)
}

/** The engine starts a fork from the last completed turn and, without one, silently gives the child an empty session. */
async function assertForkable(parent: Agent): Promise<void> {
  const events = await parent.session.readEvents()
  if (events.some(event => event.type === 'turn/end')) return
  throw new Error('This session has no completed turn yet, so a fork would inherit nothing. No task was started. Start it without a fork, and put everything it needs in the prompt.')
}

/** Why a worktree cannot be created from the parent's directory, or undefined when it can. */
async function worktreeObstacle(ctx: Context, worktrees: WorktreesServiceLike, parent: Agent, signal: AbortSignal): Promise<string | undefined> {
  try {
    const source = await worktrees.inspectSource(parent.session, signal)
    if (source === undefined) return 'this directory is not in a Git checkout'
    if (source.commit === null) return 'the repository has no commit yet'
    if (source.blocker === 'read-only') return 'this session may not write files'
    if (source.blocker !== null) return 'the root of the Git checkout is outside this session\'s workspace'
    // The engine makes the folder of a worktree with Node.js, which the app from Homebrew and the Docker image lack.
    const path = (await getSubprocess(ctx)?.trustedPathEnv([]))?.PATH
    if (path !== undefined && Bun.which('node', { PATH: path }) === null) return 'Node.js, which makes the worktree, was not found'
    return undefined
  } catch {
    signal.throwIfAborted()
    return 'Git could not read this checkout'
  }
}

const UNCOMMITTED = 'Uncommitted changes in this checkout are not in the worktree.'

/** Tells the child what its parent may not know: the files it sees are not the ones the parent works on. */
const worktreeNotice = (base: string | undefined): string =>
  `You work in a new Git worktree that starts from ${base ?? 'the last commit'}. Uncommitted changes in your parent's checkout are not in it. `
  + 'If a file does not match what the task says, report that to your parent instead of redoing its changes.'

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
  description: 'When true, fork this session through its last completed turn for shared context. The current turn is not included, and a session without a completed turn cannot be forked.',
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
  /** What the caller should know about where the task works. */
  readonly note?: string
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
    if (isReadOnlyTaskAgent(ctx, agent)) {
      // Re-apply sandbox, restriction and guard on every cold resume so reopened read-only tasks never widen scope.
      holdReadOnly(ctx, agent)
      const { tools } = agent.ctx
      tools.restrict({ allow: READ_ONLY_TOOLS.filter(name => tools.getRegistration(name, agent) !== undefined) })
      // A guard cannot wait, and finding the recipient of a message reads sessions.
      const checked = new WeakSet<object>()
      agent.ctx.on('tools/pre-execute', async (execution, next) => {
        if (execution.name === 'send_message') {
          const to = (execution.arguments as { agent?: unknown } | null | undefined)?.agent
          const reason = typeof to === 'string' ? await recipientDenial(ctx, agent, to, execution.signal) : undefined
          if (reason !== undefined) return { kind: 'deny', reason }
          checked.add(execution)
        }
        return await next()
      })
      tools.guard(execution => readOnlyDenial(ctx, agent, checked, execution))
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
      if (fork) await assertForkable(parent)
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
      let useWorktree = args.worktree ?? hasWorktreeOptions
      if (useWorktree && worktrees === undefined) throw new Error(WORKTREE_MISSING_MESSAGE)

      const fork = args.fork === true
      const agentOptions = resolveChildModelOptions(ctx, parent, args, fork)
      if (fork) await assertForkable(parent)
      let note: string | undefined
      // Nobody asked for a worktree, so a directory that cannot have one must not stop the task. The service is there for
      // the user's own choice too. Only the worktree tools of @bundsh/git say that agents may use worktrees unasked.
      const unasked = ctx.tools.getRegistration('enter_worktree', parent) !== undefined
      if (args.worktree === undefined && !hasWorktreeOptions && worktrees !== undefined && unasked) {
        const obstacle = await worktreeObstacle(ctx, worktrees, parent, signal)
        useWorktree = obstacle === undefined
        if (obstacle !== undefined) note = `It has no worktree of its own, because ${obstacle}.`
      }
      if (useWorktree) note = UNCOMMITTED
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
          prompt: [
            { type: 'text', text: args.prompt },
            ...useWorktree ? [{ type: 'text' as const, text: worktreeNotice(args.base_branch) }] : [],
          ],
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
          ...note === undefined ? {} : { note },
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
      + 'Returns immediately. Its result arrives by itself: when nothing else is left to do, end your turn instead of waiting for it.',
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
      + 'A worktree does not contain uncommitted changes: commit them first, or pass worktree: false, when the task depends on them. '
      + 'Prefer this over dispatch_task for editing a repository, running tests, or fixing a bug. '
      + 'Set fork: true to seed it with this conversation\'s completed turns (excluding the current in-flight turn). '
      + 'Returns immediately. Its result arrives by itself: when nothing else is left to do, end your turn instead of waiting for it.',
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
        description: 'Run the child in an isolated Git worktree without moving the parent session. The worktree starts from a commit: uncommitted changes stay behind. Defaults to true when the tool `enter_worktree` is on and this checkout can have one.',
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
          note: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `started${value.forked ? ' forked' : ''} code task ${value.name} (sessionId: ${value.sessionId}, `
          + (value.worktree ? `branch: ${value.worktree.branch}, worktree: ${value.worktree.path})` : 'shared workspace)')
          + (value.note ? `. ${value.note}` : ''),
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
