/**
 * The trace of a session from the entries loaded so far: their totals, each model call's context as a chart, and the
 * runs newest first, each a waterfall of its model calls, tool calls and the sub-calls a program made inside them.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { contextOf, INFO_ROUTE, type Entry, type Json, type Marker, type Request, type Run, type Span } from '../shared.ts'
import { traceOf } from '../trace.ts'
import { bytes, clock, compact, count, duration, moment, percent } from '../format.ts'
import { Block, Figures, Fold, Json as JsonView, Mono, Pairs } from './parts.tsx'
import css from './SessionInfo.module.css'

/** How often the clock of a live run moves. */
const NOW_MS = 1000

const query = (values: Record<string, string | number>): string => String(new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)])))

/** One whole event from the engine, as JSON. */
export async function fetchEvent(session: string, seq: number): Promise<Json> {
  const response = await fetch(`${INFO_ROUTE}/event?${query({ session, seq })}`, { credentials: 'same-origin' })
  if (!response.ok) throw new Error((await response.json().catch(() => ({})) as { error?: string }).error ?? `The engine answered ${response.status}.`)
  return await response.json() as Json
}

/** What the trace section needs from the pane. */
export interface TraceProps {
  entries: readonly Entry[]
  more: boolean
  error: string | undefined
  busy: boolean
  /** Whether the newest run is still at work, so that its open calls run on to now. */
  live: boolean
  session: string
  earlier: () => void
}

export function TraceSection({ entries, more, error, busy, live, session, earlier }: TraceProps) {
  const trace = useMemo(() => traceOf(entries), [entries])
  if (entries.length === 0) return <p className={error === undefined ? css.note : css.error}>{error ?? 'Nothing here yet.'}</p>
  const { totals } = trace
  const context = contextOf(totals.usage)
  return (
    <>
      <Figures figures={[
        ['Runs', count(trace.runs.length)],
        ['Model calls', count(totals.modelCalls)],
        ['Tool calls', count(totals.toolCalls)],
        ['Errors', <span className={totals.errors > 0 ? css.error : undefined} key="errors">{count(totals.errors)}</span>],
        ['Input', compact(context)],
        ['Output', compact(totals.usage.output)],
        ['Cache hit', percent(totals.usage.cacheRead, context)],
      ]} />
      {more ? <p className={css.note}>Of the entries loaded so far. Load earlier entries to count them too.</p> : null}
      <Block title="Context per request" note="The input tokens of each model call. The stronger shade came from the provider's cache, and a dashed line stands before the first call after a compaction.">
        <ContextChart requests={trace.requests} />
      </Block>
      <Block title="Runs" note="Each run is one turn: a model call runs from its step's start to its reply, a tool call from its call to its result. Open a row for its figures.">
        {[...trace.runs].reverse().map((run, index) => (
          <RunView key={run.entry ?? 'earlier'} live={live && index === 0} open={index === 0} run={run} session={session} />
        ))}
        {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? 'Loading…' : 'Load earlier entries'}</button> : null}
      </Block>
    </>
  )
}

/** Each model call's input as a bar, its cached part in the stronger shade. */
function ContextChart({ requests }: { requests: readonly Request[] }) {
  const most = Math.max(1, ...requests.map((request) => request.context))
  return (
    <div className={css.chart}>
      {requests.map((request) => (
        <div
          className={css.chartBar}
          data-after={request.after ?? undefined}
          data-error={request.error ? '' : undefined}
          key={request.entry}
          style={{ height: `${(request.context / most) * 100}%` }}
          title={`Entry ${request.entry}: ${compact(request.context)} tokens, ${compact(request.cacheRead)} from the cache`}
        >
          <div className={css.chartCached} style={{ height: `${request.context === 0 ? 0 : (request.cacheRead / request.context) * 100}%` }} />
        </div>
      ))}
    </div>
  )
}

/** A run's title: the input that started it, or why it has none. */
function titleOf(run: Run): string {
  if (run.entry === null) return 'Started before the loaded entries'
  return run.input ?? 'No message'
}

/** One run: its input and its totals over its waterfall. */
function RunView({ run, live, open, session }: { run: Run; live: boolean; open: boolean; session: string }) {
  const now = useNow(live)
  const end = live ? Math.max(run.end, now) : run.end
  const width = Math.max(1, end - run.start)
  return (
    <Fold
      end={
        <span className={css.faded}>
          {clock(run.start)} · {duration(end - run.start)} · {count(run.totals.modelCalls)}/{count(run.totals.toolCalls)}
          {run.failed ? <span className={css.error}> · {run.reason}</span> : null}
          {!run.ended ? <span className={css.faded}> · open</span> : null}
        </span>
      }
      open={open}
      title={titleOf(run)}
    >
      <div className={css.spans}>
        {run.spans.map((span) => (
          <SpanRow end={end} key={span.key} live={live} session={session} span={span} start={run.start} width={width} />
        ))}
      </div>
    </Fold>
  )
}

/** The time now, moving every second while `moving`. */
function useNow(moving: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!moving) return
    setNow(Date.now())
    const timer = setInterval(() => { setNow(Date.now()) }, NOW_MS)
    return () => { clearInterval(timer) }
  }, [moving])
  return now
}

/** Whether a row's call failed. */
const failed = (span: Span): boolean => {
  if (span.kind === 'model') return span.data.error !== null
  if (span.kind === 'tool' || span.kind === 'sub') return span.data.isError
  return false
}

/** A row's name. */
function nameOf(span: Span): string {
  if (span.kind === 'model') return `${span.data.model} · ${compact(contextOf(span.data.usage))} → ${compact(span.data.usage.output)}`
  if (span.kind === 'waiting') return span.name
  if (span.kind === 'marker') return span.marker.kind
  return span.data.name
}

/** A marker's words. */
function markerText(marker: Marker): string {
  switch (marker.kind) {
    case 'compaction':
      return `Context compacted: ${compact(marker.shadowedTokens)} tokens put behind a summary`
    case 'prompt': {
      const parts = [marker.set.length === 0 ? '' : `set ${marker.set.join(', ')}`, marker.retired.length === 0 ? '' : `removed ${marker.retired.join(', ')}`].filter(Boolean)
      return parts.length === 0 ? 'Prompt changed' : `Prompt changed: ${parts.join('; ')}`
    }
    case 'tools': {
      const parts = [marker.added.length === 0 ? '' : `${marker.added.join(', ')} added`, marker.removed.length === 0 ? '' : `${marker.removed.join(', ')} removed`].filter(Boolean)
      return parts.length === 0 ? 'Tools changed' : `Tools changed: ${parts.join('; ')}`
    }
    case 'retry':
      return `The model failed and was tried again: attempt ${marker.retry}`
    case 'input':
      return `Added to the context: ${marker.preview}`
    case 'other':
      return marker.type
  }
}

/** One row of a run's waterfall. A marker is a line of its own; a call opens to its figures. */
function SpanRow({ span, start, width, end, live, session }: { span: Span; start: number; width: number; end: number; live: boolean; session: string }) {
  const [open, setOpen] = useState(false)
  if (span.kind === 'marker') return <div className={css.marker} title={markerText(span.marker)}>{markerText(span.marker)}</div>
  const from = ((span.start - start) / width) * 100
  // A call with no result yet runs on to the run's end: now, while the run is live.
  const until = span.kind === 'waiting' ? end : span.end
  const size = ((until - span.start) / width) * 100
  // A model call's first part, until its first token, is in the muted shade, the rest in the stronger one.
  const first = span.kind === 'model' && span.firstToken !== null ? ((span.firstToken - span.start) / width) * 100 : 0
  return (
    <>
      <button className={css.span} data-open={open ? '' : undefined} onClick={() => { setOpen(!open) }} title={nameOf(span)} type="button">
        <span className={css.spanName} data-depth={span.kind === 'sub' ? '1' : '0'}>
          <span className={css.dot} data-error={failed(span) ? '' : undefined} data-kind={span.kind} />
          {nameOf(span)}
        </span>
        <span className={css.track}>
          {first > 0 ? <span className={css.bar} data-kind="firstToken" style={{ insetInlineStart: `${from}%`, width: `${first}%` }} /> : null}
          <span
            className={css.bar}
            data-error={failed(span) ? '' : undefined}
            data-kind={span.kind}
            style={{ insetInlineStart: `${from + first}%`, width: `${Math.max(0, size - first)}%` }}
          />
        </span>
        <span className={css.spanTime}>
          {span.kind === 'waiting' ? (live ? duration(end - span.start) : 'No result yet') : duration(span.end - span.start)}
        </span>
      </button>
      {open ? <SpanDetail session={session} span={span} /> : null}
    </>
  )
}

/** A row's figures, and its whole entry on demand. */
function SpanDetail({ span, session }: { span: Span; session: string }) {
  const [entry, setEntry] = useState<'closed' | 'loading' | Json>('closed')
  const whole = async (): Promise<void> => {
    if (entry !== 'closed') {
      setEntry('closed')
      return
    }
    setEntry('loading')
    try {
      setEntry(await fetchEvent(session, span.entry))
    } catch (error) {
      setEntry({ error: error instanceof Error ? error.message : String(error) })
    }
  }
  return (
    <div className={css.detail}>
      <Pairs pairs={detailPairs(span)} />
      {span.kind === 'tool' && span.data.preview !== '' ? <p className={css.mono}>{span.data.preview}</p> : null}
      {span.kind === 'model' && span.data.preview !== '' ? <p>{span.data.preview}</p> : null}
      <button className={css.link} onClick={() => { void whole() }} type="button">{entry === 'closed' ? 'Show entry' : 'Hide entry'}</button>
      {entry === 'loading' ? <p className={css.note}>Loading…</p> : null}
      {entry !== 'closed' && entry !== 'loading' ? <JsonView value={entry} /> : null}
    </div>
  )
}

/** A row's figures as pairs. */
function detailPairs(span: Span): (readonly [string, ReactNode | null])[] {
  switch (span.kind) {
    case 'model': {
      const { data } = span
      return [
        ['Started', moment(data.time)],
        ['Took', data.durationMs === null ? null : duration(data.durationMs)],
        ['First token', data.firstTokenMs === null ? null : duration(data.firstTokenMs)],
        ['Model', <Mono key="model">{data.provider}/{data.model}</Mono>],
        ['Stop reason', <span className={data.error !== null ? css.error : undefined} key="stop">{data.stopReason}</span>],
        ['Error', data.error],
        ['Input', count(data.usage.input)],
        ['Cache read', count(data.usage.cacheRead)],
        ['Cache write', count(data.usage.cacheWrite)],
        ['Output', count(data.usage.output)],
        ['Reasoning', data.usage.reasoning === null ? null : count(data.usage.reasoning)],
        ['Text', `${count(data.textChars)} characters`],
        ['Thinking', data.thinkingChars === 0 ? null : `${count(data.thinkingChars)} characters`],
        ['Calls', data.calls.length === 0 ? null : data.calls.map((call) => call.name).join(', ')],
      ]
    }
    case 'tool': {
      const { data } = span
      return [
        ['Tool', <Mono key="tool">{data.name}</Mono>],
        ['Call', <Mono key="call">{data.callId}</Mono>],
        ['Started', moment(span.start)],
        ['Took', data.durationMs === null ? null : duration(data.durationMs)],
        ['Outcome', data.isError ? <span className={css.error} key="failed">Failed</span> : 'OK'],
        ['Size', data.argumentBytes === null ? `${count(data.chars)} characters` : `${bytes(data.argumentBytes)} → ${count(data.chars)} characters`],
        ['Images', data.images === 0 ? null : count(data.images)],
        ['Error', data.error],
      ]
    }
    case 'sub': {
      const { data } = span
      return [
        ['Sub-call', <Mono key="tool">{data.name}</Mono>],
        ['Call', <Mono key="call">{data.callId}</Mono>],
        ['Took', data.durationMs === null ? null : duration(data.durationMs)],
        ['Outcome', data.isError ? <span className={css.error} key="failed">Failed</span> : 'OK'],
        ['Error', data.error],
      ]
    }
    case 'waiting':
      return [
        ['Tool', <Mono key="tool">{span.name}</Mono>],
        ['Call', <Mono key="call">{span.callId}</Mono>],
        ['Called', moment(span.start)],
        ['Outcome', 'No result yet: still running, or the run stopped before it answered'],
      ]
    case 'marker':
      return []
  }
}
