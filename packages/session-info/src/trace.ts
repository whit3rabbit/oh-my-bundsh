/**
 * The trace of a session from its entries: its runs (a turn, from its start to its end), each a list of rows placed in
 * time. A model call runs from its step's start to its reply, a tool call from its call to its result, and a program's
 * sub-calls from their own start to their end. Between them stand markers: the prompt or the tools changing, a
 * compaction, a retry. Pure, so that the page builds it from the entries it has loaded, and the trace grows as earlier
 * pages arrive.
 */
import { withCall } from './prices.ts'
import { contextOf, type Entry, type Marker, NO_COST, NO_TOTALS, NO_USAGE, type Request, type Run, type Span, type SubCallEntry, type Totals, type Trace, type ToolCallEntry, type Usage } from './shared.ts'

/** A run being built: its rows grow and its end moves. */
interface Open {
  entry: number | null
  turn: number | null
  input: string | null
  start: number
  end: number
  ended: boolean
  reason: string | null
  failed: boolean
  spans: Span[]
}

/** A call without its result in the loaded entries. */
interface Unanswered { call: ToolCallEntry | SubCallEntry; run: Open; sub: boolean }

/** `entries`, oldest first, as a trace. */
export function traceOf(entries: readonly Entry[]): Trace {
  const runs: Open[] = []
  const requests: Request[] = []
  // A result is newer than its call, so a loaded call has its result loaded: what is left here was never answered.
  const unanswered = new Map<string, Unanswered>()
  const marks: MarkerSink = { requests, compaction: false }
  // Markers before any run is open belong to the run that the next work opens, as when a page starts mid-session.
  const waiting: Span[] = []
  for (const entry of entries) {
    if (entry.kind === 'turn-start') {
      runs.push({ entry: entry.seq, turn: entry.turn, input: null, start: entry.time, end: entry.time, ended: false, reason: null, failed: false, spans: [] })
      continue
    }
    if (MARKED.has(entry.kind)) {
      const marker = markerOf(entry)
      if (marker === null) continue
      if (marker.kind === 'compaction') marks.compaction = true
      const span: Span = { kind: 'marker', key: String(entry.seq), entry: entry.seq, at: entry.time, marker }
      const open = runs.at(-1)
      if (open === undefined) waiting.push(span)
      else add(open, span)
      continue
    }
    const run = runs.at(-1) ?? runBefore(runs, entry.time)
    for (const span of waiting.splice(0)) add(run, span)
    if (entry.kind === 'tool-call' || entry.kind === 'sub-call') {
      unanswered.set(entry.callId, { call: entry, run, sub: entry.kind === 'sub-call' })
      // The call is work the run did, even before it has a result.
      if (entry.time > run.end) run.end = entry.time
      continue
    }
    if (entry.kind === 'tool-result' || entry.kind === 'sub-result') unanswered.delete(entry.callId)
    place(run, entry, marks)
  }
  // A call that was never answered runs on to the end of its run.
  for (const { call, run, sub } of unanswered.values()) {
    add(run, { kind: 'waiting', key: `waiting-${call.seq}`, entry: call.seq, start: call.time, end: run.end, name: call.name, callId: call.callId, sub })
  }
  const closed = runs.map(finished)
  return { runs: closed, totals: sum(closed.map((run) => run.totals)), requests }
}

/** What `place` writes beside the run: the chart's bars, and whether a compaction waits for the next model call. */
interface MarkerSink { requests: Request[]; compaction: boolean }

/** The entries that stand as markers between the calls of a run. */
const MARKED: ReadonlySet<Entry['kind']> = new Set(['prompt', 'tools', 'compaction', 'retry', 'other'])

/** Events that only place or time the calls, set a session up, or only tell another view to look. They are listed under Data and are not drawn. */
const QUIET: (type: string) => boolean = (type) => type.startsWith('session/title') || new Set([
  'step/start', 'step/end', 'request/header', 'request/context', 'model/selection', 'session/end-seed', 'agent/inbox/spliced', 'workspace/changes',
  'permission/preset', 'sandbox/mode', 'approval/policy', 'agent-preset/selected',
]).has(type)

/** The run that an entry belongs to when none is open: one that started before the loaded entries. */
function runBefore(runs: Open[], at: number): Open {
  const earlier: Open = { entry: null, turn: null, input: null, start: at, end: at, ended: false, reason: null, failed: false, spans: [] }
  runs.push(earlier)
  return earlier
}

/** What a marked entry says happened, or null when it is only scaffolding. */
function markerOf(entry: Entry): Marker | null {
  switch (entry.kind) {
    case 'prompt':
      return { kind: 'prompt', set: entry.set, retired: entry.retired, chars: entry.contentChars }
    case 'tools':
      return { kind: 'tools', added: entry.added, removed: entry.removed }
    case 'compaction':
      return { kind: 'compaction', shadowedTokens: entry.shadowedTokens, usage: entry.usage, cost: entry.cost }
    case 'retry':
      return { kind: 'retry', retry: entry.retry }
    case 'other':
      return QUIET(entry.type) ? null : { kind: 'other', type: entry.type }
    default:
      return null
  }
}

/** Puts `entry` into its `run`: a turn's end, an input, or the result of a call. The marked kinds never come here. */
function place(run: Open, entry: Entry, marks: MarkerSink): void {
  const key = String(entry.seq)
  switch (entry.kind) {
    case 'turn-end':
      run.ended = true
      run.reason = entry.reason
      run.failed = entry.failed
      if (entry.time > run.end) run.end = entry.time
      return
    case 'input':
      // The input that started the turn is its title. A notice the engine added is a row.
      if (entry.fromUser && run.input === null) run.input = entry.preview
      else add(run, { kind: 'marker', key, entry: entry.seq, at: entry.time, marker: { kind: 'input', preview: entry.preview } })
      return
    case 'model': {
      const start = entry.time - (entry.durationMs ?? 0)
      const firstToken = entry.firstTokenMs === null ? null : start + entry.firstTokenMs
      add(run, { kind: 'model', key, entry: entry.seq, start, end: entry.time, firstToken, data: entry })
      marks.requests.push({ entry: entry.seq, context: contextOf(entry.usage), cacheRead: entry.usage.cacheRead, cacheWrite: entry.usage.cacheWrite, after: marks.compaction ? 'compaction' : null, error: entry.error !== null })
      marks.compaction = false
      return
    }
    case 'tool-result': {
      const duration = entry.durationMs ?? 0
      add(run, { kind: 'tool', key, entry: entry.seq, start: entry.time - duration, end: entry.time, data: entry })
      return
    }
    case 'sub-result': {
      const duration = entry.durationMs ?? 0
      add(run, { kind: 'sub', key, entry: entry.seq, start: entry.time - duration, end: entry.time, data: entry })
      return
    }
    default:
      return
  }
}

/** Puts `span` in `run` and moves the run's edges to hold it. */
function add(run: Open, span: Span): void {
  run.spans.push(span)
  const end = span.kind === 'marker' ? span.at : span.end
  if (end > run.end) run.end = end
  // A run that started before the loaded entries starts at its earliest row.
  if (run.entry === null && (run.spans.length === 1 || beginOf(span) < run.start)) run.start = beginOf(span)
}

/** `run` with its rows in time order and its totals. */
function finished(run: Open): Run {
  // A result is written after the sub-calls made inside it, so the log's order is not the waterfall's. Of two rows that
  // start together, the longer one comes first: a call before what it holds.
  const spans = [...run.spans].sort((a, b) => beginOf(a) - beginOf(b) || endOf(b) - endOf(a))
  let modelCalls = 0
  let toolCalls = 0
  let errors = 0
  let usage = NO_USAGE
  let cost = NO_COST
  for (const span of spans) {
    if (span.kind === 'model') {
      modelCalls += 1
      usage = plus(usage, span.data.usage)
      cost = withCall(cost, span.data.cost)
      if (span.data.error !== null) errors += 1
    } else if (span.kind === 'tool') {
      toolCalls += 1
      if (span.data.isError) errors += 1
    } else if (span.kind === 'marker' && span.marker.kind === 'compaction') {
      // A model wrote the summary.
      modelCalls += 1
      usage = plus(usage, span.marker.usage)
      cost = withCall(cost, span.marker.cost)
    }
  }
  // A turn can fail before any call is made, as when its folder is gone. That is one error, not one more for each failed call.
  if (run.failed && errors === 0) errors += 1
  return { ...run, spans, totals: { modelCalls, toolCalls, errors, usage, cost } }
}

/** When a row begins. */
export function beginOf(span: Span): number {
  return span.kind === 'marker' ? span.at : span.start
}

/** When a row ends. */
function endOf(span: Span): number {
  return span.kind === 'marker' ? span.at : span.end
}

/** `a` and `b` added. A reasoning count is known only when both have one. */
export function plus(a: Usage, b: Usage): Usage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    reasoning: a.reasoning === null || b.reasoning === null ? null : a.reasoning + b.reasoning,
  }
}

/** Every one of `all` summed. */
export function sum(all: readonly Totals[]): Totals {
  return all.reduce<Totals>((whole, part) => ({ modelCalls: whole.modelCalls + part.modelCalls, toolCalls: whole.toolCalls + part.toolCalls, errors: whole.errors + part.errors, usage: plus(whole.usage, part.usage), cost: { usd: whole.cost.usd + part.cost.usd, unknown: whole.cost.unknown + part.cost.unknown } }), NO_TOTALS)
}
