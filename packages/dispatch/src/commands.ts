/** Slash commands: `/team [on|off|status]`, `/agents`, `/talk <target> <message>`, and `/fork`. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-team'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-subagent'
import {
  deliverToAuthorizedSession,
  extractMentionedSessionId,
  resolveAuthorizedSession,
  type SessionReferenceTracker,
} from './sessions.ts'
import type { DispatchSpawner } from './spawn.ts'
import { truncate } from './text.ts'

export interface ParsedForkArgs {
  readonly readOnly: boolean
  readonly worktree?: boolean
  readonly name?: string
  readonly branch?: string
  readonly from?: string
  readonly prompt: string
}

/**
 * Parse `/fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>`.
 * Returns `{ error }` on invalid flags, missing values, conflicting modes, or empty prompt.
 */
export function parseForkArgs(rawInput: string): ParsedForkArgs | { readonly error: string } {
  let rest = rawInput.trim()
  if (rest.length === 0) {
    return { error: 'Usage: /fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>' }
  }

  let readOnly = false
  let worktree: boolean | undefined
  let name: string | undefined
  let branch: string | undefined
  let from: string | undefined

  const takeToken = (): { token: string; remainder: string } => {
    const idx = rest.search(/\s/u)
    if (idx === -1) return { token: rest, remainder: '' }
    return { token: rest.slice(0, idx), remainder: rest.slice(idx).trimStart() }
  }

  while (rest.startsWith('-')) {
    const { token, remainder } = takeToken()
    rest = remainder
    if (token === '--') break
    if (token === '--ro' || token === '--read-only') {
      readOnly = true
      continue
    }
    if (token === '--worktree' || token === '-w') {
      worktree = true
      continue
    }
    const eq = token.indexOf('=')
    const flag = eq >= 0 ? token.slice(0, eq) : token
    const readValue = (): string | undefined => {
      if (eq >= 0) {
        const inline = token.slice(eq + 1).trim()
        return inline.length > 0 ? inline : undefined
      }
      if (rest.length === 0) return undefined
      const next = takeToken()
      if (next.token.startsWith('-')) return undefined
      rest = next.remainder
      return next.token.length > 0 ? next.token : undefined
    }
    if (flag === '--name') {
      const value = readValue()
      if (!value) return { error: 'Missing value for --name.' }
      name = value
    } else if (flag === '--branch') {
      const value = readValue()
      if (!value) return { error: 'Missing value for --branch.' }
      branch = value
      worktree = true
    } else if (flag === '--from') {
      const value = readValue()
      if (!value) return { error: 'Missing value for --from.' }
      from = value
      worktree = true
    } else {
      return { error: `Unknown flag "${token}". Usage: /fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>` }
    }
  }

  if (readOnly && (worktree === true || branch !== undefined || from !== undefined)) {
    return { error: 'Cannot combine --ro with --worktree, --branch, or --from.' }
  }
  const prompt = rest.trim()
  if (prompt.length === 0) {
    return { error: 'Missing prompt. Usage: /fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>' }
  }
  return {
    readOnly,
    ...worktree === undefined ? {} : { worktree },
    ...name === undefined ? {} : { name },
    ...branch === undefined ? {} : { branch },
    ...from === undefined ? {} : { from },
    prompt,
  }
}

function deriveForkTitle(prompt: string): string {
  return truncate(prompt.replace(/\s+/gu, ' ').trim().split(' ').slice(0, 5).join(' '), 40)
}

/** Split `/talk` input into `<target>` and `<message>`, preserving `@[label with spaces](dsh-session:...)`. */
export function parseTalkArgs(rawInput: string): { target: string; message: string } | undefined {
  const input = rawInput.trim()
  if (input.length === 0) return undefined
  const mentionMatch = /^(@\[(?:\\.|[^\\\]])*\]\(dsh-session:[^\s)]*\))\s+([\s\S]+)$/u.exec(input)
  if (mentionMatch?.[1] && mentionMatch[2]) {
    return { target: mentionMatch[1], message: mentionMatch[2].trim() }
  }
  const space = input.search(/\s/u)
  if (space <= 0) return undefined
  const target = input.slice(0, space)
  const message = input.slice(space + 1).trim()
  if (message.length === 0) return undefined
  return { target, message }
}

export function registerCommands(ctx: Context, tracker: SessionReferenceTracker, spawner: DispatchSpawner): void {
  ctx.commands.register({
    name: 'team',
    description: 'Toggle or inspect Agent Teams mode on this session',
    input: { hint: 'on | off | status' },
    async handler({ agent, rawInput, signal }) {
      const teams = ctx.get('agentTeams')
      if (teams === undefined) {
        return { kind: 'error', text: 'Agent Teams service is not available.' }
      }
      const mode = rawInput.trim().toLowerCase()
      try {
        if (mode === '' || mode === 'status') {
          const enabled = teams.isEnabled(agent)
          if (!enabled) return { kind: 'success', text: 'Team mode is off. Use /team on to enable the shared task board.' }
          const tasks = teams.listTasks(agent)
          return { kind: 'success', text: `Team mode is on (${tasks.length} task${tasks.length === 1 ? '' : 's'}).` }
        }
        if (mode === 'on' || mode === 'off') {
          await teams.setEnabled(agent, mode === 'on', signal)
          return { kind: 'success', text: `Team mode turned ${mode}.` }
        }
        return { kind: 'error', text: 'Usage: /team [on|off|status]' }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })

  ctx.commands.register({
    name: 'agents',
    description: 'List capacity and agents in this session\'s subagent tree',
    async handler({ agent, signal }) {
      try {
        const root = ctx.subagents.rootOf(agent)
        const capacity = ctx.subagents.capacityOf(agent)
        const entries = await ctx.subagents.listDescendants(root.id, signal)
        const rootStatus = ctx.agents.get(root.id)?.status === 'running' ? 'running' : 'inactive'
        const lines = [
          `Subagent capacity: running=${capacity.running}, limit=${capacity.limit}`,
          `lead [${rootStatus}] — root agent`,
        ]
        for (const entry of entries) {
          const name = entry.path ?? entry.id
          if (entry.kind === 'diagnostic') {
            lines.push(`${name} [${entry.reason}]`)
          } else if (entry.mode === 'continuable') {
            const status = ctx.agents.get(entry.id)?.status === 'running' ? 'running' : 'inactive'
            lines.push(`${name} [${status}]${entry.label ? ` — ${entry.label}` : ''}`)
          }
        }
        return { kind: 'success', text: lines.join('\n') }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })

  ctx.commands.register({
    name: 'talk',
    description: 'Send a message to a subagent, @-mentioned session, or same-workspace session',
    input: { hint: '<agent-name | @mention | session-id> <message>' },
    async handler({ agent, rawInput, signal }) {
      const parsed = parseTalkArgs(rawInput)
      if (!parsed) {
        return { kind: 'error', text: 'Usage: /talk <agent-name | @mention | session-id> <message>' }
      }
      try {
        // Explicit user-typed `/talk @[label](dsh-session:...)` authorizes delivery, but only records after success.
        const mention = extractMentionedSessionId(parsed.target)
        const resolved = await resolveAuthorizedSession(ctx, tracker, agent, parsed.target, signal, {
          allowExplicitMention: mention !== undefined,
        })
        const receipt = await deliverToAuthorizedSession(ctx, agent, resolved, parsed.message, signal, { kind: 'user' })
        if (mention !== undefined) tracker.record(agent.id, mention.sessionId, mention.label)
        return {
          kind: 'success',
          text: `Delivered to ${resolved.label} (${receipt.route}, messageId: ${receipt.messageId}).`,
        }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })

  ctx.commands.register({
    name: 'fork',
    description: 'Fork this session through its last completed turn with a background task that reports back',
    input: { hint: '[--ro | --worktree] [--name <name>] <prompt>' },
    async handler({ agent, rawInput, signal }) {
      const parsed = parseForkArgs(rawInput)
      if ('error' in parsed) {
        return { kind: 'error', text: parsed.error }
      }
      const title = deriveForkTitle(parsed.prompt)
      try {
        if (parsed.readOnly) {
          const started = await spawner.startTask(agent, {
            title,
            prompt: parsed.prompt,
            fork: true,
            ...parsed.name === undefined ? {} : { name: parsed.name },
          }, signal)
          return {
            kind: 'success',
            text: `Forked read-only task ${started.name} (sessionId: ${started.sessionId}). It will report back here when finished.`,
          }
        }
        const started = await spawner.startCodeTask(agent, {
          title,
          prompt: parsed.prompt,
          fork: true,
          worktree: parsed.worktree ?? false,
          ...parsed.name === undefined ? {} : { name: parsed.name },
          ...parsed.branch === undefined ? {} : { branch_name: parsed.branch },
          ...parsed.from === undefined ? {} : { base_branch: parsed.from },
        }, signal)
        const location = started.worktree
          ? `branch: ${started.worktree.branch}, worktree: ${started.worktree.path}`
          : 'shared workspace'
        return {
          kind: 'success',
          text: `Forked code task ${started.name} (sessionId: ${started.sessionId}, ${location}). ${started.note ? `${started.note} ` : ''}It will report back here when finished.`,
        }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })
}
