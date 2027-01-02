/** The list of requests with its filters, and what is inside the chosen one beside it. */
import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button, Input, SegmentedControl, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CLEAR_ROUTE, DETAIL_ROUTE, REPEAT_ROUTE, SEND_ROUTE, SETTINGS_ROUTE, type Body, type Detail, type Edit, type Exchange, type State, type TlsInfo } from '../shared.ts'
import { curlOf, duration, matchesFilter, matchesHost, OUTCOMES, outcomeOf, size, targetOf, type Filters, type Outcome } from '../view.ts'
import { copyText } from './Command.tsx'
import { Editor, type Drafts } from './Editor.tsx'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import { StartView, type ShellChoice } from './StartView.tsx'
import type { Inspection } from './useInspection.ts'

type Translate = (key: Key, params?: Record<string, string | number>) => string

/** A thousand rows at once would make each change slow. */
const ROWS = 300

const OUTCOME_KEYS: Record<Outcome, Key> = {
  'all': 'filterAny', 'open': 'filterOpen', '2': 'filter2', '3': 'filter3', '4': 'filter4', '5': 'filter5', 'failed': 'filterFailed', 'passed': 'filterPassed', 'changed': 'filterChanged',
}
const TLS_ROWS: readonly [keyof TlsInfo, Key][] = [['version', 'tlsVersion'], ['cipher', 'tlsCipher'], ['sni', 'tlsSni'], ['alpn', 'tlsAlpn'], ['issuer', 'tlsIssuer'], ['validTo', 'tlsValidTo']]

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

function Content({ body, tr }: { body: Body; tr: Translate }) {
  const text = useMemo(() => readable(body), [body])
  return (
    <section>
      <h3>{tr('bodyTitle')}</h3>
      {body.bytes === 0 ? <p>{tr('contentNothing')}</p> : body.text === undefined ? <p>{tr('bytesNotText', { bytes: body.bytes.toLocaleString() })}</p> : <pre tabIndex={0}>{text}</pre>}
      {body.cut && <p>{tr('cutNote', { bytes: body.bytes.toLocaleString() })}</p>}
    </section>
  )
}

type Part = 'request' | 'answer' | 'connection'

/** `again` starts to edit it, if it can be sent again. */
function Inside({ exchange, close, again, form, tr }: { exchange: Exchange; close: () => void; again: (() => void) | undefined; form: ReactNode; tr: Translate }) {
  const name = useId()
  const [part, setPart] = useState<Part>(exchange.repeated ? 'answer' : 'request')
  const [detail, setDetail] = useState<Detail | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [copied, setCopied] = useState<boolean | undefined>(undefined)
  const { id, at, state, status, sent, received, tls = {}, address } = exchange
  // Again whenever there is more to see, such as the next part of a stream.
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
  }, [id, at, state, status, sent, received])
  const agreed = TLS_ROWS.flatMap(([key, label]): [string, string][] => tls[key] ? [[tr(label), tls[key]]] : [])
  const facts: [string, string][] = [
    [tr('columnTime'), new Date(at).toLocaleString()], [tr('columnHost'), targetOf(exchange)], ...address === undefined ? [] : [[tr('factAddress'), address] as [string, string]],
    [tr('columnSize'), tr('sentReceived', { sent: size(sent, tr), received: size(received, tr) })], ...exchange.ms === undefined ? [] : [[tr('columnDuration'), duration(exchange.ms, tr)] as [string, string]],
  ]
  const curl = detail && curlOf(detail)
  return (
    <section className={css.detail} aria-label={tr('detailAria')}>
      <div className={css.bar}>
        <span className={css.grow} />
        {again && <Button size="sm" variant="outline" onClick={again}>{tr('sendAgain')}</Button>}
        {curl !== undefined && <Button size="sm" variant="outline" onClick={() => { void copyText(curl).then(setCopied) }}>{copied ? tr('copied') : tr('copyCurl')}</Button>}
        <Button size="sm" variant="outline" onClick={close}>{tr('close')}</Button>
      </div>
      <div role="status" style={{ display: 'contents' }}>{copied !== undefined && <p>{tr(copied ? 'copiedCurl' : 'copyCurlFailed')}</p>}</div>
      {form || <>
      <p className={css.url}><strong>{detail?.method ?? exchange.method}</strong> {detail?.url ?? `${exchange.protocol}://${targetOf(exchange)}${exchange.path ?? ''}`}</p>
      <SegmentedControl id={name} value={part} onChange={setPart} label={tr('detailAria')} options={[{ value: 'request', label: tr('partRequest') }, { value: 'answer', label: tr('partAnswer') }, { value: 'connection', label: tr('partConnection') }]} />
      <div id={`${name}-${part}-panel`} role="tabpanel" aria-labelledby={`${name}-${part}`} className={css.part}>
        {part === 'connection'
          ? <><Rows title={tr('partConnection')} rows={facts} />{agreed.length > 0 && <Rows title={tr('serverConn')} rows={agreed} />}</>
          : error !== undefined || !detail
            ? <p>{state === 'open' && !detail ? tr('loading') : error ?? tr('loading')}</p>
            : part === 'request'
              ? <><Rows title={tr('headersTitle')} rows={detail.requestHeaders} />{detail.sent && <Content body={detail.sent} tr={tr} />}</>
              : detail.responseHeaders
                ? <><Rows title={tr('headersTitle')} rows={detail.responseHeaders} />{exchange.answer === 'paused' && state === 'open' ? <p>{tr('waitsHint')}</p> : detail.received && <Content body={detail.received} tr={tr} />}</>
                : <p>{tr('noAnswer')}</p>}
      </div>
      </>}
    </section>
  )
}

interface RowProps { exchange: Exchange; chosen: boolean; bypass: ((host: string) => void) | undefined; choose: (id: number) => void; showPaused: (id: number) => void; tr: Translate }

/** Only rows that changed are drawn again. The engine sends the others as the same objects. */
const Row = memo(function Row({ exchange, chosen, bypass, choose, showPaused, tr }: RowProps) {
  const { id, method, path = '', intercept, answer, received } = exchange
  const { tone } = outcomeOf(exchange)
  const target = targetOf(exchange)
  const waits = exchange.state === 'open' && (intercept === 'paused' || answer === 'paused')
  return (
    <>
      <tr data-chosen={chosen || undefined} onClick={method === undefined ? undefined : () => { choose(id) }}>
        <td className={css.figure}>{new Date(exchange.at).toLocaleTimeString()}</td>
        <td>{method ?? exchange.protocol.toUpperCase()}</td>
        <td className={css.host} title={target}>{target}</td>
        <td className={css.path} title={path || undefined}>
          {/* A click on it is also one on the row. */}
          {method !== undefined && <button type="button" data-row={id} aria-pressed={chosen} aria-label={`${path} ${method} ${target}`}>{path}</button>}
        </td>
        <td>
          <span className={css.outcome} data-tone={tone}><span className={css.dot} data-tone={tone} aria-hidden="true" />{outcomeText(exchange, tr)}</span>
          {(intercept === 'changed' || intercept === 'forwarded') && <Tag tone="neutral">{tr(intercept === 'changed' ? 'tagChanged' : 'tagForwarded')}</Tag>}
          {answer === 'changed' && <Tag tone="neutral">{tr('tagAnswerChanged')}</Tag>}
          {exchange.repeated && <Tag tone="neutral">{tr('tagRepeated')}</Tag>}
        </td>
        <td className={css.type} title={exchange.type}>{exchange.type}</td>
        <td className={css.figure}>{received > 0 && size(received, tr)}</td>
        <td className={css.figure}>{exchange.ms !== undefined && duration(exchange.ms, tr)}</td>
      </tr>
      {(waits || exchange.rejected) && (
        <tr>
          <td colSpan={8}>
            <div className={css.hint}>
              <span>{tr(waits ? 'waitsHint' : 'bypassHint')}</span>
              {waits
                ? <Button size="sm" variant="outline" aria-label={`${tr('showPaused')}: ${target}`} onClick={() => { showPaused(id) }}>{tr('showPaused')}</Button>
                : bypass && <Button size="sm" variant="outline" aria-label={`${tr('bypass')}: ${target}`} onClick={() => { bypass(exchange.host) }}>{tr('bypass')}</Button>}
            </div>
          </td>
        </tr>
      )}
    </>
  )
})

/** The row that is open, and whether its form is. */
export interface Look { chosen?: number; editing: boolean }
export const NO_FILTERS: Filters = { text: '', method: '', outcome: 'all' }

interface HistoryProps extends Pick<Inspection, 'busy' | 'send' | 'error'>, ShellChoice {
  state: State
  filters: Filters
  setFilters: (next: Filters) => void
  look: Look
  setLook: (next: Look) => void
  drafts: Drafts
  showPaused: (id: number) => void
  tr: Translate
}

export function HistoryView({ state, busy, send, error, shell, setShell, filters, setFilters, look, setLook, drafts, showPaused, tr }: HistoryProps) {
  const { chosen, editing } = look
  const [limit, setLimit] = useState(ROWS)
  const table = useRef<HTMLDivElement>(null)
  const { exchanges, passthrough } = state
  const methods = useMemo(() => [...new Set(exchanges.flatMap(({ method }) => method ?? []))].sort(), [exchanges])
  const rows = useMemo(() => exchanges.filter(exchange => matchesFilter(exchange, filters)), [exchanges, filters])
  const change = (next: Partial<Filters>): void => {
    setLimit(ROWS)
    setFilters({ ...filters, ...next })
  }
  // The same function each time, or every row would be drawn again.
  const now = useRef({ send, passthrough, showPaused, chosen, setLook })
  now.current = { send, passthrough, showPaused, chosen, setLook }
  const [actions] = useState(() => ({
    bypass: (host: string): void => { void now.current.send(SETTINGS_ROUTE, { passthrough: [...now.current.passthrough, host] }) },
    choose: (id: number): void => { now.current.setLook({ ...now.current.chosen !== id && { chosen: id }, editing: false }) },
    showPaused: (id: number): void => { now.current.showPaused(id) },
  }))
  const open = exchanges.find(({ id }) => id === chosen)
  const close = (): void => {
    table.current?.querySelector<HTMLElement>(`[data-row="${chosen}"]`)?.focus()
    setLook({ editing: false })
  }
  const repeat = async ({ id, at }: Exchange, edit: Edit): Promise<void> => {
    const next = await send(SEND_ROUTE, { id, at, edit })
    if (!next) return
    drafts.delete(`again-${at}-${id}`)
    setLook({ ...next.opened !== undefined && { chosen: next.opened }, editing: false })
  }
  const move = (event: KeyboardEvent): void => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    const buttons = [...table.current!.querySelectorAll<HTMLElement>('[data-row]')]
    const next = buttons[buttons.indexOf(event.target as HTMLElement) + step]
    if (step === 0 || !next || !(event.target as HTMLElement).dataset.row) return
    event.preventDefault()
    next.focus()
    // Whoever looks inside goes on to look inside.
    if (open) setLook({ chosen: Number(next.dataset.row), editing: false })
  }
  if (exchanges.length === 0) return <StartView state={state} busy={busy} send={send} shell={shell} setShell={setShell} tr={tr} />
  return (
    <>
      <div className={css.bar}>
        <Input className={css.grow!} value={filters.text} onChange={(event) => { change({ text: event.target.value }) }} placeholder={tr('filterPlaceholder')} aria-label={tr('filterLabel')} />
        <select className={css.select} aria-label={tr('methodAria')} value={filters.method} onChange={(event) => { change({ method: event.target.value }) }}>
          <option value="">{tr('methodAll')}</option>
          {[...new Set([...methods, filters.method].filter(Boolean))].map(method => <option key={method} value={method}>{method}</option>)}
        </select>
        <select className={css.select} aria-label={tr('columnStatus')} value={filters.outcome} onChange={(event) => { change({ outcome: event.target.value as Outcome }) }}>
          {OUTCOMES.map(outcome => <option key={outcome} value={outcome}>{tr(OUTCOME_KEYS[outcome])}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(CLEAR_ROUTE, {}) }}>{tr('clear')}</Button>
        <span className={css.count}>{tr('countShown', { shown: rows.length.toLocaleString(), all: exchanges.length.toLocaleString() })}</span>
      </div>
      {rows.length === 0
        ? <p className={css.empty}>{tr('emptyFilter')}</p>
        : (
            <div className={css.split} data-open={open !== undefined || undefined}>
              <div ref={table} className={css.scroll} onKeyDown={move}>
                <table className={css.table}>
                  <thead><tr>{(['columnTime', 'methodAria', 'columnHost', 'pathAria', 'columnStatus', 'columnType', 'columnSize', 'columnDuration'] as const).map(key => <th key={key} scope="col">{tr(key)}</th>)}</tr></thead>
                  <tbody>{rows.slice(0, limit).map(exchange => <Row key={exchange.id} exchange={exchange} chosen={exchange.id === chosen} bypass={matchesHost(exchange.host, passthrough) ? undefined : actions.bypass} choose={actions.choose} showPaused={actions.showPaused} tr={tr} />)}</tbody>
                </table>
                {rows.length > limit && <div className={css.more}><Button size="sm" variant="outline" onClick={() => { setLimit(limit + ROWS) }}>{tr('showMore')}</Button></div>}
              </div>
              {open && (
                <Inside
                  key={open.id} exchange={open} close={close} tr={tr}
                  again={state.running && open.method !== undefined && !editing ? () => { setLook({ ...look, editing: true }) } : undefined}
                  form={editing && (
                    <Editor
                      name={`again-${open.at}-${open.id}`} url={`${REPEAT_ROUTE}?id=${open.id}&at=${open.at}`} drafts={drafts} error={error} tr={tr}
                      buttons={edit => (
                        <>
                          <Button size="sm" variant="primary" disabled={busy} onClick={() => { void repeat(open, edit()) }}>{tr('sendNow')}</Button>
                          <Button size="sm" variant="outline" onClick={() => { setLook({ ...look, editing: false }) }}>{tr('cancel')}</Button>
                        </>
                      )}
                    />
                  )}
                />
              )}
            </div>
          )}
    </>
  )
}
