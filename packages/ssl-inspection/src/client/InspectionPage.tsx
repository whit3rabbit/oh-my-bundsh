/** The proxy: what went through it, what waits, and how programs and browsers get to use it. */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, SegmentedControl, Switch, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, type Body, type Detail, type Exchange, type Shell, type State, type TlsInfo } from '../shared.ts'
import { duration, matchesHost, outcomeOf, size, targetOf } from '../view.ts'
import css from './InspectionPage.module.css'
import { enOf, type Key } from './locales.ts'
import { PausedView, type Drafts } from './PausedView.tsx'
import { SetupView } from './SetupView.tsx'
import { StartView, type ShellChoice } from './StartView.tsx'
import { useInspection, type Inspection } from './useInspection.ts'

type View = 'requests' | 'paused' | 'setup'
type Translate = (key: Key, params?: Record<string, string | number>) => string

export interface InspectionPageInjected {
  readonly t: Translate
}

const TLS_ROWS: readonly [keyof TlsInfo, Key][] = [['version', 'tlsVersion'], ['cipher', 'tlsCipher'], ['sni', 'tlsSni'], ['alpn', 'tlsAlpn'], ['issuer', 'tlsIssuer'], ['validTo', 'tlsValidTo']]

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

function Inside({ exchange, tr }: { exchange: Exchange; tr: Translate }) {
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
  if (!detail) return <p className={css.inside}>{error ?? tr('loading')}</p>
  const agreed = TLS_ROWS.flatMap(([key, name]): [string, string][] => tls[key] ? [[tr(name), tls[key]]] : [])
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{detail.method}</strong> {detail.url}</p>
      {detail.sent && <Content title={tr('sentTitle')} body={detail.sent} tr={tr} />}
      {detail.received && <Content title={tr('receivedTitle')} body={detail.received} tr={tr} />}
      <Rows title={tr('sentHeaders')} rows={detail.requestHeaders} />
      {detail.responseHeaders && <Rows title={tr('receivedHeaders')} rows={detail.responseHeaders} />}
      {agreed.length > 0 && <Rows title={tr('serverConn')} rows={agreed} />}
    </div>
  )
}

/** What the outcome column says, in the page's language. The words of `outcomeOf` in `view.ts`, which the engine tests pin. */
function outcomeText(exchange: Exchange, tr: Translate): string {
  const { text } = outcomeOf(exchange)
  if (text === 'open') return tr('outcomeOpen')
  if (text === 'closed') return tr('outcomeClosed')
  if (text === 'failed') return tr('outcomeFailed')
  if (text === 'paused') return tr('outcomePaused')
  if (text === 'not opened up') return tr('outcomeNotOpenedUp')
  if (text === 'certificate refused') return tr('outcomeCertificateRefused')
  if (text === 'dropped') return tr('outcomeDropped')
  if (text === 'given up by the program') return tr('outcomeGivenUp')
  if (text === 'refused: too many are paused') return tr('outcomeTooManyPaused')
  if (text === 'certificate was deleted') return tr('outcomeCaDeleted')
  const open = /^(\d+), open$/u.exec(text)
  if (open?.[1] !== undefined) return tr('outcomeStatusOpen', { status: open[1] })
  return text
}

function Row({ exchange, bypass, showPaused, tr }: { exchange: Exchange; bypass: ((host: string) => void) | undefined; showPaused: () => void; tr: Translate }) {
  const [open, setOpen] = useState(false)
  const { tone } = outcomeOf(exchange)
  const target = targetOf(exchange)
  const { intercept } = exchange
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      {exchange.method === undefined
        ? <span className={css.name} title={target}>{target}</span>
        : <Tooltip label={target} side="top" delayMs={500} onlyWhenClipped portal><button type="button" className={css.name} aria-expanded={open} onClick={() => { setOpen(!open) }}>{target}</button></Tooltip>}
      <span className={css.outcome} data-tone={tone}>{outcomeText(exchange, tr)}</span>
      <span className={css.details}>
        <span>{new Date(exchange.at).toLocaleTimeString()}</span>
        <span>{exchange.protocol.toUpperCase()}{exchange.method && ` ${exchange.method}`}</span>
        {exchange.address !== undefined && exchange.address !== exchange.host && <span>{exchange.address}</span>}
        {exchange.ms !== undefined && <span>{duration(exchange.ms, tr)}</span>}
        {exchange.sent + exchange.received > 0 && <span>{tr('sentReceived', { sent: size(exchange.sent, tr), received: size(exchange.received, tr) })}</span>}
        {(intercept === 'changed' || intercept === 'forwarded') && <Tag tone="neutral">{tr(intercept === 'changed' ? 'tagChanged' : 'tagForwarded')}</Tag>}
      </span>
      {exchange.state === 'open' && intercept === 'paused' && (
        <div className={css.hint}>
          <span>{tr('waitsHint')}</span>
          <Button size="sm" variant="outline" aria-label={`${tr('showPaused')}: ${target}`} onClick={showPaused}>{tr('showPaused')}</Button>
        </div>
      )}
      {exchange.rejected && (
        <div className={css.hint}>
          <span>{tr('bypassHint')}</span>
          {bypass && <Button size="sm" variant="outline" onClick={() => { bypass(exchange.host) }}>{tr('bypass')}</Button>}
        </div>
      )}
      {open && <Inside exchange={exchange} tr={tr} />}
    </li>
  )
}

function RequestsView({ state, busy, send, shell, setShell, showPaused, tr }: { state: State; showPaused: () => void } & Pick<Inspection, 'busy' | 'send'> & ShellChoice & { tr: Translate }) {
  const [text, setText] = useState('')
  const [failedOnly, setFailedOnly] = useState(false)
  const wanted = text.trim().toLowerCase()
  const rows = state.exchanges.filter(exchange => (!failedOnly || outcomeOf(exchange).tone === 'failed') && `${targetOf(exchange)} ${exchange.address ?? ''}`.toLowerCase().includes(wanted))
  const bypass = (host: string): void => { void send(SETTINGS_ROUTE, { passthrough: [...state.passthrough, host] }) }
  if (state.exchanges.length === 0) return <StartView state={state} busy={busy} send={send} shell={shell} setShell={setShell} tr={tr} />
  return (
    <>
      <div className={css.bar}>
        <Input className={css.grow!} value={text} onChange={(event) => { setText(event.target.value) }} placeholder={tr('filterPlaceholder')} aria-label={tr('filterLabel')} />
        <Button size="sm" variant="outline" onClick={() => { setFailedOnly(!failedOnly) }}>{failedOnly ? tr('showAll') : tr('onlyFailed')}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(CLEAR_ROUTE, {}) }}>{tr('clear')}</Button>
      </div>
      {rows.length === 0
        ? <p className={css.empty}>{tr('emptyFilter')}</p>
        : <ul className={css.rows}>{rows.map(exchange => <Row key={exchange.id} exchange={exchange} bypass={matchesHost(exchange.host, state.passthrough) ? undefined : bypass} showPaused={showPaused} tr={tr} />)}</ul>}
    </>
  )
}

function Limits({ tr }: { tr: Translate }) {
  return (
    <details className={css.limits}>
      <summary>{tr('limitsSummary')}</summary>
      <ul>
        <li>{tr('limitsPointed')}</li>
        <li>{tr('limitsLocal')}</li>
        <li>{tr('limitsPassword')}</li>
        <li>{tr('limitsMasked')}</li>
        <li>{tr('limitsPinned')}</li>
      </ul>
    </details>
  )
}

export function InspectionPage({ t }: PropsRuntime<'main'> & PropsLocale<'bundsh-ssl-inspection'> & Partial<InspectionPageInjected>) {
  const id = useId()
  const { state, lost, busy, send, error } = useInspection()
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => enOf(t), [t])
  const [chosen, setView] = useState<View | undefined>(undefined)
  const [chosenShell, setShell] = useState<Shell | undefined>(undefined)
  const drafts = useRef<Drafts>(new Map())
  const shell = chosenShell ?? state?.shell ?? 'posix'
  // Whoever comes here while a program waits wants to let it go. Later, only a click changes the view.
  const first = useRef<View | undefined>(undefined)
  if (state) first.current ??= state.waiting > 0 ? 'paused' : 'requests'
  const view = chosen ?? first.current ?? 'requests'
  // A request that waits shows it beside its buttons.
  const problem = view === 'paused' && state?.paused ? state.error : error ?? state?.error
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>{tr('title')}</h1>
        <p className={css.intro}>{tr('intro')}</p>
        <div className={css.page}>
          <div className={css.setting}>
            <div>
              <strong>{tr('proxyTitle')}</strong>
              <p>{state?.running ? tr('proxyOn', { port: state.port ?? '' }) : tr('proxyOff')}</p>
            </div>
            <Switch checked={state?.running ?? false} disabled={busy || !state} label={tr('proxyTitle')} onChange={(running) => { void send(SETTINGS_ROUTE, { running }) }} />
          </div>
          <div role="status" style={{ display: 'contents' }}>{lost !== undefined && <p className={css.error}>{tr('notConnected')}</p>}</div>
          {problem !== undefined && <p className={css.error} role="alert">{problem}</p>}
          {state && (
            <>
              <SegmentedControl
                id={id} value={view} onChange={setView} label={tr('title')}
                options={[{ value: 'requests', label: tr('tabRequests') }, { value: 'paused', label: state.waiting > 0 ? tr('tabPaused', { waiting: state.waiting }) : tr('tabPause') }, { value: 'setup', label: tr('tabSetup') }]}
              />
              <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
                {view === 'requests' && <RequestsView state={state} busy={busy} send={send} shell={shell} setShell={setShell} showPaused={() => { setView('paused') }} tr={tr} />}
                {view === 'paused' && <PausedView state={state} drafts={drafts.current} busy={busy} send={send} error={error} tr={tr} />}
                {view === 'setup' && <SetupView state={state} busy={busy} send={send} shell={shell} setShell={setShell} tr={tr} />}
              </div>
            </>
          )}
          <Limits tr={tr} />
        </div>
      </div>
    </div>
  )
}
