/** The proxy: what went through it, what waits, and how programs and browsers get to use it. */
import { useEffect, useId, useMemo, useState } from 'react'
import { Button, Input, SegmentedControl, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, type Body, type Detail, type Exchange, type State } from '../shared.ts'
import { matchesHost, outcomeOf, size, targetOf } from '../view.ts'
import css from './InspectionPage.module.css'
import { PausedView } from './PausedView.tsx'
import { SetupView } from './SetupView.tsx'
import { useInspection, type Inspection } from './useInspection.ts'

type View = 'requests' | 'paused' | 'setup'

const TLS_ROWS = [['version', 'Version'], ['cipher', 'Cipher'], ['sni', 'Server name'], ['alpn', 'ALPN'], ['issuer', 'Issuer'], ['validTo', 'Valid until']] as const

function Rows({ title, rows }: { title: string; rows: readonly [string, string][] }) {
  return (
    <section>
      <h3>{title}</h3>
      <dl className={css.pairs}>{rows.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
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

function Inside({ exchange }: { exchange: Exchange }) {
  const [detail, setDetail] = useState<Detail | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const { id, at, state, status, tls = {} } = exchange
  // Again when the answer starts and ends, because there is more to see then.
  useEffect(() => {
    const stop = new AbortController()
    fetch(`${DETAIL_ROUTE}?id=${id}&at=${at}`, { credentials: 'same-origin', signal: stop.signal })
      .then(async (response) => {
        const body = await response.json() as Detail & { error?: string }
        if (!response.ok) throw new Error(body.error)
        setDetail(body)
        setError(undefined)
      })
      .catch((reason: unknown) => { if (!stop.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { stop.abort() }
  }, [id, at, state, status])
  if (!detail) return <p className={css.inside}>{error ?? 'Loading'}</p>
  const agreed = TLS_ROWS.flatMap(([key, name]): [string, string][] => tls[key] ? [[name, tls[key]]] : [])
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{detail.method}</strong> {detail.url}</p>
      {detail.sent && <Content title="Sent" body={detail.sent} />}
      {detail.received && <Content title="Received" body={detail.received} />}
      <Rows title="Sent headers" rows={detail.requestHeaders} />
      {detail.responseHeaders && <Rows title="Received headers" rows={detail.responseHeaders} />}
      {agreed.length > 0 && <Rows title="Connection to the server" rows={agreed} />}
    </div>
  )
}

function Row({ exchange, busy, bypass }: { exchange: Exchange; busy: boolean; bypass: ((host: string) => void) | undefined }) {
  const [open, setOpen] = useState(false)
  const { text, tone } = outcomeOf(exchange)
  const target = targetOf(exchange)
  const { intercept } = exchange
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      {exchange.method === undefined
        ? <span className={css.name} title={target}>{target}</span>
        : <button type="button" className={css.name} title={target} aria-expanded={open} onClick={() => { setOpen(!open) }}>{target}</button>}
      <span className={css.outcome} data-tone={tone}>{text}</span>
      <span className={css.details}>
        <span>{new Date(exchange.at).toLocaleTimeString()}</span>
        <span>{exchange.protocol.toUpperCase()}{exchange.method && ` ${exchange.method}`}</span>
        {exchange.address !== undefined && exchange.address !== exchange.host && <span>{exchange.address}</span>}
        {exchange.ms !== undefined && <span>{exchange.ms < 1_000 ? `${exchange.ms} ms` : `${(exchange.ms / 1_000).toFixed(1)} s`}</span>}
        {exchange.sent + exchange.received > 0 && <span>{size(exchange.sent)} sent, {size(exchange.received)} received</span>}
        {(intercept === 'changed' || intercept === 'forwarded') && <Tag tone="neutral">{intercept}</Tag>}
      </span>
      {exchange.rejected && (
        <div className={css.hint}>
          <span>This program does not trust our certificate, or accepts only the one of the server.</span>
          {bypass && <Button size="sm" variant="outline" disabled={busy} onClick={() => { bypass(exchange.host) }}>Do not open up this host</Button>}
        </div>
      )}
      {open && <Inside exchange={exchange} />}
    </li>
  )
}

function RequestsView({ state, busy, send }: { state: State } & Pick<Inspection, 'busy' | 'send'>) {
  const [text, setText] = useState('')
  const [failedOnly, setFailedOnly] = useState(false)
  const wanted = text.trim().toLowerCase()
  const rows = state.exchanges.filter(exchange => (!failedOnly || outcomeOf(exchange).tone === 'failed') && `${targetOf(exchange)} ${exchange.address ?? ''}`.toLowerCase().includes(wanted))
  const bypass = (host: string): void => { void send(SETTINGS_ROUTE, { passthrough: [...state.passthrough, host] }) }
  return (
    <>
      <div className={css.bar}>
        <Input className={css.grow!} value={text} onChange={(event) => { setText(event.target.value) }} placeholder="Filter by host or address" aria-label="Filter" />
        <Button size="sm" variant="outline" onClick={() => { setFailedOnly(!failedOnly) }}>{failedOnly ? 'Show all' : 'Only failed'}</Button>
        <Button size="sm" variant="outline" disabled={busy || state.exchanges.length === 0} onClick={() => { void send(CLEAR_ROUTE, {}) }}>Clear</Button>
      </div>
      {rows.length === 0
        ? <p className={css.empty}>{state.exchanges.length > 0 ? 'Nothing matches the filter.' : state.running ? 'Nothing yet. Setup shows how a program uses the proxy.' : 'Turn the proxy on, then start a program with the variables under Setup.'}</p>
        : <ul className={css.rows}>{rows.map(exchange => <Row key={exchange.id} exchange={exchange} busy={busy} bypass={matchesHost(exchange.host, state.passthrough) ? undefined : bypass} />)}</ul>}
    </>
  )
}

function Limits() {
  return (
    <details className={css.limits}>
      <summary>What to know</summary>
      <ul>
        <li>Only programs that you point at the proxy are shown. bundsh itself does not use it: the Network plugin shows that.</li>
        <li>Only programs that have the password can use the proxy. It is in the variables under Setup, so do not share them.</li>
        <li>Known keys and tokens are masked here, but a secret in the middle of a text is not. Nothing is saved to a file.</li>
        <li>Programs that accept only the certificate of their server, WebSockets, and programs that need HTTP/2 work only with hosts that are not opened up.</li>
      </ul>
    </details>
  )
}

export function InspectionPage() {
  const id = useId()
  const { state, lost, busy, send, error } = useInspection()
  const [view, setView] = useState<View>('requests')
  // A request that waits shows it beside its buttons.
  const problem = view === 'paused' && state?.paused ? state.error : error ?? state?.error
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>SSL inspection</h1>
        <p className={css.intro}>What other programs on this computer send over HTTPS, when you send them through this proxy.</p>
        <div className={css.page}>
          <div className={css.setting}>
            <div>
              <strong>Proxy</strong>
              <p>{state?.running ? `Listens on 127.0.0.1:${state.port}, only on this computer, and asks for a password.` : 'Off. No program can use it.'}</p>
            </div>
            <Switch checked={state?.running ?? false} disabled={busy || !state} label="Proxy" onChange={(running) => { void send(SETTINGS_ROUTE, { running }) }} />
          </div>
          {lost !== undefined && <p className={css.error} role="status">Not connected to bundsh. Trying again.</p>}
          {problem !== undefined && <p className={css.error} role="alert">{problem}</p>}
          {state && (
            <>
              <SegmentedControl
                id={id} value={view} onChange={setView} label="SSL inspection"
                options={[{ value: 'requests', label: 'Requests' }, { value: 'paused', label: state.waiting > 0 ? `Paused (${state.waiting})` : 'Pause' }, { value: 'setup', label: 'Setup' }]}
              />
              <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
                {view === 'requests' && <RequestsView state={state} busy={busy} send={send} />}
                {view === 'paused' && <PausedView state={state} busy={busy} send={send} error={error} />}
                {view === 'setup' && <SetupView state={state} busy={busy} send={send} />}
              </div>
            </>
          )}
          <Limits />
        </div>
      </div>
    </div>
  )
}
