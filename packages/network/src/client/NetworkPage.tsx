/** Live requests and what is inside them, name lookups and the saved log. */
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, SegmentedControl, Switch, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AUDIT_ROUTE, CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type Body, type Detail, type NetworkEvent, type Status, type StreamMessage, type TlsInfo } from '../shared.ts'
import { curlOf, duration, hiddenIn, isUnusual, lookups, matches, outcomeOf, ownerOf, receive, size, targetOf, type Filter } from '../view.ts'
import { en, type Key } from './locales.ts'
import css from './NetworkPage.module.css'

type View = 'live' | 'dns' | 'audit'
type Title = (session: string) => string | undefined
type Translate = (key: Key, params?: Record<string, string | number>) => string

export interface NetworkPageInjected {
  readonly t: Translate
}

/** More rows than anyone reads, and few enough to draw again with each change. */
const MAX_ROWS = 300
const RETRY_MS = 5_000
const TYPING_MS = 250

const query = (values: Record<string, string | undefined>): string =>
  String(new URLSearchParams(Object.entries(values).filter((pair): pair is [string, string] => !!pair[1])))

async function send(route: string, body: object): Promise<void> {
  const response = await fetch(route, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  if (response.ok) return
  const { error } = await response.json().catch(() => ({})) as { error?: string }
  throw new Error(error ?? `The engine answered ${response.status}.`)
}

/** The system's connections are watched only while a stream is open, so a hidden page closes its own. */
function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden')
  useEffect(() => {
    const look = (): void => { setVisible(document.visibilityState !== 'hidden') }
    document.addEventListener('visibilitychange', look)
    return () => { document.removeEventListener('visibilitychange', look) }
  }, [])
  return visible
}

interface Live { events: ReadonlyMap<number, NetworkEvent>; status: Status | undefined; connected: boolean }

function useLive(): Live {
  const [live, setLive] = useState<Live>({ events: new Map(), status: undefined, connected: false })
  const visible = useVisible()
  useEffect(() => {
    if (!visible) return
    let source: EventSource
    let timer: ReturnType<typeof setTimeout> | undefined
    let retries = 0
    let disposed = false
    const open = (): void => {
      if (disposed) return
      source = new EventSource(STREAM_ROUTE)
      source.onmessage = ({ data }: MessageEvent<string>) => {
        let message: StreamMessage
        try {
          message = JSON.parse(data) as StreamMessage
        } catch {
          return
        }
        retries = 0
        setLive(({ events }) => ({ events: receive(events, message), status: message.status, connected: true }))
      }
      source.onerror = () => {
        setLive(before => ({ ...before, connected: false }))
        // The browser tries again after a lost connection, but not after an answer that is an error.
        if (!disposed && source.readyState === EventSource.CLOSED) {
          clearTimeout(timer)
          const delay = Math.min(RETRY_MS * 2 ** retries, 60_000)
          retries = Math.min(retries + 1, 8)
          timer = setTimeout(open, delay)
        }
      }
    }
    open()
    return () => {
      disposed = true
      clearTimeout(timer)
      source.close()
    }
  }, [visible])
  return live
}

const TLS_ROWS: readonly [keyof TlsInfo, Key][] = [['version', 'tlsVersion'], ['cipher', 'tlsCipher'], ['sni', 'tlsSni'], ['alpn', 'tlsAlpn'], ['issuer', 'tlsIssuer'], ['validTo', 'tlsValidTo']]

const clock = (at: number): string => new Date(at).toLocaleTimeString()
const dateAndClock = (at: number): string => new Date(at).toLocaleString()

/** What the outcome column says, in the page's language. The words of `outcomeOf` in `view.ts`, which the engine tests pin. */
function outcomeText(event: NetworkEvent, tr: Translate): string {
  const { text } = outcomeOf(event)
  if (text === 'open') return tr('outcomeOpen')
  if (text === 'closed') return tr('outcomeClosed')
  if (text === 'failed') return tr('outcomeFailed')
  const open = /^(\d+), open$/u.exec(text)
  if (open?.[1] !== undefined) return tr('outcomeStatusOpen', { status: open[1] })
  return text
}

/** Who made the connection, in the page's language. The words of `ownerOf` in `view.ts`. */
function ownerText(event: NetworkEvent, tr: Translate, title: Title): string {
  const owner = ownerOf(event, title)
  if (owner === 'No session') return tr('ownerNone')
  const subagent = /^Subagent of (.+)$/us.exec(owner)
  if (subagent?.[1] !== undefined) return tr('ownerSubagent', { name: subagent[1] })
  return owner
}

/** Errors this page raises itself, so that they translate. The rest pass through as they are. */
function explainError(text: string, tr: Translate): string {
  const answered = /^The engine answered (\d+)\.$/u.exec(text)
  if (answered?.[1] !== undefined) return tr('engineAnswered', { status: answered[1] })
  return text
}

/** A composition without an injected `t` (the tests) reads English. */
function trOf(t: Translate | undefined): Translate {
  return t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  })
}

function Headers({ title, rows }: { title: string; rows: readonly [string, string][] }) {
  return (
    <section>
      <h3>{title}</h3>
      <dl className={css.headers}>{rows.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    </section>
  )
}

/** Shows JSON with line breaks, and anything else as it is. */
function readable({ text = '', cut }: Body): string {
  if (cut || !/^\s*[[{]/u.test(text)) return text
  try { return JSON.stringify(JSON.parse(text), undefined, 2) } catch { return text }
}

function Content({ title, body, tr }: { title: string; body: Body; tr: Translate }) {
  const text = useMemo(() => readable(body), [body])
  return (
    <section>
      <h3>{title}</h3>
      {body.bytes === 0 ? <p>{tr('contentNothing')}</p> : body.text === undefined ? <p>{tr('bytesNotText', { bytes: body.bytes.toLocaleString() })}</p> : <pre tabIndex={0}>{text}</pre>}
      {body.cut && <p>{tr('cutNote', { bytes: body.bytes.toLocaleString() })}</p>}
    </section>
  )
}

function Inside({ event, tr }: { event: NetworkEvent; tr: Translate }) {
  const [detail, setDetail] = useState<Detail | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const { id, at, state, status, tls = {} } = event
  const [copied, setCopied] = useState(false)
  // Again when the answer starts and ends, because there is more to see then.
  useEffect(() => {
    const stop = new AbortController()
    fetch(`${DETAIL_ROUTE}?${query({ id: String(id), at: String(at) })}`, { credentials: 'same-origin', signal: stop.signal })
      .then(async (response) => {
        const body = await response.json() as Detail & { error?: string }
        if (!response.ok) throw new Error(body.error)
        setDetail(body)
        setError(undefined)
      })
      .catch((reason: unknown) => { if (!stop.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { stop.abort() }
  }, [id, at, state, status])
  if (error && !detail) return <p className={css.inside}>{error}</p>
  if (!detail) return <p className={css.inside}>{tr('loading')}</p>
  const curl = curlOf(detail)
  const copy = (): void => {
    navigator.clipboard?.writeText(curl!).then(() => {
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 1_500)
    }, () => {})
  }
  const agreed = TLS_ROWS.flatMap(([key, name]): [string, string][] => tls[key] ? [[tr(name), tls[key]]] : [])
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{detail.method}</strong> {detail.url}</p>
      {curl !== undefined && <div><Button size="sm" variant="outline" onClick={copy}>{copied ? tr('copied') : tr('copyCurl')}</Button></div>}
      {detail.sent ? <Content title={tr('sentTitle')} body={detail.sent} tr={tr} /> : <p>{tr('noReportContent')}</p>}
      {detail.received && <Content title={tr('receivedTitle')} body={detail.received} tr={tr} />}
      <Headers title={tr('sentHeaders')} rows={detail.requestHeaders} />
      {detail.responseHeaders && <Headers title={tr('receivedHeaders')} rows={detail.responseHeaders} />}
      {agreed.length > 0 && <Headers title="TLS" rows={agreed} />}
    </div>
  )
}

function Row({ event, title, tr, time }: { event: NetworkEvent; title: Title; tr: Translate; time: (at: number) => string }) {
  const [open, setOpen] = useState(false)
  const { tone } = outcomeOf(event)
  const target = targetOf(event, tr)
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      {event.method === undefined
        ? <span className={css.name} title={target}>{target}</span>
        : <Tooltip label={target} side="top" delayMs={500} onlyWhenClipped portal><button type="button" className={css.name} aria-expanded={open} onClick={() => { setOpen(!open) }}>{target}</button></Tooltip>}
      <span className={css.outcome} data-tone={tone}>{outcomeText(event, tr)}</span>
      <span className={css.details}>
        <span>{time(event.at)}</span>
        {!event.incoming && !event.unreported && <span className={css.owner}>{ownerText(event, tr, title)}</span>}
        <span>{event.protocol.toUpperCase()}{event.method && ` ${event.method}`}</span>
        {event.incoming && <span>{tr('toPort', { port: event.port ?? '' })}</span>}
        {event.address !== undefined && event.address !== event.host && event.host !== undefined && <span>{event.address}</span>}
        {event.ms !== undefined && <span>{duration(event.ms, tr)}</span>}
        {event.ms !== undefined && (event.sent || event.received) ? <span>{tr('sentReceived', { sent: size(event.sent ?? 0, tr), received: size(event.received ?? 0, tr) })}</span> : null}
        {event.first && <Tag tone="neutral">{tr('tagNewHost')}</Tag>}
        {event.incoming && <Tag tone="neutral">{tr('tagIncoming')}</Tag>}
        {event.unreported && <Tag tone="solid">{tr('tagUnreported')}</Tag>}
      </span>
      {open && <Inside event={event} tr={tr} />}
    </li>
  )
}

function Rows({ events, title, tr, time, empty }: { events: readonly NetworkEvent[]; title: Title; tr: Translate; time: (at: number) => string; empty: ReactNode }) {
  if (events.length === 0) return <p className={css.empty}>{empty}</p>
  return (
    <>
      <ul className={css.rows}>
        {events.slice(0, MAX_ROWS).map(event => <Row key={`${event.id} ${event.at}`} event={event} title={title} tr={tr} time={time} />)}
      </ul>
      {events.length > MAX_ROWS && <p className={css.note}>{tr('maxRowsNote', { max: MAX_ROWS, total: events.length })}</p>}
    </>
  )
}

function LiveView({ live, filter, title, tr }: { live: Live; filter: Filter; title: Title; tr: Translate }) {
  const [paused, setPaused] = useState<ReadonlyMap<number, NetworkEvent> | undefined>(undefined)
  const [unusualOnly, setUnusualOnly] = useState(false)
  const [failedOnly, setFailedOnly] = useState(false)
  const events = paused ?? live.events
  const shown = useMemo(() => [...events.values()].filter(event => matches(event, filter)).reverse(), [events, filter])
  const rows = shown.filter(event => (!unusualOnly || isUnusual(event)) && (!failedOnly || outcomeOf(event).tone === 'failed'))
  const open = shown.filter(event => event.state === 'open')
  const hidden = hiddenIn(events.values(), filter)
  return (
    <>
      <div className={css.bar}>
        <span className={css.count} aria-live="off">{tr('countOpen', { open: open.length, shown: shown.length })}{hidden > 0 && tr('countHidden', { hidden })}</span>
        <Button size="sm" variant="outline" onClick={() => { setFailedOnly(!failedOnly) }}>{failedOnly ? tr('showAll') : tr('onlyFailed')}</Button>
        <Button size="sm" variant="outline" onClick={() => { setUnusualOnly(!unusualOnly) }}>{unusualOnly ? tr('showAll') : tr('onlyUnusual')}</Button>
        <Button size="sm" variant="outline" onClick={() => { setPaused(paused ? undefined : live.events) }}>{paused ? tr('resume') : tr('pause')}</Button>
      </div>
      <Rows events={rows} title={title} tr={tr} time={clock} empty={failedOnly ? tr('emptyFailed') : unusualOnly ? tr('emptyUnusual') : filter.text.trim() ? tr('emptyFilter') : hidden > 0 ? tr('emptyLocal') : tr('emptyYet')} />
    </>
  )
}

function DnsView({ live, filter, tr }: { live: Live; filter: Filter; tr: Translate }) {
  const rows = useMemo(() => lookups([...live.events.values()].filter(event => matches(event, filter))), [live.events, filter])
  if (rows.length === 0 && filter.text.trim()) return <p className={css.empty}>{tr('emptyFilter')}</p>
  if (rows.length === 0) return <p className={css.empty}>{tr('dnsNone')}{!filter.local && tr('dnsNoneLocal')}{tr('dnsNoneHint')}</p>
  return (
    <ul className={css.rows}>
      {rows.slice(0, MAX_ROWS).map(({ name, addresses, count, failed, last, error }) => (
        <li key={name} className={css.row}>
          <span className={css.dot} data-tone={error ? 'failed' : 'done'} aria-hidden="true" />
          <span className={css.name} title={name}>{name}</span>
          <span className={css.outcome} data-tone={error ? 'failed' : 'done'}>{error ?? `${count}\u00d7`}</span>
          <span className={css.details}>
            <span>{clock(last)}</span>
            {addresses.map(address => <span key={address}>{address}</span>)}
            {failed > 0 && <span>{tr('dnsFailed', { failed, count })}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

function AuditView({ status, filter, title, tr }: { status: Status | undefined; filter: Filter; title: Title; tr: Translate }) {
  const [entries, setEntries] = useState<NetworkEvent[] | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState(0)
  const text = filter.text.trim()
  const local = filter.local ? '1' : '0'
  const on = status?.audit ?? false

  useEffect(() => {
    const stop = new AbortController()
    const timer = setTimeout(() => {
      fetch(`${AUDIT_ROUTE}?${query({ text, local })}`, { credentials: 'same-origin', signal: stop.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error(`The engine answered ${response.status}.`)
          setEntries((await response.json() as { entries: NetworkEvent[] }).entries)
          setError(undefined)
        })
        .catch((reason: unknown) => {
          if (!stop.signal.aborted) setError(tr('logReadError', { reason: explainError(reason instanceof Error ? reason.message : String(reason), tr) }))
        })
    }, TYPING_MS)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [text, local, on, asked, tr])

  const change = (route: string, body: object): void => {
    setBusy(true)
    setError(undefined)
    send(route, body)
      .then(() => { setAsked(count => count + 1) }, (reason: unknown) => { setError(explainError(reason instanceof Error ? reason.message : String(reason), tr)) })
      .finally(() => { setBusy(false) })
  }
  const shown = entries ?? []
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>{tr('saveLog')}</strong>
          <p>{tr('saveLogHint')}</p>
        </div>
        <Switch checked={on} disabled={busy || !status} label={tr('saveLog')} onChange={(audit) => { change(SETTINGS_ROUTE, { audit }) }} />
      </div>
      {on && (
        <div className={css.setting}>
          <div>
            <strong>{tr('saveInside')}</strong>
            <p>{tr('saveInsideHint')}</p>
          </div>
          <Switch checked={status?.content ?? false} disabled={busy} label={tr('saveInsideSwitch')} onChange={(content) => { change(SETTINGS_ROUTE, { content }) }} />
        </div>
      )}
      {status?.auditError && <p className={css.error} role="alert">{tr('auditWriteError', { error: status.auditError })}</p>}
      {error && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>
        <span className={css.count}>{entries ? tr('countSaved', { count: shown.length }) : tr('loading')}{!filter.local && tr('withoutLocal')}</span>
        <Button size="sm" variant="outline" onClick={() => { setAsked(asked + 1) }}>{tr('refresh')}</Button>
        <a className={css.link} href={`${AUDIT_ROUTE}?${query({ text, local, export: '1' })}`} download>{tr('export')}</a>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsking(true) }}>{tr('clear')}</Button>
      </div>
      {entries && <Rows events={shown} title={title} tr={tr} time={dateAndClock} empty={on ? tr('emptyAuditOn') : tr('emptyAuditOff')} />}
      <Modal
        open={asking} onClose={() => { setAsking(false) }} title={tr('modalTitle')} closeLabel={tr('close')} tone="warning"
        description={tr('modalDescription')}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setAsking(false) }}>{tr('cancel')}</Button>
            <Button variant="primary" onClick={() => { setAsking(false); change(CLEAR_ROUTE, {}) }}>{tr('delete')}</Button>
          </>
        )}
      />
    </>
  )
}

function Limits({ status, tr }: { status: Status | undefined; tr: Translate }) {
  return (
    <details className={css.limits}>
      <summary>{tr('limitsSummary')}</summary>
      <ul>
        <li>{tr('limitsBundsh')}</li>
        {status?.sockets === false
          ? <li>{tr('limitsNoSockets')}</li>
          : <li>{tr('limitsSockets')}</li>}
        <li>{tr('limitsNewHost')}</li>
        <li>{tr('limitsWebsockets')}</li>
      </ul>
    </details>
  )
}

function NetworkPage({ title, tr }: { title: Title; tr: Translate }) {
  const id = useId()
  const live = useLive()
  const [view, setView] = useState<View>('live')
  const [text, setText] = useState('')
  const [local, setLocal] = useState(false)
  const filter = useMemo(() => ({ text, local }), [text, local])
  const { status } = live
  return (
    <div className={css.page}>
      <SegmentedControl
        id={id} value={view} onChange={setView} label={tr('nav')}
        options={[{ value: 'live', label: tr('tabLive') }, { value: 'dns', label: tr('tabDns') }, { value: 'audit', label: tr('tabAudit') }]}
      />
      <div className={css.filter}>
        <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder={tr('filterPlaceholder')} aria-label={tr('filterLabel')} />
        <label><input type="checkbox" checked={local} onChange={(event) => { setLocal(event.target.checked) }} /> {tr('thisComputer')}</label>
      </div>
      <div role="status" style={{ display: 'contents' }}>{status && !live.connected && <p className={css.error}>{tr('notConnected')}</p>}</div>
      {status?.socketsError && <p className={css.error} role="alert">{tr('socketsError', { error: status.socketsError })}</p>}
      <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
        {view === 'live' && <LiveView live={live} filter={filter} title={title} tr={tr} />}
        {view === 'dns' && <DnsView live={live} filter={filter} tr={tr} />}
        {view === 'audit' && <AuditView status={status} filter={filter} title={title} tr={tr} />}
      </div>
      <Limits status={status} tr={tr} />
    </div>
  )
}

/** In the place of the chat: everything. */
export function AllNetwork({ useSessions, t }: PropsRuntime<'main'> & PropsLocale<'bundsh-network'> & Partial<NetworkPageInjected>) {
  const byId = useSessions(state => state.byId) as Readonly<Record<string, { displayTitle: string } | undefined>>
  const tr = useMemo(() => trOf(t), [t])
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>{tr('title')}</h1>
        <p className={css.intro}>{tr('intro')}</p>
        <NetworkPage title={id => byId[id]?.displayTitle} tr={tr} />
      </div>
    </div>
  )
}
