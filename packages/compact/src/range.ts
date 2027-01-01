/**
 * Surface range selection (reactive tail retention with full-summary fallback),
 * tool-call/result balancing, replay reconstruction, tool-result shortening,
 * and recent-dialogue quoting.
 */
import {
  isCompactCheckpointSource,
  ManualCompactionError,
  toolPairingBalancedAfter,
  toolPairingBalancedBefore,
} from '@deepseek-ai/dsh-compaction'
import {
  freezeMessage,
  type ContentBlock,
  type Message,
  type ToolResultMessage,
  type ToolSchema,
} from '@deepseek-ai/dsh-llm'
import {
  SessionSeq,
  type EpochHeader,
  type Session,
  type SessionEvent,
} from '@deepseek-ai/dsh-session'
import type { TokenMeasurement } from '@deepseek-ai/dsh-token-meter'
import { disarmLabels } from './prompt.ts'

export interface ToolResultLimits {
  readonly thresholdChars: number
  readonly headChars: number
  readonly tailChars: number
}

export const DEFAULT_TOOL_RESULT_LIMITS: ToolResultLimits = {
  thresholdChars: 2048,
  headChars: 1536,
  tailChars: 448,
}

const CHARS_PER_TOKEN = 4
const BLOCK_OVERHEAD = 4
const ROLE_OVERHEAD = 4
const PRUNE_MARKER = '\n\n[... tool result middle pruned ...]\n\n'

export const OMISSION_NOTE_TEXT = '[... earlier messages omitted ...]'
export const OMISSION_NOTE_TOKENS = Math.ceil(OMISSION_NOTE_TEXT.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD + ROLE_OVERHEAD

export function estimateTextTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD + ROLE_OVERHEAD
}

export function estimateToolsTokens(header: EpochHeader | undefined): number {
  if (header?.tools === undefined || header.tools.length === 0) return 0
  return Math.ceil(JSON.stringify(header.tools).length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
}

export interface CompactionEntryState {
  readonly openTurn: number | null
  readonly unmatchedCompactionStart: SessionEvent<'compaction/start'> | undefined
  readonly latestEndSeedSeq: SessionSeq | undefined
}

export interface SurfaceRangeSelection {
  readonly start: SessionSeq
  readonly end: SessionSeq
  readonly startIdx: number
  readonly endIdx: number
  readonly shadowedSeqs: readonly SessionSeq[]
  readonly tokens: number
  readonly strategy: 'reactive' | 'full'
}

export function surfaceEvent(session: Session, seq: SessionSeq): SessionEvent {
  return session.eventAt(seq)!
}

export function systemHead(session: Session, headSeq: SessionSeq): SessionEvent<'system/message'> | undefined {
  const head = surfaceEvent(session, headSeq)
  return head.type === 'system/message' ? head : undefined
}

function isAssistantReply(session: Session, event: SessionEvent): boolean {
  return event.type === 'assistant/message' && session.deriveEventMessage(event) !== null
}

function unreadStepIndex(session: Session, surfaceNodes: readonly SessionSeq[]): number | undefined {
  const assistantIdx = surfaceNodes.findLastIndex(seq => isAssistantReply(session, surfaceEvent(session, seq)))
  const resultIdx = surfaceNodes.findLastIndex(seq => surfaceEvent(session, seq).type === 'tool/result')
  if (assistantIdx < 0 || resultIdx < assistantIdx) return undefined
  return toolPairingBalancedAfter(session, surfaceNodes[resultIdx]!) ? assistantIdx : undefined
}

export function inspectCompactionEntryState(session: Session): CompactionEntryState {
  let openTurn: number | null = null
  let openTurnStateKnown = false
  let unmatchedCompactionStart: SessionEvent<'compaction/start'> | undefined
  let compactionEntryStateKnown = false
  let latestEndSeedSeq: SessionSeq | undefined
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(SessionSeq(seq))!
    if (latestEndSeedSeq === undefined && event.type === 'session/end-seed') {
      latestEndSeedSeq = event.seq
    }
    if (!compactionEntryStateKnown) {
      if (event.type === 'compaction/start') {
        unmatchedCompactionStart = event
        compactionEntryStateKnown = true
      } else if (event.type === 'compaction/end') {
        compactionEntryStateKnown = true
      }
    }
    if (!openTurnStateKnown) {
      if (event.type === 'turn/start') {
        openTurn = event.data.turn
        openTurnStateKnown = true
      } else if (event.type === 'turn/end') {
        openTurnStateKnown = true
      }
    }
    if (openTurnStateKnown && compactionEntryStateKnown && latestEndSeedSeq !== undefined) break
  }
  return { openTurn, unmatchedCompactionStart, latestEndSeedSeq }
}

export function assertNoActiveCompaction(session: Session, stage: string): void {
  const { unmatchedCompactionStart, latestEndSeedSeq } = inspectCompactionEntryState(session)
  if (unmatchedCompactionStart === undefined
    || (latestEndSeedSeq !== undefined && latestEndSeedSeq > unmatchedCompactionStart.seq)) {
    return
  }
  throw new ManualCompactionError(
    'busy',
    `${stage}: compaction already in progress; the session compaction lock is already active`,
  )
}

export function validateSurfaceRegion(session: Session, start: SessionSeq, end: SessionSeq): Omit<SurfaceRangeSelection, 'tokens' | 'strategy'> {
  const nodes = session.surface.nodes
  const startIdx = nodes.indexOf(start)
  const endIdx = nodes.indexOf(end)
  if (startIdx === -1) throw new Error(`compact: start seq ${start} not found in surface`)
  if (endIdx === -1) throw new Error(`compact: end seq ${end} not found in surface`)
  if (startIdx > endIdx) {
    throw new Error(`compact: start seq ${start} (position ${startIdx}) is after end seq ${end} (position ${endIdx})`)
  }
  if (startIdx === 0 && systemHead(session, nodes[0]!) !== undefined) {
    throw new Error('compact: the selected range includes the protected initial system message')
  }
  if (!toolPairingBalancedBefore(session, nodes[startIdx]!)) {
    throw new Error(`compact: start seq ${start} is not a balanced boundary`)
  }
  if (!toolPairingBalancedAfter(session, nodes[endIdx]!)) {
    throw new Error(`compact: end seq ${end} is not a balanced boundary`)
  }
  return { start, end, startIdx, endIdx, shadowedSeqs: nodes.slice(startIdx, endIdx + 1) }
}

function selectWithRetain(
  session: Session,
  measurement: TokenMeasurement,
  retainTokens: number,
  keepUnread: boolean,
): Omit<SurfaceRangeSelection, 'strategy'> | null {
  const pricedNodes = measurement.nodes
  if (pricedNodes.length === 0) return null

  const surfaceNodes = session.surface.nodes
  if (surfaceNodes.length !== pricedNodes.length
    || surfaceNodes.some((seq, index) => seq !== pricedNodes[index]?.seq)) {
    throw new Error('compact: token-meter surface does not match the current session surface')
  }
  const firstIdx = systemHead(session, surfaceNodes[0]!) === undefined ? 0 : 1
  const unreadIdx = keepUnread ? unreadStepIndex(session, surfaceNodes) : undefined
  let keepFromIdx = surfaceNodes.length
  let retained = 0
  while (keepFromIdx > firstIdx && (keepFromIdx > (unreadIdx ?? surfaceNodes.length) || retained < retainTokens)) {
    keepFromIdx -= 1
    retained += pricedNodes[keepFromIdx]!.tokens
  }
  while (keepFromIdx > firstIdx) {
    const seq = surfaceNodes[keepFromIdx - 1]!
    const event = surfaceEvent(session, seq)
    const answered = isAssistantReply(session, event) || event.type === 'tool/result'
      || (keepFromIdx === unreadIdx && !(event.type === 'user/message' && isCompactCheckpointSource(event.data.source)))
    if (answered && toolPairingBalancedAfter(session, seq)) break
    keepFromIdx -= 1
  }
  if (keepFromIdx <= firstIdx) return null

  const start = surfaceNodes[firstIdx]!
  const end = surfaceNodes[keepFromIdx - 1]!
  const startIdx = firstIdx
  const endIdx = keepFromIdx - 1
  const shadowedSeqs = surfaceNodes.slice(startIdx, endIdx + 1)
  const tokens = pricedNodes.slice(startIdx, endIdx + 1).reduce((total, node) => total + node.tokens, 0)
  return { start, end, startIdx, endIdx, shadowedSeqs, tokens }
}

/**
 * Select a balanced surface span to compact.
 * When reactive tail retention leaves nothing older to summarize, falls back
 * to full-summary mode (retainTokens = 0) so oversized single-turn sessions
 * can still compact.
 */
export function selectCompactRange(
  session: Session,
  measurement: TokenMeasurement,
  options: { retainTokens: number; keepUnread: boolean },
): SurfaceRangeSelection | null {
  if (options.retainTokens > 0) {
    const reactive = selectWithRetain(session, measurement, options.retainTokens, options.keepUnread)
    if (reactive !== null) return { ...reactive, strategy: 'reactive' }
  }
  const full = selectWithRetain(session, measurement, 0, options.keepUnread)
  if (full === null) return null
  return { ...full, strategy: 'full' }
}

export function buildReplayInput(
  session: Session,
  shadowedSeqs: readonly SessionSeq[],
  shortened?: ReadonlyMap<SessionSeq, ToolResultMessage>,
): { readonly tools?: readonly ToolSchema[]; readonly messages: readonly Message[] } {
  const header = session.requestHeader()
  const firstSeq = session.surface.nodes[0]
  const head = firstSeq === undefined ? undefined : systemHead(session, firstSeq)
  const system = head === undefined ? null : session.deriveEventMessage(head)
  const regionMessages = shadowedSeqs
    .map(seq => shortened?.get(seq) ?? session.deriveEventMessage(session.eventAt(seq)!))
    .filter((message): message is Message => message !== null)
  return {
    ...(header?.tools === undefined ? {} : { tools: header.tools }),
    messages: system === null ? regionMessages : [system, ...regionMessages],
  }
}

export function isCheckpointSeq(session: Session, seq: SessionSeq): boolean {
  const event = surfaceEvent(session, seq)
  return event.type === 'user/message' && isCompactCheckpointSource(event.data.source)
}

export function oldestToOmit(
  session: Session,
  selectedNodes: TokenMeasurement['nodes'],
  nodeTokens: readonly number[],
  fixedTokens: number,
  inputScale: number,
  limitTokens: number,
): SessionSeq[] | undefined {
  if (selectedNodes.length === 0) return undefined
  const first = selectedNodes[0]!
  const lead = isCheckpointSeq(session, first.seq) ? 1 : 0
  let keptTokens = lead === 0 ? OMISSION_NOTE_TOKENS : (nodeTokens[0] ?? 0)
  let keepFrom: number | undefined
  for (let index = selectedNodes.length - 1; index >= lead; index -= 1) {
    keptTokens += nodeTokens[index] ?? 0
    if (Math.ceil(inputScale * (fixedTokens + keptTokens)) > limitTokens) break
    if (index === lead || toolPairingBalancedAfter(session, selectedNodes[index - 1]!.seq)) {
      keepFrom = index
    }
  }
  if (keepFrom === undefined || keepFrom === lead) return undefined
  return selectedNodes.slice(lead, keepFrom).map(node => node.seq)
}

export function cutMiddleText(text: string, limits: ToolResultLimits): string {
  if (text.length <= limits.thresholdChars) return text
  const points = Array.from(text)
  if (points.length <= limits.thresholdChars) return text
  const head = points.slice(0, limits.headChars).join('')
  const tail = points.slice(points.length - limits.tailChars).join('')
  return `${head}\n[... ${points.length - limits.headChars - limits.tailChars} characters omitted ...]\n${tail}`
}

/**
 * Self-contained Unicode-code-point middle pruner for tool-result blocks.
 * Used for shrinking oversized summary requests even when no preset pruner exists.
 */
export function shortenToolResult(blocks: readonly ContentBlock[], limits: ToolResultLimits, note = PRUNE_MARKER): ContentBlock[] | null {
  let totalChars = 0
  for (const block of blocks) {
    if (block.type === 'text') totalChars += Array.from(block.text).length
  }
  if (totalChars <= limits.thresholdChars) return null

  const removedStart = limits.headChars
  const removedEnd = totalChars - limits.tailChars
  if (removedEnd <= removedStart) return null

  const pruned: ContentBlock[] = []
  let consumed = 0
  let markerInserted = false
  for (const block of blocks) {
    if (block.type !== 'text') {
      pruned.push(block)
      continue
    }
    const points = Array.from(block.text)
    const blockStart = consumed
    const blockEnd = blockStart + points.length
    const headEnd = Math.min(points.length, Math.max(0, removedStart - blockStart))
    const tailStart = Math.min(points.length, Math.max(0, removedEnd - blockStart))
    const intersects = blockStart < removedEnd && blockEnd > removedStart
    const marker = intersects && !markerInserted ? note : ''
    if (marker.length > 0) markerInserted = true
    const text = points.slice(0, headEnd).join('') + marker + points.slice(tailStart).join('')
    if (text.length > 0) pruned.push({ ...block, text })
    consumed = blockEnd
  }
  return markerInserted ? pruned : null
}

export function shortenedResultMessage(
  session: Session,
  seq: SessionSeq,
  limits: ToolResultLimits,
): ToolResultMessage | undefined {
  const event = surfaceEvent(session, seq)
  const message = event.type === 'tool/result' ? session.deriveEventMessage(event) : null
  if (message?.role !== 'tool') return undefined
  const content = shortenToolResult(message.content, limits)
  return content === null ? undefined : freezeMessage<ToolResultMessage>({ ...message, content })
}

export interface ToolResultTrim {
  readonly seq: SessionSeq
  readonly event: SessionEvent<'tool/result'>
  readonly original: ToolResultMessage
  readonly message: ToolResultMessage
}

/**
 * What cutting the long tool results among `seqs` would free. Writes nothing. A result that was cut before is left
 * alone, so that the marker always names the original.
 */
export function planTrim(
  session: Session,
  nodes: TokenMeasurement['nodes'],
  seqs: readonly SessionSeq[],
  limits: ToolResultLimits,
  price: (message: Message) => number,
  recoverable: boolean,
): { readonly trims: readonly ToolResultTrim[]; readonly freedTokens: number } {
  const eligible = new Set(seqs)
  const trims: ToolResultTrim[] = []
  let freedTokens = 0
  for (const node of nodes) {
    if (!eligible.has(node.seq)) continue
    const event = surfaceEvent(session, node.seq)
    if (event.type !== 'tool/result' || event.surfaceOp !== 'append') continue
    const original = session.deriveEventMessage(event)
    if (original?.role !== 'tool') continue
    const note = recoverable
      ? `\n\n[... tool result middle pruned: session_event_read with seq ${node.seq} returns the original ...]\n\n`
      : PRUNE_MARKER
    const content = shortenToolResult(original.content, limits, note)
    if (content === null) continue
    const message = freezeMessage<ToolResultMessage>({ ...original, content })
    const freed = node.heuristicTokens - price(message)
    if (freed <= 0) continue
    trims.push({ seq: node.seq, event, original, message })
    freedTokens += freed
  }
  return { trims, freedTokens }
}

const DIALOGUE_SOURCE_KINDS: ReadonlySet<string> = new Set([
  'user',
  'user-question-reply',
  'im',
  'agent-message',
  'team-message',
  'goal',
  'schedule',
  'webhook',
])

export type FileTextFn = (ref: Extract<ContentBlock, { type: 'file' }>['attachment']) => string

function contentText(content: readonly ContentBlock[], fileText: FileTextFn): string {
  const parts: string[] = []
  for (const block of content) {
    switch (block.type) {
      case 'text':
        parts.push(block.text)
        break
      case 'image':
        parts.push(block.attachment.name === undefined ? '[image]' : `[image: ${block.attachment.name}]`)
        break
      case 'file':
        parts.push(fileText(block.attachment))
        break
      default:
        break
    }
  }
  return parts.join('\n').trim()
}

/** Only these are the user's own words. Agents, webhooks and schedules also write user-role messages. */
const USER_SOURCE_KINDS: ReadonlySet<string> = new Set(['user', 'user-question-reply'])

export interface UserText {
  readonly seq: number
  readonly text: string
}

/**
 * The events behind a span, oldest first. An earlier checkpoint leads to what it replaced, so that everything is read from
 * the originals each time, and never from a summary. Following references, not the whole log, leaves out what is no longer
 * part of the conversation.
 */
function originalsOf(session: Session, seqs: readonly SessionSeq[]): SessionEvent[] {
  const found: SessionEvent[] = []
  const visited = new Set<SessionSeq>()
  const waiting = [...seqs].reverse()
  while (waiting.length > 0) {
    const seq = waiting.pop()!
    if (visited.has(seq)) continue
    visited.add(seq)
    const event = session.eventAt(seq)
    if (event === undefined) continue
    if (event.type === 'user/message' && isCompactCheckpointSource(event.data.source)) {
      waiting.push(...[...event.sourceEventSeqs ?? []].reverse())
    } else {
      found.push(event)
    }
  }
  return found
}

/** The user's own messages behind a span, oldest first. */
export function collectUserMessages(session: Session, seqs: readonly SessionSeq[], fileText: FileTextFn): UserText[] {
  const found: UserText[] = []
  for (const event of originalsOf(session, seqs)) {
    if (event.type !== 'user/message' || !USER_SOURCE_KINDS.has(event.data.source.kind)) continue
    const message = session.deriveEventMessage(event)
    const text = message === null ? '' : contentText(message.content, fileText)
    if (text.length > 0) found.push({ seq: event.seq, text })
  }
  return found
}

/** The part of events of the engine's todo, skill and program tools that is read here. Their packages are not ours to import. */
interface ToolEventData {
  todos?: readonly { content: string; status: string }[]
  rootCallId?: string
  name?: string
  arguments?: unknown
  isError?: boolean
}

const MAX_TODOS = 30
const MAX_TODO_CHARS = 200
const MAX_SKILLS = 10

/** What is open on the task list, if the call that wrote it is among `originals`. As in the engine, a new turn clears the list. */
function openTodos(session: Session, originals: ReadonlySet<number>): string | undefined {
  let todos: ToolEventData['todos']
  let owned = false
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(SessionSeq(seq))!
    const type: string = event.type
    if (todos === undefined) {
      if (type === 'turn/start') return undefined
      if (type === 'todo/write') todos = (event.data as ToolEventData).todos ?? []
      continue
    }
    // The reply that made the call. If it stays in the context, so does its list.
    if (type !== 'assistant/message') continue
    owned = originals.has(seq)
    break
  }
  if (!owned) return undefined
  const open = todos?.filter(({ status }) => status !== 'completed') ?? []
  if (open.length === 0) return undefined
  const lines = open.slice(0, MAX_TODOS).map(({ content, status }) => {
    const line = content.replace(/\s+/gu, ' ')
    return `[${status}] ${line.length > MAX_TODO_CHARS ? `${line.slice(0, MAX_TODO_CHARS)}...` : line}`
  })
  return [...lines, ...open.length > MAX_TODOS ? [`[... ${open.length - MAX_TODOS} more ...]`] : []].join('\n')
}

/** The skills loaded in `events`, the newest last: by a call, by a call inside a program, or by the user with `/name`. */
function skillsIn(session: Session, events: readonly SessionEvent[]): string[] {
  const names = new Set<string>()
  const add = (name: unknown): void => {
    if (typeof name !== 'string' || name.length === 0) return
    names.delete(name)
    names.add(name)
  }
  const calls = new Map<string, unknown>()
  for (const event of events) {
    if (event.type === 'user/message') {
      const source = event.data.source as { kind: string; name?: unknown }
      if (source.kind === 'skill-invocation') add(source.name)
    } else if (event.type === 'assistant/message') {
      const ids = new Set<string>()
      for (const block of session.deriveEventMessage(event)?.content ?? []) {
        if (block.type !== 'tool-call') continue
        ids.add(block.id)
        if (block.name !== 'skill') continue
        try {
          calls.set(block.id, (JSON.parse(block.arguments) as { name?: unknown } | null)?.name)
        } catch {
          // Arguments that do not parse loaded nothing.
        }
      }
      if (ids.size === 0) continue
      // The calls of a program stand in the log between the reply that started it and the next one.
      for (let seq = event.seq + 1; seq < session.seq; seq += 1) {
        const later = session.eventAt(SessionSeq(seq))!
        const type: string = later.type
        if (type === 'assistant/message') break
        if (type !== 'tool/ptc-dispatch') continue
        const call = later.data as ToolEventData
        if (call.name === 'skill' && call.isError !== true && ids.has(call.rootCallId ?? '')) add((call.arguments as { name?: unknown } | null)?.name)
      }
    } else if (event.type === 'tool/result') {
      const message = session.deriveEventMessage(event)
      if (message?.role === 'tool' && message.isError !== true) add(calls.get(message.toolCallId))
    }
  }
  return [...names]
}

/** What a model loses with a span and the engine does not bring back: its open tasks, and the instructions of skills. */
export function collectWorkState(
  session: Session,
  seqs: readonly SessionSeq[],
  keptSeqs: readonly SessionSeq[],
): { todos?: string; skills?: string } {
  const originals = originalsOf(session, seqs)
  const todos = openTodos(session, new Set(originals.map(event => event.seq)))
  const still = new Set(skillsIn(session, originalsOf(session, keptSeqs)))
  const skills = skillsIn(session, originals).filter(name => !still.has(name)).slice(-MAX_SKILLS).reverse()
  return {
    ...(todos === undefined ? {} : { todos }),
    ...(skills.length === 0 ? {} : { skills: skills.join('\n') }),
  }
}

const MAX_USER_MESSAGE_CHARS = 8_000
/** Below this, a cut message would be mostly the note about the cut. */
const MIN_USER_MESSAGE_CHARS = 400

/** The messages as text within a budget. The first and the newest stay: the task, and what applies now. */
export function quoteUserMessages(messages: readonly UserText[], budgetTokens: number): string | undefined {
  // Half of the room at most, so that one long message never crowds out the newest.
  const most = Math.min(MAX_USER_MESSAGE_CHARS, Math.floor(budgetTokens * CHARS_PER_TOKEN * 0.45))
  if (messages.length === 0 || most < MIN_USER_MESSAGE_CHARS) return undefined
  const limits = { thresholdChars: most, headChars: Math.floor(most * 0.7), tailChars: Math.floor(most * 0.2) }
  const render = ({ seq, text }: UserText) => `[#${seq}] ${cutMiddleText(text, limits)}`
  const first = render(messages[0]!)
  // The separators, and the line that says what was left out.
  let room = budgetTokens * CHARS_PER_TOKEN - first.length - 100
  const newest: string[] = []
  let from = messages.length
  while (from > 1) {
    const text = render(messages[from - 1]!)
    room -= text.length + 2
    if (room < 0) break
    newest.push(text)
    from -= 1
  }
  const left = from - 1
  const gap = left === 0
    ? []
    : [`[... ${left} user messages left out, events #${messages[1]!.seq} to #${messages[from - 1]!.seq} ...]`]
  return [first, ...gap, ...newest.reverse()].join('\n\n')
}

/**
 * Quote the newest dialogue and tool exchanges of a replaced span as plain text.
 * Used when full-summary mode replaces all answered turns without keeping a live tail.
 * `userTexts` are the user's own messages in it, so that they are not quoted twice.
 */
export function quoteRecentDialogue(
  messages: readonly Message[],
  budgetTokens: number,
  price: (message: Message) => number,
  fileText: FileTextFn,
  limits: ToolResultLimits,
): { text: string; userTexts: ReadonlySet<string> } | undefined {
  if (budgetTokens <= 0) return undefined
  const userTexts = new Set<string>()
  const kept: string[] = []
  const results = new Map<string, ToolResultMessage>()
  let usedTokens = 0
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!
    if (message.role === 'tool') {
      results.set(message.toolCallId, message)
      continue
    }
    const entries: string[] = []
    let userText: string | undefined
    if (message.role === 'user') {
      if (DIALOGUE_SOURCE_KINDS.has(message.source.kind)) {
        const text = contentText(message.content, fileText)
        if (text.length > 0) entries.push(`[User] ${disarmLabels(text)}`)
        if (USER_SOURCE_KINDS.has(message.source.kind)) userText = text
      }
    } else if (message.role === 'assistant') {
      const text = message.content
        .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
        .map(block => block.text)
        .join('\n')
        .trim()
      if (text.length > 0) entries.push(`[Assistant] ${disarmLabels(text)}`)
      for (const block of message.content) {
        if (block.type !== 'tool-call') continue
        const result = results.get(block.id)
        if (result?.isError === true) continue
        entries.push(`[Tool call] ${block.name}(${disarmLabels(cutMiddleText(block.arguments, limits))})`)
        if (result !== undefined) {
          entries.push(`[Tool result] ${disarmLabels(cutMiddleText(contentText(result.content, fileText), limits))}`.trimEnd())
        }
      }
      results.clear()
    }
    if (entries.length === 0) continue
    const recorded = entries.join('\n')
    usedTokens += price({ ...message, content: [{ type: 'text', text: recorded }] })
    if (usedTokens > budgetTokens) break
    kept.push(recorded)
    if (userText !== undefined) userTexts.add(userText)
  }
  return kept.length === 0 ? undefined : { text: kept.reverse().join('\n\n'), userTexts }
}
