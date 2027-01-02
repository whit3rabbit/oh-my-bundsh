/**
 * The trace of a session from the entries loaded so far: their totals, each model call's context as a chart, and the
 * runs newest first, each a waterfall of its model calls, tool calls and the sub-calls a program made inside them.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { contextOf, INFO_ROUTE, type Entry, type Json, type Marker, type Network, type Request, type Run, type Span } from '../shared.ts'
import { traceOf } from '../trace.ts'
import { hostOf, isFailed, outcomeOf, placeAll, type Placed } from '../network.ts'
import { bytes, clock, compact, costText, count, dollars, duration, moment, percent } from '../format.ts'
import { engineAnswered, useTranslate, type Translate } from './locales.ts'
import type { Target } from './NetworkSection.tsx'
import { Block, Figures, Fold, Json as JsonView, Mono, Pairs } from './parts.tsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './SessionInfo.module.css'

/** Requests under one call. The rest are in the Network section. */
const MAX_REQUESTS = 5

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
  /** The session's requests, unless the network plugin is off. */
  network: Network | undefined
  /** The row that a link led to. */
  span: string | undefined
  go: (target: Target) => void
  t: Translate | undefined
}

export function TraceSection({ entries, more, error, busy, live, session, earlier, network, span: target, go, t }: TraceProps) {
  const tr = useTranslate(t)
  const trace = useMemo(() => traceOf(entries), [entries])
  const requests = useMemo(() => {
    if (network === undefined) return undefined
    const byCall = new Map<string, Placed[]>()
    for (const placed of placeAll(network.events, trace.runs, session)) {
      for (const { key } of placed.calls) byCall.set(key, [...byCall.get(key) ?? [], placed])
    }
    return byCall
  }, [network, trace, session])
  if (entries.length === 0) return <p className={error === undefined ? css.note : css.error}>{error === undefined ? tr('nothingYet') : engineAnswered(tr, error)}</p>
  const { totals } = trace
  const context = contextOf(totals.usage)
  return (
    <>
      <Figures figures={[
        [tr('runs'), count(trace.runs.length)],
        [tr('modelCalls'), count(totals.modelCalls)],
        [tr('toolCalls'), count(totals.toolCalls)],
        [tr('errors'), <span className={totals.errors > 0 ? css.error : undefined} key="errors">{count(totals.errors)}</span>],
        [tr('input'), compact(context)],
        [tr('output'), compact(totals.usage.output)],
        [tr('cacheHit'), percent(totals.usage.cacheRead, context)],
        [tr('cost'), costText(totals.cost, totals.modelCalls, tr)],
      ]} />
      {more ? <p className={css.note}>{tr('traceNote')}</p> : null}
      <Block note={tr('contextPerRequestNote')} title={tr('contextPerRequest')}>
        <ContextChart requests={trace.requests} t={t} />
      </Block>
      <Block note={tr('runsNote')} title={tr('runs')}>
        {[...trace.runs].reverse().map((run, index) => (
          <RunView key={run.entry ?? 'earlier'} go={go} live={live && index === 0} open={index === 0 || run.spans.some(({ key }) => key === target)} requests={requests} run={run} session={session} t={t} target={target} />
        ))}
        {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? tr('loading') : tr('loadEarlier')}</button> : null}
      </Block>
    </>
  )
}

/** Each model call's input as a bar, its cached part in the stronger shade. */
function ContextChart({ requests, t }: { requests: readonly Request[]; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const most = Math.max(1, ...requests.map((request) => request.context))
  return (
    <>
    <div aria-label={tr('contextPerRequest')} className={css.chart} role="img">
      {requests.map((request) => (
        <div
          className={css.chartBar}
          data-after={request.after ?? undefined}
          data-error={request.error ? '' : undefined}
          key={request.entry}
          style={{ height: `${(request.context / most) * 100}%` }}
          title={tr('chartTitle', { cached: compact(request.cacheRead), context: compact(request.context), entry: request.entry })}
        >
          <div className={css.chartCached} style={{ height: `${request.context === 0 ? 0 : (request.cacheRead / request.context) * 100}%` }} />
        </div>
      ))}
    </div>
    {requests.length === 0 ? null : (
      <Fold title={tr('asTable')}>
        <table className={css.table}>
          <thead><tr><th>{tr('entries')}</th><th className={css.number}>{tr('input')}</th><th className={css.number}>{tr('cacheRead')}</th>{requests.some(request => request.error) ? <th>{tr('state')}</th> : null}</tr></thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.entry}>
                <td>{request.entry}</td>
                <td className={css.number}>{compact(request.context)}</td>
                <td className={css.number}>{compact(request.cacheRead)}</td>
                {request.error ? <td className={css.error}>{tr('failed')}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </Fold>
    )}
    </>
  )
}

/** A run's title: the input that started it, or why it has none. */
export function titleOf(tr: Translate, run: Run): string {
  if (run.entry === null) return tr('startedBeforeEntries')
  return run.input ?? tr('noMessage')
}

/** One run: its input and its totals over its waterfall. */
function RunView({ run, live, open, session, requests, target, go, t }: {
  run: Run
  live: boolean
  open: boolean
  session: string
  requests: ReadonlyMap<string, readonly Placed[]> | undefined
  target: string | undefined
  go: TraceProps['go']
  t: Translate | undefined
}) {
  const tr = useTranslate(t)
  const now = useNow(live)
  const end = live ? Math.max(run.end, now) : run.end
  const width = Math.max(1, end - run.start)
  return (
    <Fold
      end={
        <span className={css.faded}>
          {clock(run.start)} · {duration(end - run.start, tr)} · {count(run.totals.modelCalls)}/{count(run.totals.toolCalls)}
          {run.totals.cost.unknown < run.totals.modelCalls ? ` · ${costText(run.totals.cost, run.totals.modelCalls, tr)}` : null}
          {run.failed ? <span className={css.error}> · {run.reason}</span> : null}
          {!run.ended ? <span className={css.faded}>{tr('openSuffix')}</span> : null}
        </span>
      }
      open={open}
      title={titleOf(tr, run)}
    >
      <div className={css.spans}>
        {run.spans.map((span) => (
          <SpanRow end={end} go={go} key={span.key} live={live} requests={requests === undefined ? undefined : requests.get(span.key) ?? []} session={session} span={span} start={run.start} t={t} target={span.key === target} width={width} />
        ))}
      </div>
    </Fold>
  )
}

/** The time now, moving every second while `moving`. */
export function useNow(moving: boolean): number {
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
export function nameOf(span: Span): string {
  if (span.kind === 'model') return `${span.data.model} · ${compact(contextOf(span.data.usage))} → ${compact(span.data.usage.output)}`
  if (span.kind === 'waiting') return span.name
  if (span.kind === 'marker') return span.marker.kind
  return span.data.name
}

/** A marker's words. */
function markerText(tr: Translate, marker: Marker): string {
  switch (marker.kind) {
    case 'compaction':
      return tr('compacted', { count: compact(marker.shadowedTokens) })
    case 'prompt': {
      const parts = [marker.set.length === 0 ? '' : tr('promptSet', { names: marker.set.join(tr('commaJoin')) }), marker.retired.length === 0 ? '' : tr('promptRemoved', { names: marker.retired.join(tr('commaJoin')) })].filter(Boolean)
      return parts.length === 0 ? tr('promptChanged') : tr('promptChangedDetail', { parts: parts.join(tr('semicolonJoin')) })
    }
    case 'tools': {
      const parts = [marker.added.length === 0 ? '' : tr('toolsAdded', { names: marker.added.join(tr('commaJoin')) }), marker.removed.length === 0 ? '' : tr('toolsRemoved', { names: marker.removed.join(tr('commaJoin')) })].filter(Boolean)
      return parts.length === 0 ? tr('toolsChanged') : tr('toolsChangedDetail', { parts: parts.join(tr('semicolonJoin')) })
    }
    case 'retry':
      return tr('retry', { count: marker.retry })
    case 'input':
      return tr('addedToContext', { preview: marker.preview })
    case 'other':
      return marker.type
  }
}

/** One row of a run's waterfall. A marker is a line of its own; a call opens to its figures. */
function SpanRow({ span, start, width, end, live, session, requests, target, go, t }: {
  span: Span
  start: number
  width: number
  end: number
  live: boolean
  session: string
  requests: readonly Placed[] | undefined
  target: boolean
  go: TraceProps['go']
  t: Translate | undefined
}) {
  const tr = useTranslate(t)
  const [open, setOpen] = useState(target)
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (target) row.current?.scrollIntoView({ block: 'center' }) }, [target])
  if (span.kind === 'marker') return <div className={css.marker} title={markerText(tr, span.marker)}>{markerText(tr, span.marker)}</div>
  const from = ((span.start - start) / width) * 100
  // A call with no result yet runs on to the run's end: now, while the run is live.
  const until = span.kind === 'waiting' ? end : span.end
  const size = ((until - span.start) / width) * 100
  // A model call's first part, until its first token, is in the muted shade, the rest in the stronger one.
  const first = span.kind === 'model' && span.firstToken !== null ? ((span.firstToken - span.start) / width) * 100 : 0
  return (
    <>
      <Tooltip delayMs={500} label={nameOf(span)} onlyWhenClipped portal side="top">
      <button aria-expanded={open} className={css.span} ref={row} data-open={open ? '' : undefined} onClick={() => { setOpen(!open) }} type="button">
        <span className={css.spanName} data-depth={span.kind === 'sub' ? '1' : '0'}>
          <span className={css.dot} data-error={failed(span) ? '' : undefined} data-kind={span.kind} />
          {nameOf(span)}{failed(span) ? <span className={css.error}> {tr('failed')}</span> : null}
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
          {span.kind === 'waiting' ? (live ? duration(end - span.start, tr) : tr('noResultYet')) : duration(span.end - span.start, tr)}
        </span>
      </button>
      </Tooltip>
      {requests?.slice(0, MAX_REQUESTS).map(({ event, key, calls }) => {
        const at = Math.min(100, ((event.at - start) / width) * 100)
        const size = event.ms === undefined ? (event.state === 'open' ? 100 : 0) : (event.ms / width) * 100
        const label = `${hostOf(event, tr)} · ${outcomeOf(event, tr)}`
        return (
          <Tooltip delayMs={500} key={key} label={tr('openInNetworkTitle', { label })} portal side="top">
          <button aria-description={tr('openInNetworkTitle', { label })} className={`${css.span} ${css.request}`} onClick={() => { go({ section: 'network', request: key }) }} type="button">
            <span className={css.spanName} data-depth="1">
              <span className={css.dot} data-error={isFailed(event) ? '' : undefined} data-kind="request" />
              {label}{calls.length > 1 ? <span className={css.faded}>{tr('maybeSuffix')}</span> : null}
            </span>
            <span className={css.track}>
              <span className={css.bar} data-error={isFailed(event) ? '' : undefined} data-kind="request" style={{ insetInlineStart: `${at}%`, width: `${Math.min(size, 100 - at)}%` }} />
            </span>
            <span className={css.spanTime}>{event.ms === undefined ? '' : duration(event.ms, tr)}</span>
          </button>
          </Tooltip>
        )
      })}
      {requests !== undefined && requests.length > MAX_REQUESTS ? (
        <button className={`${css.link} ${css.moreRequests}`} onClick={() => { go({ section: 'network', request: requests[MAX_REQUESTS]!.key }) }} type="button">{tr('moreRequests', { count: count(requests.length - MAX_REQUESTS) })}</button>
      ) : null}
      {open ? <SpanDetail quiet={requests?.length === 0} session={session} span={span} t={t} /> : null}
    </>
  )
}

/** A row's figures, and its whole entry on demand. */
function SpanDetail({ span, session, quiet, t }: { span: Span; session: string; /** The network is watched, and no request was seen. */ quiet: boolean; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const [entry, setEntry] = useState<'closed' | 'loading' | Json>('closed')
  const seqRef = useRef(0)
  const whole = async (): Promise<void> => {
    const seq = ++seqRef.current
    if (entry !== 'closed') {
      setEntry('closed')
      return
    }
    setEntry('loading')
    try {
      const result = await fetchEvent(session, span.entry)
      if (seqRef.current === seq) setEntry(result)
    } catch (error) {
      if (seqRef.current === seq) setEntry({ error: engineAnswered(tr, error instanceof Error ? error.message : String(error)) })
    }
  }
  return (
    <div className={css.detail}>
      <Pairs pairs={detailPairs(tr, span)} />
      {span.kind === 'tool' && span.data.preview !== '' ? <p className={css.mono}>{span.data.preview}</p> : null}
      {span.kind === 'model' && span.data.preview !== '' ? <p>{span.data.preview}</p> : null}
      {quiet && span.kind !== 'model' ? <p className={css.note}>{tr('noRequestSeen')}</p> : null}
      <button className={css.link} onClick={() => { void whole() }} type="button">{entry === 'closed' ? tr('showEntry') : tr('hideEntry')}</button>
      {entry === 'loading' ? <p className={css.note}>{tr('loading')}</p> : null}
      {entry !== 'closed' && entry !== 'loading' ? <JsonView t={t} value={entry} /> : null}
    </div>
  )
}

/** A row's figures as pairs. */
function detailPairs(tr: Translate, span: Span): (readonly [string, ReactNode | null])[] {
  switch (span.kind) {
    case 'model': {
      const { data } = span
      return [
        [tr('started'), moment(data.time)],
        [tr('took'), data.durationMs === null ? null : duration(data.durationMs, tr)],
        [tr('firstToken'), data.firstTokenMs === null ? null : duration(data.firstTokenMs, tr)],
        [tr('model'), <Mono key="model">{data.provider}/{data.model}</Mono>],
        [tr('stopReason'), <span className={data.error !== null ? css.error : undefined} key="stop">{data.stopReason}</span>],
        [tr('error'), data.error],
        [tr('input'), count(data.usage.input)],
        [tr('cacheRead'), count(data.usage.cacheRead)],
        [tr('cacheWrite'), count(data.usage.cacheWrite)],
        [tr('output'), count(data.usage.output)],
        [tr('reasoningTokens'), data.usage.reasoning === null ? null : count(data.usage.reasoning)],
        [tr('cost'), data.cost === null ? tr('unknown') : `~${dollars(data.cost)}`],
        [tr('text'), tr('charsCount', { count: count(data.textChars) })],
        [tr('thinking'), data.thinkingChars === 0 ? null : tr('charsCount', { count: count(data.thinkingChars) })],
        [tr('callNames'), data.calls.length === 0 ? null : data.calls.map((call) => call.name).join(tr('commaJoin'))],
      ]
    }
    case 'tool': {
      const { data } = span
      return [
        [tr('tool'), <Mono key="tool">{data.name}</Mono>],
        [tr('call'), <Mono key="call">{data.callId}</Mono>],
        [tr('started'), moment(span.start)],
        [tr('took'), data.durationMs === null ? null : duration(data.durationMs, tr)],
        [tr('outcome'), data.isError ? <span className={css.error} key="failed">{tr('failed')}</span> : tr('ok')],
        [tr('size'), data.argumentBytes === null ? tr('charsCount', { count: count(data.chars) }) : tr('bytesChars', { bytes: bytes(data.argumentBytes, tr), count: count(data.chars) })],
        [tr('images'), data.images === 0 ? null : count(data.images)],
        [tr('error'), data.error],
      ]
    }
    case 'sub': {
      const { data } = span
      return [
        [tr('subCall'), <Mono key="tool">{data.name}</Mono>],
        [tr('call'), <Mono key="call">{data.callId}</Mono>],
        [tr('took'), data.durationMs === null ? null : duration(data.durationMs, tr)],
        [tr('outcome'), data.isError ? <span className={css.error} key="failed">{tr('failed')}</span> : tr('ok')],
        [tr('error'), data.error],
      ]
    }
    case 'waiting':
      return [
        [tr('tool'), <Mono key="tool">{span.name}</Mono>],
        [tr('call'), <Mono key="call">{span.callId}</Mono>],
        [tr('called'), moment(span.start)],
        [tr('outcome'), tr('outcomeWaiting')],
      ]
    case 'marker':
      return []
  }
}
