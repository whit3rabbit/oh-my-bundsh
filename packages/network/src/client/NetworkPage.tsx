/** Live requests and what is inside them, name lookups and the saved log. */
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, SegmentedControl, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AUDIT_ROUTE, CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type Body, type Detail, type NetworkEvent, type Status, type StreamMessage } from '../shared.ts'
import { curlOf, duration, hiddenIn, isUnusual, lookups, matches, outcomeOf, ownerOf, receive, size, targetOf, type Filter } from '../view.ts'
import css from './NetworkPage.module.css'

type View = 'live' | 'dns' | 'audit'
type Title = (session: string) => string | undefined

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

const TLS_ROWS = [['version', 'Version'], ['cipher', 'Cipher'], ['sni', 'Server name'], ['alpn', 'ALPN'], ['issuer', 'Issuer'], ['validTo', 'Valid until']] as const

const clock = (at: number): string => new Date(at).toLocaleTimeString()
const dateAndClock = (at: number): string => new Date(at).toLocaleString()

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

function Content({ title, body }: { title: string; body: Body }) {
  const text = useMemo(() => readable(body), [body])
  return (
    <section>
      <h3>{title}</h3>
      {body.bytes === 0 ? <p>Nothing</p> : body.text === undefined ? <p>{body.bytes.toLocaleString()} bytes that are not text</p> : <pre tabIndex={0}>{text}</pre>}
      {body.cut && <p>Only the start is shown. All of it was {body.bytes.toLocaleString()} bytes.</p>}
    </section>
  )
}

function Inside({ event }: { event: NetworkEvent }) {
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
  if (!detail) return <p className={css.inside}>Loading</p>
  const curl = curlOf(detail)
  const copy = (): void => {
    navigator.clipboard?.writeText(curl!).then(() => {
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 1_500)
    }, () => {})
  }
  const agreed = TLS_ROWS.flatMap(([key, name]): [string, string][] => tls[key] ? [[name, tls[key]]] : [])
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{detail.method}</strong> {detail.url}</p>
      {curl !== undefined && <div><Button size="sm" variant="outline" onClick={copy}>{copied ? 'Copied' : 'Copy as cURL'}</Button></div>}
      {detail.sent ? <Content title="Sent" body={detail.sent} /> : <p>Bun does not report the content of this kind of request.</p>}
      {detail.received && <Content title="Received" body={detail.received} />}
      <Headers title="Sent headers" rows={detail.requestHeaders} />
      {detail.responseHeaders && <Headers title="Received headers" rows={detail.responseHeaders} />}
      {agreed.length > 0 && <Headers title="TLS" rows={agreed} />}
    </div>
  )
}

function Row({ event, title, time }: { event: NetworkEvent; title: Title; time: (at: number) => string }) {
  const [open, setOpen] = useState(false)
  const { text, tone } = outcomeOf(event)
  const target = targetOf(event)
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      {event.method === undefined
        ? <span className={css.name} title={target}>{target}</span>
        : <button type="button" className={css.name} title={target} aria-expanded={open} onClick={() => { setOpen(!open) }}>{target}</button>}
      <span className={css.outcome} data-tone={tone}>{text}</span>
      <span className={css.details}>
        <span>{time(event.at)}</span>
        {!event.incoming && !event.unreported && <span className={css.owner}>{ownerOf(event, title)}</span>}
        <span>{event.protocol.toUpperCase()}{event.method && ` ${event.method}`}</span>
        {event.incoming && <span>to port {event.port}</span>}
        {event.address !== undefined && event.address !== event.host && event.host !== undefined && <span>{event.address}</span>}
        {event.ms !== undefined && <span>{duration(event.ms)}</span>}
        {event.ms !== undefined && (event.sent || event.received) ? <span>{size(event.sent ?? 0)} sent, {size(event.received ?? 0)} received</span> : null}
        {event.first && <Tag tone="neutral">new host</Tag>}
        {event.incoming && <Tag tone="neutral">coming in</Tag>}
        {event.unreported && <Tag tone="solid">not reported</Tag>}
      </span>
      {open && <Inside event={event} />}
    </li>
  )
}

function Rows({ events, title, time, empty }: { events: readonly NetworkEvent[]; title: Title; time: (at: number) => string; empty: ReactNode }) {
  if (events.length === 0) return <p className={css.empty}>{empty}</p>
  return (
    <>
      <ul className={css.rows}>
        {events.slice(0, MAX_ROWS).map(event => <Row key={`${event.id} ${event.at}`} event={event} title={title} time={time} />)}
      </ul>
      {events.length > MAX_ROWS && <p className={css.note}>The latest {MAX_ROWS} of {events.length}. Use the filter to find others.</p>}
    </>
  )
}

function LiveView({ live, filter, title }: { live: Live; filter: Filter; title: Title }) {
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
        <span className={css.count} aria-live="off">{open.length} open, {shown.length} in all{hidden > 0 && `, ${hidden} on this computer hidden`}</span>
        <Button size="sm" variant="outline" onClick={() => { setFailedOnly(!failedOnly) }}>{failedOnly ? 'Show all' : 'Only failed'}</Button>
        <Button size="sm" variant="outline" onClick={() => { setUnusualOnly(!unusualOnly) }}>{unusualOnly ? 'Show all' : 'Only unusual'}</Button>
        <Button size="sm" variant="outline" onClick={() => { setPaused(paused ? undefined : live.events) }}>{paused ? 'Resume' : 'Pause'}</Button>
      </div>
      <Rows events={rows} title={title} time={clock} empty={failedOnly ? 'Nothing that failed.' : unusualOnly ? 'Nothing unusual: no new host, nobody who connected to bundsh, and nothing that Bun did not report.' : filter.text.trim() ? 'Nothing matches the filter.' : hidden > 0 ? 'Only connections on this computer so far. Tick This computer to see them.' : 'Nothing yet. Requests appear here as they happen.'} />
    </>
  )
}

function DnsView({ live, filter }: { live: Live; filter: Filter }) {
  const rows = useMemo(() => lookups([...live.events.values()].filter(event => matches(event, filter))), [live.events, filter])
  if (rows.length === 0 && filter.text.trim()) return <p className={css.empty}>Nothing matches the filter.</p>
  if (rows.length === 0) return <p className={css.empty}>No lookups yet{!filter.local && ', apart from those for this computer'}. A connection that is used again, or that goes through a proxy, needs none.</p>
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
            {failed > 0 && <span>{failed} of {count} failed</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

function AuditView({ status, filter, title }: { status: Status | undefined; filter: Filter; title: Title }) {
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
        .catch((reason: unknown) => { if (!stop.signal.aborted) setError(`Cannot read the log. ${reason instanceof Error ? reason.message : ''}`) })
    }, TYPING_MS)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [text, local, on, asked])

  const change = (route: string, body: object): void => {
    setBusy(true)
    setError(undefined)
    send(route, body)
      .then(() => { setAsked(count => count + 1) }, (reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { setBusy(false) })
  }
  const shown = entries ?? []
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>Save a log</strong>
          <p>Writes who bundsh was connected to, and when, to a file on this computer, for 14 days.</p>
        </div>
        <Switch checked={on} disabled={busy || !status} label="Save a log" onChange={(audit) => { change(SETTINGS_ROUTE, { audit }) }} />
      </div>
      {on && (
        <div className={css.setting}>
          <div>
            <strong>Save what is inside, too</strong>
            <p>Your messages, code and the answers are then in these files. Known keys and tokens are masked, but a secret in the middle of a text is not.</p>
          </div>
          <Switch checked={status?.content ?? false} disabled={busy} label="Save what is inside" onChange={(content) => { change(SETTINGS_ROUTE, { content }) }} />
        </div>
      )}
      {status?.auditError && <p className={css.error} role="alert">The log cannot be written: {status.auditError}. bundsh tries again with the next connection.</p>}
      {error && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>
        <span className={css.count}>{entries ? `${shown.length} saved` : 'Loading'}{!filter.local && ', without those on this computer'}</span>
        <Button size="sm" variant="outline" onClick={() => { setAsked(asked + 1) }}>Refresh</Button>
        <a className={css.link} href={`${AUDIT_ROUTE}?${query({ text, local, export: '1' })}`} download>Export</a>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsking(true) }}>Clear</Button>
      </div>
      {entries && <Rows events={shown} title={title} time={dateAndClock} empty={on ? 'Nothing saved that matches yet.' : 'The log is off and has nothing that matches.'} />}
      <Modal
        open={asking} onClose={() => { setAsking(false) }} title="Delete the log?" closeLabel="Close" tone="warning"
        description="This deletes the saved connections of all sessions, with what was inside them. It cannot be undone."
        footer={(
          <>
            <Button variant="outline" onClick={() => { setAsking(false) }}>Cancel</Button>
            <Button variant="primary" onClick={() => { setAsking(false); change(CLEAR_ROUTE, {}) }}>Delete</Button>
          </>
        )}
      />
    </>
  )
}

function Limits({ status }: { status: Status | undefined }) {
  return (
    <details className={css.limits}>
      <summary>What this cannot see</summary>
      <ul>
        <li>Only bundsh itself is watched. Programs that it starts, such as shell commands, MCP servers and the agent's browser, make connections of their own that are not shown.</li>
        {status?.sockets === false
          ? <li>On this system, bundsh cannot check for connections that Bun did not report, or see who connected to it.</li>
          : <li>The system's own list is compared once a second. A shorter connection that Bun did not report can be missed.</li>}
        <li>"New host" means since bundsh started, or since the log began if it is on.</li>
        <li>The content of WebSockets and of a few requests made in another way is not shown.</li>
      </ul>
    </details>
  )
}

function NetworkPage({ title }: { title: Title }) {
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
        id={id} value={view} onChange={setView} label="Network"
        options={[{ value: 'live', label: 'Live' }, { value: 'dns', label: 'DNS' }, { value: 'audit', label: 'Audit' }]}
      />
      <div className={css.filter}>
        <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder="Filter by host or address" aria-label="Filter" />
        <label><input type="checkbox" checked={local} onChange={(event) => { setLocal(event.target.checked) }} /> This computer</label>
      </div>
      {status && !live.connected && <p className={css.error} role="status">Not connected to bundsh. Trying again.</p>}
      {status?.socketsError && <p className={css.error} role="alert">The system's list of connections cannot be read: {status.socketsError}.</p>}
      <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
        {view === 'live' && <LiveView live={live} filter={filter} title={title} />}
        {view === 'dns' && <DnsView live={live} filter={filter} />}
        {view === 'audit' && <AuditView status={status} filter={filter} title={title} />}
      </div>
      <Limits status={status} />
    </div>
  )
}

/** In the place of the chat: everything. */
export function AllNetwork({ useSessions }: PropsRuntime<'main'>) {
  const byId = useSessions(state => state.byId) as Readonly<Record<string, { displayTitle: string } | undefined>>
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>Network</h1>
        <p className={css.intro}>What bundsh itself sends and receives. Click a request to look inside.</p>
        <NetworkPage title={id => byId[id]?.displayTitle} />
      </div>
    </div>
  )
}
