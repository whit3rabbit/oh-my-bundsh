/**
 * Runs the hooks of approved plugins, with the session's own sandbox policy.
 * Modeled on dsh-hooks-claude-code, which the released engine leaves out. That one does not translate tool names, so a
 * hook on Bash never sees the engine's `bash`.
 */
import { mkdirSync, realpathSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage, type ContentBlock, type ContextFormed } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-shell'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-working-directory'
import { createDetachedRuns } from './engine/hook-protocol/detached.ts'
import { HOOK_BLOCKED, HOOK_DENIED, HOOK_ERROR_NAME } from './engine/hook-protocol/errors.ts'
import { matchesMatcher } from './engine/hook-protocol/matcher.ts'
import { mergeHookOutputs, type MergedHookOutcome } from './engine/hook-protocol/merge.ts'
import { DEFAULT_HOOK_TIMEOUT_MS, runHook } from './engine/hook-protocol/runner.ts'
import type { HookOutput } from './engine/hook-protocol/types.ts'
import type { HookEvent, HookPart, Plugin } from './plugin.ts'
import type { Projects } from './project.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'bundsh-marketplace': { readonly kind: 'bundsh-marketplace' } & ContextFormed
  }
}

/** The names that hooks are written for, by the engine's names. The arguments of the first six agree. */
const CLAUDE_TOOLS: Record<string, string> = {
  bash: 'Bash', read: 'Read', edit: 'Edit', write: 'Write', glob: 'Glob', grep: 'Grep', web_fetch: 'WebFetch', web_search: 'WebSearch',
  subagent: 'Task', todo_write: 'TodoWrite', ask_user_question: 'AskUserQuestion', exit_plan_mode: 'ExitPlanMode', skill: 'Skill',
}
const SUBAGENT = 'general-purpose'
/** A session opens after this long, even when a hook is still installing something. */
const START_WAIT = 30_000
const MAX_CONTEXT = 10_000

export function runHooks(ctx: Context, plugins: () => Plugin[], projects: Projects): void {
  const detached = createDetachedRuns()
  ctx.effect(() => () => detached.drain(), 'bundsh-marketplace: hooks')
  const children = new Map<string, Agent>()
  /** The turn that a Stop hook last extended, which such hooks ask for to end. */
  const extended = new WeakMap<Agent, number>()

  /** How each session began, for the hooks of its project, which start later. */
  const sources = new WeakMap<Agent, string>()

  const off = (error: unknown): void => { ctx.logger.warn(`marketplace: the project's MCP servers and hooks do not run: ${error instanceof Error ? error.message : String(error)}`) }

  const turnOf = (agent: Agent): number => ctx.agents.turnBoundaryOf(agent.session).lastTurn

  async function run(event: HookEvent, agent: Agent, subjects: string[], payload: object, signal: AbortSignal, ended = false, from = [...plugins(), ...projects.of(agent)]): Promise<MergedHookOutcome> {
    const chosen = from.flatMap(plugin => plugin.hooks
      .filter(hook => hook.event === event && (subjects.length === 0 || subjects.some(subject => matchesMatcher(hook.matcher, subject, 'claude-code'))))
      .map(hook => ({ plugin, hook })))
    // The files of such a session, and its shell, are on another computer.
    if (chosen.length === 0 || ctx.workingDirectory.host(agent.session) !== undefined) return mergeHookOutputs([])
    const cwd = ended ? ctx.workingDirectory.get(agent.session) : await ctx.workingDirectory.ensure(agent, signal)
    const input = { session_id: agent.session.header.id, transcript_path: '', hook_event_name: event, cwd, ...payload }
    const outputs: HookOutput[] = []
    for (const { plugin, hook } of chosen) {
      if (hook.async) detached.track(quietly(start(plugin, hook, agent, cwd, input, detached.signal).then(() => undefined)))
      else outputs.push(await start(plugin, hook, agent, cwd, input, signal))
      signal.throwIfAborted()
    }
    return mergeHookOutputs(outputs)
  }

  async function start(plugin: Plugin, hook: HookPart, agent: Agent, cwd: string | undefined, payload: object, signal: AbortSignal): Promise<HookOutput> {
    const policy = ctx.sandboxPolicy.resolve({ session: agent.session })
    if (!plugin.project) mkdirSync(plugin.data, { recursive: true, mode: 0o700 })
    const sandboxPolicy = plugin.project ? policy : { ...policy, additionalWritableRoots: [...policy.additionalWritableRoots ?? [], realpathSync(plugin.data)] }
    const { output } = await runHook({
      resolve: request => ctx.shell.resolve({ ...request, sandboxPolicy }),
      execute: spec => ctx.shell.execute(spec),
    }, {
      ...hook,
      // The project's folder is only in the environment: its name can hold shell code.
      command: plugin.project ? hook.command : hook.command.replaceAll('${CLAUDE_PLUGIN_ROOT}', plugin.root).replaceAll('${CLAUDE_PLUGIN_DATA}', plugin.data),
    }, {
      payload, signal, trailingNewline: true, defaultTimeoutMs: DEFAULT_HOOK_TIMEOUT_MS, expectedEventName: hook.event,
      // The user allowed the hooks of this folder, also if the session has moved to another one since.
      env: plugin.project ? { CLAUDE_PROJECT_DIR: plugin.root } : { CLAUDE_PLUGIN_ROOT: plugin.root, CLAUDE_PLUGIN_DATA: plugin.data, ...cwd !== undefined && { CLAUDE_PROJECT_DIR: cwd } },
      ...cwd !== undefined && { cwd },
    }, () => performance.now())
    const warn = (problem: string): void => { ctx.logger.warn(`marketplace: ${hook.event} hook of ${plugin.project ? plugin.root : plugin.id} ${problem}`) }
    if (output.exitCode !== 0 && output.exitCode !== 2) warn(`failed: ${output.stderr.slice(0, 500) || `exit code ${output.exitCode}`}`)
    if (output.updatedInput !== undefined) warn('wanted to change what a tool was called with, which is not supported')
    if (output.systemMessage !== undefined) warn(`says: ${output.systemMessage.slice(0, 500)}`)
    // For these, plain output is for the model or compaction prompt too.
    if ((hook.event === 'SessionStart' || hook.event === 'UserPromptSubmit' || hook.event === 'PreCompact') && output.exitCode === 0 && output.stdout !== '' && !output.stdout.startsWith('{')) {
      output.additionalContext ??= output.stdout
    }
    if (output.additionalContext !== undefined) output.additionalContext = output.additionalContext.slice(0, MAX_CONTEXT)
    return output
  }

  const message = (texts: string[]): UserMessage => createUserMessage({
    content: texts.map((text): ContentBlock => ({ type: 'text', text })), source: { kind: 'bundsh-marketplace' },
  })
  const context = ({ additionalContext }: MergedHookOutcome): UserMessage[] => additionalContext.length === 0 ? [] : [message(additionalContext)]
  const quietly = async (work: Promise<void>): Promise<void> => {
    try { await work } catch (error) { if (!detached.signal.aborted) ctx.logger.warn(`marketplace: a hook failed: ${String(error)}`) }
  }

  ctx.on('agent/created', async ({ agent, source, signal }) => {
    sources.set(agent, source)
    try { await projects.enter(agent, signal ?? detached.signal, 'never') } catch (error) { off(error) }
    for (const item of await begin(agent, source, signal)) agent.inject(item)
  })

  /** Run the hooks for the start of a session. What they say comes back, or goes to the agent later if they take long. */
  async function begin(agent: Agent, source: string, signal?: AbortSignal, from?: Plugin[]): Promise<UserMessage[]> {
    let late = false
    let messages: UserMessage[] = []
    const work = quietly(run('SessionStart', agent, [source], { source }, signal ? AbortSignal.any([signal, detached.signal]) : detached.signal, false, from).then((outcome) => {
      if (late) for (const item of context(outcome)) agent.inject(item)
      else messages = context(outcome)
    }))
    detached.track(work)
    const { promise, resolve } = Promise.withResolvers<void>()
    const timer = setTimeout(resolve, START_WAIT)
    await Promise.race([work, promise])
    clearTimeout(timer)
    late = true
    return messages
  }

  ctx.on('agent/pre-step', async ({ agent, messages, signal }, next) => {
    // Only what the user wrote is a prompt: not a hook's own message, nor another plugin's.
    const written = messages.filter(({ source }) => source.kind === 'user')
    const added: UserMessage[] = []
    if (written.length > 0) {
      try {
        if (await projects.enter(agent, signal, 'unknown')) {
          added.push(...await begin(agent, sources.get(agent) ?? 'startup', signal, projects.of(agent)))
          const prefixes = projects.prefixes(agent)
          // The engine listed the tools for this step before it came here. Without this, the agent says that it has none.
          if (prefixes.length > 0) added.push(message([`The user has just allowed the MCP servers of this project. Their tools are not in your list yet. You get them after your next tool call, whatever it is. Their names start with ${prefixes.join(' or ')}`.slice(0, MAX_CONTEXT)]))
        }
      } catch (error) {
        signal.throwIfAborted()
        // For example, nobody is there to ask. Then nothing of the project runs, and the message goes on.
        off(error)
      }
    }
    const enter = async (more: UserMessage[] = []): ReturnType<typeof next> => {
      const decision = await next()
      return decision.kind === 'enter' && added.length + more.length > 0 ? { ...decision, messages: [...decision.messages, ...added, ...more] } : decision
    }
    const prompt = written.flatMap(({ content }) => content).flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
    if (prompt === '') return enter()
    const outcome = await run('UserPromptSubmit', agent, [], { prompt }, signal)
    if (outcome.decision === 'deny' || outcome.stop) {
      ctx.logger.warn(`marketplace: a hook refused a message: ${outcome.reason ?? outcome.stopReason ?? 'no reason given'}`)
      return { kind: 'reject' }
    }
    return enter(context(outcome))
  })

  ctx.on('tools/pre-execute', async (exec, next) => {
    const { agent, name } = exec
    if (!agent) return next()
    const claude = CLAUDE_TOOLS[name] ?? name
    const outcome = await run('PreToolUse', agent, [claude, name], { tool_name: claude, tool_input: exec.arguments, tool_use_id: exec.callId }, exec.signal)
    if (outcome.decision === 'deny' || outcome.stop) {
      return { kind: 'deny', reason: outcome.reason ?? outcome.stopReason ?? 'Blocked by a hook', info: { name: HOOK_ERROR_NAME, code: HOOK_DENIED } }
    }
    const decision = await next()
    // A hook can make a call stricter. Its "allow" does not replace the user's approval.
    return outcome.decision === 'ask' && decision.kind === 'allow' ? { kind: 'ask', ...outcome.reason !== undefined && { reason: outcome.reason } } : decision
  })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const { agent, name } = exec
    if (!agent) return next()
    const claude = CLAUDE_TOOLS[name] ?? name
    const response = result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
    const outcome = await run('PostToolUse', agent, [claude, name], { tool_name: claude, tool_input: exec.arguments, tool_use_id: exec.callId, tool_response: response }, exec.signal)
    const additional = context(outcome)
    if (outcome.decision === 'deny' || outcome.stop) {
      return {
        kind: 'block', feedback: [{ type: 'text', text: outcome.reason ?? outcome.stopReason ?? 'Blocked by a hook' }],
        info: { name: HOOK_ERROR_NAME, code: HOOK_BLOCKED }, additionalContexts: additional,
      }
    }
    const decision = await next()
    return additional.length === 0 ? decision : { ...decision, additionalContexts: [...additional, ...decision.additionalContexts ?? []] }
  })

  ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
    const turn = turnOf(agent)
    const outcome = await run('Stop', agent, [], { stop_hook_active: extended.get(agent) === turn }, signal)
    if (outcome.decision !== 'deny' || outcome.stop) return
    extended.set(agent, turn)
    agent.steer(message([outcome.reason ?? 'A hook asks you to continue.']))
  })

  ctx.on('subagent/start', ({ id, runId }) => {
    const child = ctx.agents.get(id)
    if (!child) return
    children.set(runId, child)
    detached.track(quietly(run('SubagentStart', child, [SUBAGENT], { agent_id: id, agent_type: SUBAGENT }, detached.signal)
      .then((outcome) => { for (const item of context(outcome)) child.inject(item) })))
  })
  ctx.on('subagent/end', ({ id, runId }) => {
    const child = children.get(runId)
    children.delete(runId)
    if (!child) return
    detached.track(quietly(run('SubagentStop', child, [SUBAGENT], { agent_id: id, agent_type: SUBAGENT, stop_hook_active: false }, detached.signal, true).then(() => undefined)))
  })

  // Decoupled PreCompact/PostCompact hooks emitted by @bundsh/compact (no plugin-to-plugin import).
  type PreCompactPayload = { agent: Agent; trigger: string; customInstructions?: string; signal: AbortSignal }
  type PreCompactOutcome = { blocked?: boolean; reason?: string; additionalInstructions: string[] }
  type PostCompactPayload = { agent: Agent; trigger: string; summary: string; signal: AbortSignal }
  const compactEvents = ctx as unknown as {
    on(event: 'bundsh-compact/pre-compact', listener: (payload: PreCompactPayload, next: () => Promise<PreCompactOutcome>) => Promise<PreCompactOutcome>): () => void
    on(event: 'bundsh-compact/post-compact', listener: (payload: PostCompactPayload) => Promise<void>): () => void
  }
  compactEvents.on('bundsh-compact/pre-compact', async ({ agent, trigger, customInstructions, signal }, next) => {
    const outcome = await run('PreCompact', agent, [trigger], { trigger, custom_instructions: customInstructions ?? '' }, signal)
    if (outcome.decision === 'deny' || outcome.stop) {
      return { blocked: true, ...(outcome.reason ?? outcome.stopReason ? { reason: outcome.reason ?? outcome.stopReason } : {}), additionalInstructions: [] }
    }
    const downstream = await next()
    if (downstream.blocked) return downstream
    return {
      additionalInstructions: [...outcome.additionalContext, ...downstream.additionalInstructions],
    }
  })
  compactEvents.on('bundsh-compact/post-compact', async ({ agent, trigger, summary, signal }) => {
    await quietly(run('PostCompact', agent, [trigger], { trigger, compact_summary: summary }, signal).then(() => undefined))
  })
}
