/** Live connections, name lookups and the saved log. */
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, SegmentedControl, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AUDIT_ROUTE, CLEAR_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type AuditEntry, type NetworkEvent, type Status, type StreamMessage } from '../shared.ts'
import { duration, hiddenIn, isLocal, lookups, matches, outcomeOf, ownerOf, receive, targetOf, type Filter } from '../view.ts'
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

/** Programs are watched only while a stream is open, so a hidden page closes its own. */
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

function useLive(session: string | undefined): Live {
  const [live, setLive] = useState<Live>({ events: new Map(), status: undefined, connected: false })
  const visible = useVisible()
  useEffect(() => {
    if (!visible) return
    let source: EventSource
    let timer: ReturnType<typeof setTimeout> | undefined
    const open = (): void => {
      source = new EventSource(`${STREAM_ROUTE}?${query({ session })}`)
      source.onmessage = ({ data }: MessageEvent<string>) => {
        const message = JSON.parse(data) as StreamMessage
        setLive(({ events }) => ({ events: receive(events, message), status: message.status, connected: true }))
      }
      source.onerror = () => {
        setLive(before => ({ ...before, connected: false }))
        // The browser tries again after a lost connection, but not after an answer that is an error.
        if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, RETRY_MS)
      }
    }
    open()
    return () => {
      clearTimeout(timer)
      source.close()
    }
  }, [session, visible])
  return live
}

const clock = (at: number): string => new Date(at).toLocaleTimeString()
const dateAndClock = (at: number): string => new Date(at).toLocaleString()

function Row({ event, title, time }: { event: AuditEntry; title: Title | undefined; time: (at: number) => string }) {
  const { text, tone } = outcomeOf(event)
  const target = targetOf(event)
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      <span className={css.name} title={target}>{target}</span>
      <span className={css.outcome} data-tone={tone}>{text}</span>
      <span className={css.details}>
        <span>{time(event.at)}</span>
        {title && <span className={css.owner}>{ownerOf(event, title)}</span>}
        <span>{event.source === 'engine' ? 'bundsh' : event.program ?? 'program'}</span>
        <span>{event.protocol.toUpperCase()}</span>
        {event.address !== undefined && event.address !== event.host && event.host !== undefined && <span>{event.address}</span>}
        {event.ms !== undefined && <span>{duration(event.ms)}</span>}
        {event.source === 'program' && <Tag tone="neutral">sampled</Tag>}
      </span>
    </li>
  )
}

function Rows({ events, title, time, empty }: { events: readonly (AuditEntry & { id?: number })[]; title: Title | undefined; time: (at: number) => string; empty: ReactNode }) {
  if (events.length === 0) return <p className={css.empty}>{empty}</p>
  return (
    <>
      <ul className={css.rows}>
        {events.slice(0, MAX_ROWS).map((event, index) => <Row key={event.id ?? index} event={event} title={title} time={time} />)}
      </ul>
      {events.length > MAX_ROWS && <p className={css.note}>The latest {MAX_ROWS} of {events.length}. Use the filter to find others.</p>}
    </>
  )
}

function LiveView({ live, filter, title }: { live: Live; filter: Filter; title: Title | undefined }) {
  const [paused, setPaused] = useState<ReadonlyMap<number, NetworkEvent> | undefined>(undefined)
  const [openOnly, setOpenOnly] = useState(false)
  const events = paused ?? live.events
  const shown = useMemo(() => [...events.values()].filter(event => matches(event, filter)).reverse(), [events, filter])
  const open = shown.filter(event => event.state === 'open')
  const hidden = hiddenIn(events.values(), filter)
  return (
    <>
      <div className={css.bar}>
        <span className={css.count} aria-live="off">{open.length} open, {shown.length} in all{hidden > 0 && `, ${hidden} on this computer hidden`}</span>
        <Button size="sm" variant="outline" onClick={() => { setOpenOnly(!openOnly) }}>{openOnly ? 'Show all' : 'Only open'}</Button>
        <Button size="sm" variant="outline" onClick={() => { setPaused(paused ? undefined : live.events) }}>{paused ? 'Resume' : 'Pause'}</Button>
      </div>
      <Rows events={openOnly ? open : shown} title={title} time={clock} empty={openOnly ? 'Nothing is open right now.' : filter.text.trim() ? 'Nothing matches the filter.' : hidden > 0 ? 'Only connections on this computer so far. Tick This computer to see them.' : 'No connections yet. They appear here as they happen.'} />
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

function AuditView({ status, session, filter, title }: { status: Status | undefined; session: string | undefined; filter: Filter; title: Title | undefined }) {
  const [entries, setEntries] = useState<AuditEntry[] | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState(0)
  const text = filter.text.trim()
  const on = status?.audit ?? false

  useEffect(() => {
    const stop = new AbortController()
    const timer = setTimeout(() => {
      fetch(`${AUDIT_ROUTE}?${query({ session, text })}`, { credentials: 'same-origin', signal: stop.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error(`The engine answered ${response.status}.`)
          setEntries((await response.json() as { entries: AuditEntry[] }).entries)
          setError(undefined)
        })
        .catch((reason: unknown) => { if (!stop.signal.aborted) setError(`Cannot read the log. ${reason instanceof Error ? reason.message : ''}`) })
    }, TYPING_MS)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [session, text, on, asked])

  const change = (route: string, body: object): void => {
    setBusy(true)
    setError(undefined)
    send(route, body)
      .then(() => { setAsked(count => count + 1) }, (reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { setBusy(false) })
  }
  const shown = entries?.filter(entry => filter.local || !isLocal(entry)) ?? []
  const hidden = hiddenIn(entries ?? [], filter)
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>Save a log</strong>
          <p>Writes each connection of every session to a file on this computer, for 14 days. Programs are then watched all the time.</p>
        </div>
        <Switch checked={on} disabled={busy || !status} label="Save a log" onChange={(audit) => { change(SETTINGS_ROUTE, { audit }) }} />
      </div>
      {status?.auditError && <p className={css.error} role="alert">The log cannot be written: {status.auditError}. bundsh tries again with the next connection.</p>}
      {error && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>
        <span className={css.count}>{entries ? `${shown.length} saved` : 'Loading'}{hidden > 0 && `, ${hidden} on this computer hidden`}</span>
        <Button size="sm" variant="outline" onClick={() => { setAsked(asked + 1) }}>Refresh</Button>
        <a className={css.link} href={`${AUDIT_ROUTE}?${query({ session, text, export: '1' })}`} download>Export</a>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsking(true) }}>Clear</Button>
      </div>
      {entries && <Rows events={shown} title={title} time={dateAndClock} empty={on ? 'Nothing saved that matches yet.' : 'The log is off and has nothing that matches.'} />}
      <Modal
        open={asking} onClose={() => { setAsking(false) }} title="Delete the log?" closeLabel="Close" tone="warning"
        description="This deletes the saved connections of all sessions. It cannot be undone."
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
        {status?.programs === false
          ? <li>On this system only bundsh's own requests are shown, not those of programs.</li>
          : <li>Programs are looked at once a second and marked "sampled". A shorter connection can be missed, and only its address is known, not its name.</li>}
        <li>Programs that bundsh does not start for a session, such as those in a terminal tab, can appear without one, and only under all sessions.</li>
        <li>A program that several sessions share, such as a language server, counts for the one that started it.</li>
        <li>Pages in your browser, and commands on another computer over SSH, are not covered.</li>
      </ul>
    </details>
  )
}

function NetworkPage({ session, title }: { session: string | undefined; title: Title | undefined }) {
  const id = useId()
  const live = useLive(session)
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
        <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder="Filter by host, address or program" aria-label="Filter" />
        <label><input type="checkbox" checked={local} onChange={(event) => { setLocal(event.target.checked) }} /> This computer</label>
      </div>
      {status && !live.connected && <p className={css.error} role="status">Not connected to bundsh. Trying again.</p>}
      {status?.programsError && <p className={css.error} role="alert">Programs cannot be seen: {status.programsError}.</p>}
      <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
        {view === 'live' && <LiveView live={live} filter={filter} title={title} />}
        {view === 'dns' && <DnsView live={live} filter={filter} />}
        {view === 'audit' && <AuditView status={status} session={session} filter={filter} title={title} />}
      </div>
      <Limits status={status} />
    </div>
  )
}

/** In the sidebar on the right: this session with its subagents. */
export function SessionNetwork({ sessionId }: PropsRuntime<'sidebar.right.pane.tab'>) {
  return <div className={css.tab}><NetworkPage key={sessionId} session={sessionId} title={undefined} /></div>
}

/** In the place of the chat: everything. */
export function AllNetwork({ useSessions }: PropsRuntime<'main'>) {
  const byId = useSessions(state => state.byId) as Readonly<Record<string, { displayTitle: string } | undefined>>
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>Network</h1>
        <p className={css.intro}>What bundsh and the programs of its sessions connect to.</p>
        <NetworkPage session={undefined} title={id => byId[id]?.displayTitle} />
      </div>
    </div>
  )
}
