/**
 * The session's network: its figures, the calls and requests of one run on one time axis, and what each host sent. A
 * chosen bar points out what belongs to it, and leads to the same call in the trace.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { Child, Entry, Inside, Network, Run } from '../shared.ts'
import { traceOf } from '../trace.ts'
import { endOf, hostOf, isFailed, lanesOf, marksOf, outcomeOf, placeAll, subagentOf, type CallSpan, type Placed } from '../network.ts'
import { bytes, clock, count, duration, indented, moment } from '../format.ts'
import { engineAnswered, useTranslate, type Translate } from './locales.ts'
import { Block, Figures, Fold, Mono, Pairs, Raw } from './parts.tsx'
import { nameOf, titleOf, useNow } from './TraceSection.tsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './SessionInfo.module.css'

/** Lanes that one row of the timeline grows to, and hosts with a row of their own. */
const MAX_LANES = 6
const MAX_HOSTS = 8
/** Links to the requests of one call, and rows of the table. */
const MAX_LINKS = 8
const MAX_ROWS = 200

/** Where a link leads: a call in the trace, or a request here. */
export type Target = { section: 'trace'; span: string } | { section: 'network'; request?: string }

const sizeOf = (tr: Translate, size: number | null | undefined): string => size === null || size === undefined ? '—' : bytes(size, tr)

export function networkFigures(tr: Translate, network: Network): (readonly [string, ReactNode])[] {
  return [
    [tr('requests'), count(network.requests)],
    [tr('hosts'), count(network.hosts.length)],
    [tr('sent'), bytes(network.sent, tr)],
    [tr('received'), bytes(network.received, tr)],
    [tr('failed'), <span className={network.failed > 0 ? css.error : undefined} key="failed">{count(network.failed)}</span>],
    [tr('newHosts'), count(network.hosts.filter((host) => host.first).length)],
  ]
}

interface Props {
  network: Network
  entries: readonly Entry[]
  more: boolean
  busy: boolean
  live: boolean
  session: string
  subagents: readonly Child[]
  /** The request that a link led to. */
  request: string | undefined
  earlier: () => void
  go: (target: Target) => void
  look: (id: number, at: number) => Promise<Inside>
  t: Translate | undefined
}

export function NetworkSection({ network, entries, more, busy, live, session, subagents, request, earlier, go, look, t }: Props) {
  const tr = useTranslate(t)
  const { runs } = useMemo(() => traceOf(entries), [entries])
  const placed = useMemo(() => placeAll(network.events, runs, session), [network.events, runs, session])
  const names = useMemo(() => new Map(subagents.map(({ id, name }) => [id, name])), [subagents])
  // By the entry that started it: earlier pages move the numbers of the runs.
  const [chosen, setChosen] = useState<number | null | undefined>(() => runs[placed.find(({ key }) => key === request)?.run ?? -1]?.entry)
  const older = placed.filter(({ run }) => run === null).length
  const newest = placed.findLast(({ run }) => run !== null)?.run ?? runs.length - 1
  const found = chosen === undefined ? -1 : runs.findIndex(({ entry }) => entry === chosen)
  const index = found < 0 ? newest : found
  const run = runs[index]
  return (
    <>
      <Figures figures={networkFigures(tr, network)} />
      {network.requests === 0 ? <p className={css.note}>{tr('noRequestsKnown')}</p> : null}
      {run === undefined ? null : (
        <Block
          end={
            <span className={css.steps}>
              <button aria-label={tr('earlierRun')} className={css.step} disabled={index === 0} onClick={() => { setChosen(runs[index - 1]!.entry) }} type="button">‹</button>
              <span className={css.faded}>{tr('runNofM', { index: index + 1, total: runs.length })}</span>
              <button aria-label={tr('laterRun')} className={css.step} disabled={index === runs.length - 1} onClick={() => { setChosen(runs[index + 1]!.entry) }} type="button">›</button>
            </span>
          }
          note={titleOf(tr, run)}
          title={tr('timeline')}
        >
          <Timeline
            chosen={request}
            go={go}
            key={run.entry ?? 'earlier'}
            live={live && index === runs.length - 1}
            look={look}
            names={names}
            placed={placed.filter((each) => each.run === index)}
            run={run}
            session={session}
            t={t}
          />
        </Block>
      )}
      {older > 0 ? <p className={css.note}>{tr(older === 1 ? 'olderOne' : 'olderMany', { count: count(older) })}</p> : null}
      {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? tr('loading') : tr('loadEarlier')}</button> : null}
      {network.hosts.length === 0 ? null : <Hosts network={network} t={t} />}
      <Fold title={tr('cannotSee')}>
        <p className={css.note}>{tr('cannotSee1')}</p>
        <p className={css.note}>{tr('cannotSee2')}</p>
        <p className={css.note}>{tr('cannotSee3')}</p>
      </Fold>
    </>
  )
}

/** One bar with what it stands for. */
type Item = { key: string; start: number; end: number; kind: string; failed: boolean; label: string } & ({ span: CallSpan } | { placed: Placed })

function Timeline({ run, placed, live, session, names, chosen, go, look, t }: {
  run: Run
  placed: readonly Placed[]
  live: boolean
  session: string
  names: ReadonlyMap<string, string>
  chosen: string | undefined
  go: Props['go']
  look: Props['look']
  t: Translate | undefined
}) {
  const tr = useTranslate(t)
  const [selected, setSelected] = useState(chosen !== undefined && placed.some(({ key }) => key === chosen) ? chosen : undefined)
  const now = useNow(live)
  const end = endOf(run, placed, live ? now : null)
  const width = end - run.start
  const spans = run.spans.filter((span): span is CallSpan => span.kind !== 'marker')
  const callItems = spans.map((span): Item => {
    const until = span.kind === 'waiting' && live ? end : span.end
    return {
      key: span.key, start: span.start, end: until, kind: span.kind, span, label: tr('barCallLabel', { duration: duration(until - span.start, tr), name: nameOf(span) }),
      failed: span.kind === 'model' ? span.data.error !== null : span.kind === 'waiting' ? false : span.data.isError,
    }
  })
  const requestItems = placed.map((each): Item => {
    const { event } = each
    const until = event.ms === undefined ? (event.state === 'open' ? end : event.at) : Math.min(end, event.at + event.ms)
    return { key: each.key, start: event.at, end: until, kind: 'request', placed: each, failed: isFailed(event), label: tr('barRequestLabel', { duration: duration(event.ms ?? until - event.at, tr), host: hostOf(event, tr), outcome: outcomeOf(event, tr) }) }
  })
  // The hosts keep their places while a run grows: in the order in which they were first asked.
  const byHost = Map.groupBy(requestItems, (item) => 'placed' in item ? hostOf(item.placed.event, tr) : '')
  const hosts = [...byHost].slice(0, MAX_HOSTS)
  const others = [...byHost].slice(MAX_HOSTS)
  const rows: [name: string, items: readonly Item[]][] = [
    [tr('modelCalls'), callItems.filter(({ kind }) => kind === 'model')],
    [tr('toolCalls'), callItems.filter(({ kind }) => kind !== 'model')],
    ...hosts,
    ...others.length === 0 ? [] : [[tr('moreHosts', { count: others.length }), others.flatMap(([, items]) => items)] as [string, Item[]]],
  ]
  const item = [...callItems, ...requestItems].find(({ key }) => key === selected)
  const belongs = new Set<string>(item === undefined ? [] : [item.key, ...'placed' in item
    ? item.placed.calls.map(({ key }) => key)
    : placed.filter(({ calls }) => calls.some(({ key }) => key === item.key)).map(({ key }) => key)])
  const place = (at: number): string => `${((at - run.start) / width) * 100}%`
  return (
    <>
      <div className={css.legend}>
        <span><span className={css.dot} data-kind="model" /> {tr('legendModelCall')}</span>
        <span><span className={css.dot} data-kind="tool" /> {tr('legendToolCall')}</span>
        <span><span className={css.dot} data-kind="request" /> {tr('legendRequest')}</span>
        <span><span className={css.dot} data-error="" /> {tr('failed')}</span>
      </div>
      <div className={css.lanes}>
        {rows.filter(([, items]) => items.length > 0).map(([name, items]) => (
          <div className={css.laneRow} key={name}>
            <span className={css.laneName} title={name}>{name}</span>
            <div className={css.laneTracks}>
              {lanesOf(items, MAX_LANES).map((lane, index) => (
                <div className={css.lane} key={index}>
                  {lane.map((bar) => (
                    <Tooltip delayMs={500} key={bar.key} label={bar.label} portal side="top">
                    <button
                      aria-label={bar.label}
                      aria-pressed={bar.key === selected}
                      className={css.laneBar}
                      data-dim={item !== undefined && !belongs.has(bar.key) ? '' : undefined}
                      data-error={bar.failed ? '' : undefined}
                      data-kind={bar.kind}
                      onClick={() => { setSelected(bar.key === selected ? undefined : bar.key) }}
                      style={{ insetInlineStart: `min(${place(bar.start)}, 100% - 6px)`, width: `${((bar.end - bar.start) / width) * 100}%` }}
                      type="button"
                    />
                    </Tooltip>
                  ))}
                </div>
              ))}
            </div>
            <span className={css.laneCount}>{count(items.length)}</span>
          </div>
        ))}
        <div aria-hidden="true" className={css.laneRow}>
          <span />
          <div className={css.axis}>{marksOf(width).map((mark) => <span key={mark} style={{ insetInlineStart: `${(mark / width) * 100}%` }}>{mark === 0 ? '0' : duration(mark, tr)}</span>)}</div>
          <span />
        </div>
      </div>
      {item === undefined
        ? <p className={css.note}>{placed.length === 0 ? tr('noRequestsRun') : tr('chooseBar')}</p>
        : 'placed' in item
          ? <RequestDetail go={go} key={item.key} look={look} placed={item.placed} subagent={subagentOf(item.placed.event, session, names, tr)} t={t} />
          : <CallDetail go={go} item={item} requests={placed.filter(({ key }) => key !== item.key && belongs.has(key))} select={setSelected} t={t} />}
      {placed.length === 0 ? null : (
        <Fold end={<span className={css.faded}>{count(placed.length)}</span>} title={tr('requestsOfRun')}>
          <table className={css.table}>
            <thead><tr><th>{tr('time')}</th><th>{tr('host')}</th><th>{tr('outcome')}</th><th>{tr('during')}</th><th className={css.number}>{tr('took')}</th><th className={css.number}>{tr('received')}</th></tr></thead>
            <tbody>
              {placed.slice(-MAX_ROWS).reverse().map(({ event, key, calls }) => (
                <tr key={key}>
                  <td>{clock(event.at)}</td>
                  <td><button className={css.link} onClick={() => { setSelected(key) }} type="button">{hostOf(event, tr)}</button></td>
                  <td className={isFailed(event) ? css.error : undefined}>{outcomeOf(event, tr)}</td>
                  <td>{subagentOf(event, session, names, tr) ?? (calls.length === 0 ? '—' : calls.map((span) => shortName(tr, span)).join(tr('andJoin')))}</td>
                  <td className={css.number}>{event.ms === undefined ? '—' : duration(event.ms, tr)}</td>
                  <td className={css.number}>{sizeOf(tr, event.received)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {placed.length > MAX_ROWS ? <p className={css.note}>{tr('latestRows', { count: count(placed.length), max: MAX_ROWS })}</p> : null}
        </Fold>
      )}
    </>
  )
}

const shortName = (tr: Translate, span: CallSpan): string => span.kind === 'model' ? tr('shortModelCall') : nameOf(span)

/** A call, and links to the requests that may be its own. */
function CallDetail({ item, requests, go, select, t }: { item: Item & { span: CallSpan }; requests: readonly Placed[]; go: Props['go']; select: (key: string) => void; t: Translate | undefined }) {
  const tr = useTranslate(t)
  return (
    <div className={css.detail}>
      <p aria-live="polite"><strong>{nameOf(item.span)}</strong> · {duration(item.end - item.start, tr)}</p>
      <p className={css.note}>
        {requests.length === 0
          ? tr('noRequestSeen')
          : tr(requests.length === 1 ? 'duringCountOne' : 'duringCountMany', { count: count(requests.length) })}
      </p>
      <div className={css.actions}>
        {requests.slice(0, MAX_LINKS).map(({ event, key }) => <button className={css.copy} key={key} onClick={() => { select(key) }} type="button">{hostOf(event, tr)} · {outcomeOf(event, tr)}</button>)}
        {requests.length > MAX_LINKS ? <span className={css.faded}>{tr('andMore', { count: count(requests.length - MAX_LINKS) })}</span> : null}
      </div>
      <button className={css.link} onClick={() => { go({ section: 'trace', span: item.key }) }} type="button">{tr('openInTrace')}</button>
    </div>
  )
}

function RequestDetail({ placed: { event, calls }, subagent, go, look, t }: { placed: Placed; subagent: string | null; go: Props['go']; look: Props['look']; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const [inside, setInside] = useState<'closed' | 'loading' | Inside | { error: string }>('closed')
  const seqRef = useRef(0)
  const open = async (): Promise<void> => {
    const seq = ++seqRef.current
    if (inside !== 'closed') {
      setInside('closed')
      return
    }
    setInside('loading')
    try {
      const result = await look(event.id, event.at)
      if (seqRef.current === seq) setInside(result)
    } catch (error) {
      if (seqRef.current === seq) setInside({ error: error instanceof Error ? error.message : String(error) })
    }
  }
  const during = calls.map((span) => shortName(tr, span))
  return (
    <div className={css.detail}>
      <p aria-live="polite"><strong>{hostOf(event, tr)}</strong> · <span className={isFailed(event) ? css.error : undefined}>{outcomeOf(event, tr)}</span></p>
      <Pairs pairs={[
        [tr('made'), subagent !== null ? tr('madeBy', { name: subagent }) : during.length === 0 ? tr('outsideCalls') : during.length === 1 ? tr('duringOne', { name: during[0]! }) : tr('duringMany', { names: during.join(tr('andJoin')) })],
        [tr('started'), moment(event.at)],
        [tr('took'), event.ms === undefined ? null : duration(event.ms, tr)],
        [tr('sent'), sizeOf(tr, event.sent)],
        [tr('received'), sizeOf(tr, event.received)],
        [tr('protocol'), `${event.protocol.toUpperCase()}${event.method === undefined ? '' : ` ${event.method}`}`],
        ['TLS', event.tls ? [event.tls.version, event.tls.cipher, event.tls.sni ? `SNI ${event.tls.sni}` : undefined].filter(Boolean).join(' · ') || null : null],
        [tr('address'), event.address === undefined ? null : <Mono key="address">{event.address}{event.port === undefined ? '' : tr('portSuffix', { port: event.port })}</Mono>],
        [tr('newHost'), event.first === true ? tr('firstContact') : null],
      ]} />
      <div className={css.actions}>
        {calls.map((span) => <button className={css.copy} key={span.key} onClick={() => { go({ section: 'trace', span: span.key }) }} type="button">{tr('openShortInTrace', { name: shortName(tr, span) })}</button>)}
        {event.method === undefined ? null : <button className={css.copy} onClick={() => { void open() }} type="button">{inside === 'closed' ? tr('lookInside') : tr('hideInside')}</button>}
      </div>
      {inside === 'closed' ? null : inside === 'loading' ? <p className={css.note}>{tr('loading')}</p> : 'error' in inside ? <p className={css.error}>{engineAnswered(tr, inside.error)}</p> : <InsideView inside={inside} t={t} />}
    </div>
  )
}

/** What was sent and what came back. Keys and tokens were masked before it left the network plugin. */
function InsideView({ inside, t }: { inside: Inside; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const content = (title: string, body: Inside['sent']): ReactNode => body === undefined ? null : (
    <Block title={title}>
      {body.bytes === 0 ? <p className={css.note}>{tr('nothing')}</p> : body.text === undefined ? <p className={css.note}>{tr('notText', { bytes: bytes(body.bytes, tr) })}</p> : <Raw text={body.cut ? body.text : indented(body.text)} t={t} />}
      {body.cut ? <p className={css.note}>{tr('onlyStart', { bytes: bytes(body.bytes, tr) })}</p> : null}
    </Block>
  )
  const headers = (title: string, rows: Inside['responseHeaders']): ReactNode => rows === undefined ? null : (
    <Fold end={<span className={css.faded}>{count(rows.length)}</span>} title={title}><Raw text={rows.map(([name, value]) => `${name}: ${value}`).join('\n')} t={t} /></Fold>
  )
  return (
    <>
      <p className={css.mono}>{inside.method} {inside.url}</p>
      {inside.sent === undefined ? <p className={css.note}>{tr('bunNoContent')}</p> : null}
      {content(tr('sent'), inside.sent)}
      {content(tr('received'), inside.received)}
      {headers(tr('sentHeaders'), inside.requestHeaders)}
      {headers(tr('receivedHeaders'), inside.responseHeaders)}
    </>
  )
}

/** Every host of the session with what it sent, as bars in a table. */
function Hosts({ network, t }: { network: Network; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const most = Math.max(1, ...network.hosts.map(({ received }) => received ?? 0))
  return (
    <Block note={tr('byHostNote')} title={tr('byHost')}>
      <table className={css.table}>
        <thead><tr><th>{tr('host')}</th><th className={css.number}>{tr('requests')}</th><th className={css.number}>{tr('failed')}</th><th className={css.number}>{tr('sent')}</th><th className={css.number}>{tr('received')}</th><th aria-hidden="true" className={css.hostBars} /></tr></thead>
        <tbody>
          {network.hosts.slice(0, MAX_ROWS).map(({ host, requests, failed, sent, received, first }) => (
            <tr key={host}>
              <td className={css.mono}>{host}{first ? <span className={css.faded}>{tr('newHostSuffix')}</span> : null}</td>
              <td className={css.number}>{count(requests)}</td>
              <td className={`${css.number} ${failed > 0 ? css.error : ''}`}>{count(failed)}</td>
              <td className={css.number}>{sizeOf(tr, sent)}</td>
              <td className={css.number}>{sizeOf(tr, received)}</td>
              <td aria-hidden="true">{received ? <div className={css.hostBar} style={{ width: `${(received / most) * 100}%` }} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Block>
  )
}
