/**
 * `read_transcript`: blocking wait until a target agent/session goes idle (up to `max_wait_seconds`),
 * compact live progress summaries (`format: 'auto'` while running), bounded full transcripts,
 * and provenance banners for forked/inherited sessions.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-subagent'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { DispatchConfig } from './services.ts'
import { resolveAuthorizedSession, type SessionReferenceTracker } from './sessions.ts'

export interface TranscriptFormatInput {
  readonly name: string
  readonly label: string
  readonly status: 'running' | 'inactive'
  readonly events: readonly SessionEvent[]
  readonly inheritedEventCount: number
  readonly parentSession?: string
}

const PROGRESS_TEXT_CAP = 120
const TOOL_RESULT_CHAR_CAP = 1500

function provenanceBanner(inheritedEventCount: number, parentSession?: string): string | undefined {
  if (inheritedEventCount <= 0) return undefined
  const origin = parentSession ? ` from parent session ${parentSession}` : ''
  return `[PROVENANCE: First ${inheritedEventCount} event(s) were inherited${origin}; turns below reflect both inherited and child-authored activity.]`
}

function collapseText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim()
}

function truncateChars(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 3))}...`
}

function textBlocksOf(content: readonly { type: string; text?: string }[]): string {
  return content
    .flatMap(block => block.type === 'text' && typeof block.text === 'string' ? [block.text] : [])
    .join('\n')
    .trim()
}

/**
 * Compact running summary modeled on Claude Code's `formatTranscriptProgress`.
 * Counts assistant turns and shows the active tool call or a 120-char preview of the latest text.
 */
export function formatProgressSummary(input: TranscriptFormatInput): string {
  let assistantTurns = 0
  let latestText: string | undefined
  const completedToolCalls = new Set<string>()
  const toolCalls: { id: string; name: string }[] = []
  const startIndex = Math.max(0, input.inheritedEventCount)

  for (let i = startIndex; i < input.events.length; i++) {
    const event = input.events[i]
    if (!event) continue
    if (event.type === 'assistant/message') {
      const text = textBlocksOf(event.data.message.content as readonly { type: string; text?: string }[])
      const hasToolCall = event.data.message.content.some(block => block.type === 'tool-call')
      if (text.length > 0 || hasToolCall) assistantTurns++
      if (text.length > 0) latestText = text
    } else if (event.type === 'tool/call') {
      toolCalls.push({ id: event.data.callId, name: event.data.name })
    } else if (event.type === 'tool/result') {
      completedToolCalls.add(event.data.message.toolCallId)
    }
  }

  let latest = 'working...'
  const pendingCall = toolCalls.findLast(call => !completedToolCalls.has(call.id))
  if (pendingCall !== undefined) {
    latest = `(calling ${pendingCall.name})`
  } else if (latestText !== undefined) {
    latest = truncateChars(collapseText(latestText), PROGRESS_TEXT_CAP)
  }

  const lines: string[] = []
  const banner = provenanceBanner(input.inheritedEventCount, input.parentSession)
  if (banner) lines.push(banner)
  const turnWord = assistantTurns === 1 ? 'turn' : 'turns'
  lines.push(`Session "${input.label}" (${input.name}): ${input.status}`)
  lines.push(`${assistantTurns} assistant ${turnWord} so far. Latest: ${latest}`)
  lines.push('')
  lines.push('Call read_transcript again to wait for completion, or pass format: "full" to see the transcript so far.')
  return lines.join('\n')
}

export interface FullTranscriptInput extends TranscriptFormatInput {
  readonly tailTurns: number
  readonly maxBytes: number
}

/**
 * Render the last `tailTurns` user/assistant/tool exchanges within a UTF-8 byte cap.
 * Raw reasoning blocks are excluded to save context tokens.
 */
export function formatFullTranscript(input: FullTranscriptInput): string {
  const turns: string[] = []
  let current: string[] = []
  let lastTurnReason: string | undefined

  const flush = (): void => {
    if (current.length > 0) {
      turns.push(current.join('\n'))
      current = []
    }
  }

  for (const event of input.events) {
    if (event.type === 'turn/start') {
      flush()
    } else if (event.type === 'turn/end') {
      lastTurnReason = event.data.reason.kind
      if (event.data.reason.kind === 'error') {
        current.push(`[turn error: ${event.data.reason.error.message}]`)
      }
      flush()
    } else if (event.type === 'user/message') {
      const text = textBlocksOf(event.data.content as readonly { type: string; text?: string }[])
      if (text.length > 0 && !text.startsWith('<system-reminder>')) current.push(`USER: ${text}`)
    } else if (event.type === 'assistant/message') {
      const text = textBlocksOf(event.data.message.content as readonly { type: string; text?: string }[])
      if (text.length > 0) current.push(`ASSISTANT: ${text}`)
      for (const block of event.data.message.content) {
        if (block.type === 'tool-call') {
          const argsPreview = truncateChars(collapseText(block.arguments), 200)
          current.push(`TOOL CALL ${block.name}(${argsPreview})`)
        }
      }
    } else if (event.type === 'tool/result') {
      const text = textBlocksOf(event.data.message.content as readonly { type: string; text?: string }[])
      const prefix = event.data.error ? `TOOL ERROR (${event.data.error.code}): ` : 'TOOL RESULT: '
      current.push(`${prefix}${truncateChars(text, TOOL_RESULT_CHAR_CAP)}`)
    }
  }
  flush()

  const headerLines: string[] = []
  const banner = provenanceBanner(input.inheritedEventCount, input.parentSession)
  if (banner) headerLines.push(banner)
  const reasonSuffix = lastTurnReason ? `, last turn: ${lastTurnReason}` : ''
  headerLines.push(`Session "${input.label}" (${input.name}): ${input.status}${reasonSuffix}`)

  const selected = turns.slice(-input.tailTurns)
  const omittedTurns = turns.length - selected.length
  const header = headerLines.join('\n')
  const omittedNote = omittedTurns > 0 ? `[... ${omittedTurns} earlier turn(s) omitted ...]` : undefined
  const byteTruncNote = '[... earlier output truncated to fit byte budget ...]'

  const bodyParts: string[] = []
  const headerBytes = Buffer.byteLength(header, 'utf8')
  const fixedOverhead = headerBytes + (omittedNote ? Buffer.byteLength(omittedNote, 'utf8') + 2 : 0)
  // Reserve space for the byte-truncation notice upfront so final output never exceeds maxBytes.
  const reservedWithNotice = fixedOverhead + (omittedNote ? 0 : Buffer.byteLength(byteTruncNote, 'utf8') + 2)
  let bytesUsed = fixedOverhead
  let truncatedByBytes = false
  for (let i = selected.length - 1; i >= 0; i--) {
    const turn = selected[i]!
    const cost = Buffer.byteLength(turn, 'utf8') + 2
    const wouldNeedNotice = !omittedNote && i > 0
    const limit = wouldNeedNotice ? input.maxBytes - (reservedWithNotice - fixedOverhead) : input.maxBytes
    if (bytesUsed + cost > limit) {
      if (bodyParts.length === 0) {
        const prefix = `[... truncated to ${input.maxBytes} bytes ...]\n`
        const remaining = Math.max(0, input.maxBytes - fixedOverhead - 2 - Buffer.byteLength(prefix, 'utf8'))
        bodyParts.unshift(`${prefix}${sliceUtf8Tail(turn, remaining)}`)
      }
      truncatedByBytes = true
      break
    }
    bodyParts.unshift(turn)
    bytesUsed += cost
  }

  const out: string[] = [header]
  if (omittedNote) out.push(omittedNote)
  else if (truncatedByBytes && !bodyParts[0]?.startsWith('[... truncated')) out.push(byteTruncNote)
  if (bodyParts.length === 0) out.push('(no messages yet)')
  else out.push(...bodyParts)
  return out.join('\n\n')
}

function sliceUtf8Tail(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return ''
  const buf = Buffer.from(text, 'utf8')
  if (buf.length <= maxBytes) return text
  return buf.subarray(buf.length - maxBytes).toString('utf8').replace(/^\uFFFD+/u, '')
}

/** Race-free wait until `targetId` leaves `'running'`, settles, is disposed, times out, or aborts. */
export function waitForTargetIdle(
  ctx: Context,
  targetId: SessionId,
  maxWaitSeconds: number,
  signal: AbortSignal,
  lifetime: AbortSignal,
): Promise<void> {
  if (maxWaitSeconds <= 0 || ctx.agents.get(targetId)?.status !== 'running') {
    return Promise.resolve()
  }
  lifetime.throwIfAborted()
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (cb: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      offEnd()
      offStatus()
      offDisposed()
      signal.removeEventListener('abort', onAbort)
      lifetime.removeEventListener('abort', onUnload)
      cb()
    }
    const onDone = (): void => { finish(resolve) }
    const onAbort = (): void => { finish(() => { reject(signal.reason) }) }
    const onUnload = (): void => { finish(() => { reject(lifetime.reason) }) }

    const offEnd = ctx.on('subagent/end', (info) => {
      if (info.id === targetId) onDone()
    }, { global: true })
    const offStatus = ctx.on('agent/status', ({ agent, status }) => {
      if (agent.id === targetId && status !== 'running') onDone()
    }, { global: true })
    const offDisposed = ctx.on('agent/disposed', ({ agent }) => {
      if (agent.id === targetId) onDone()
    }, { global: true })
    signal.addEventListener('abort', onAbort, { once: true })
    lifetime.addEventListener('abort', onUnload, { once: true })
    const timer = setTimeout(onDone, maxWaitSeconds * 1000)

    // Re-check after subscribing so a transition cannot slip between check and listen.
    if (signal.aborted) onAbort()
    else if (lifetime.aborted) onUnload()
    else if (ctx.agents.get(targetId)?.status !== 'running') onDone()
  })
}

export function registerTranscriptTool(
  ctx: Context,
  config: DispatchConfig,
  tracker: SessionReferenceTracker,
): void {
  const lifetime = new AbortController()
  ctx.effect(() => () => {
    lifetime.abort(new Error('The dispatch plugin was unloaded.'))
  }, 'bundsh-dispatch.transcript-waits')

  ctx.tools.register(defineTool({
    name: 'read_transcript',
    host: 'independent',
    description:
      'Wait for a subagent or authorized session to finish (up to max_wait_seconds, default 30; 0 returns immediately) and read its status or transcript. '
      + 'In format "auto" (default), returns a compact progress summary while running and the bounded recent transcript when inactive. '
      + 'Use format "full" to inspect recent turns even while running.',
    parameters: {
      agent: {
        type: 'string',
        required: true,
        description: 'Target subagent name from list_agents, @label, dsh-session: URI, or Session ID.',
      },
      max_wait_seconds: {
        type: 'integer',
        description: `Maximum seconds to wait for a running target to become idle (0-300, default ${config.defaultWaitSeconds}).`,
      },
      format: {
        type: 'string',
        enum: ['auto', 'full'],
        description: '"auto" (default) summarizes while running and shows recent turns when done; "full" always shows recent turns.',
      },
      tail_turns: {
        type: 'integer',
        description: 'Maximum number of recent turns to include in full output (1-50, default 10).',
      },
    },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string', required: true },
          status: { type: 'string', required: true, enum: ['running', 'inactive'] },
          text: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    async execute(args, exec) {
      const caller = exec.agent
      if (!caller) throw new ToolContextUnavailableError('read_transcript requires a calling agent')
      const maxWait = args.max_wait_seconds ?? config.defaultWaitSeconds
      if (!Number.isSafeInteger(maxWait) || maxWait < 0 || maxWait > 300) {
        throw new ToolArgsError(['max_wait_seconds must be an integer between 0 and 300'])
      }
      const tailTurns = args.tail_turns ?? 10
      if (!Number.isSafeInteger(tailTurns) || tailTurns < 1 || tailTurns > 50) {
        throw new ToolArgsError(['tail_turns must be an integer between 1 and 50'])
      }
      const format = args.format ?? 'auto'
      const resolved = await resolveAuthorizedSession(ctx, tracker, caller, args.agent, exec.signal)
      // Avoid self-deadlock: the caller is always 'running' while executing this tool call.
      if (resolved.sessionId !== caller.id) {
        await waitForTargetIdle(ctx, resolved.sessionId, maxWait, exec.signal, lifetime.signal)
      }

      const snapshot = await ctx.sessionQuery.readSession(resolved.sessionId)
      const status: 'running' | 'inactive' = ctx.agents.get(resolved.sessionId)?.status === 'running'
        ? 'running'
        : 'inactive'
      const base: TranscriptFormatInput = {
        name: args.agent,
        label: resolved.label,
        status,
        events: snapshot.events,
        inheritedEventCount: snapshot.inheritedEventCount,
        ...snapshot.session.parentSession === undefined ? {} : { parentSession: snapshot.session.parentSession },
      }
      const text = format === 'auto' && status === 'running'
        ? formatProgressSummary(base)
        : formatFullTranscript({ ...base, tailTurns, maxBytes: config.maxTranscriptBytes })
      return { sessionId: resolved.sessionId, status, text }
    },
  }))
}
