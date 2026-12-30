/**
 * The session's network: its figures, the calls and requests of one run on one time axis, and what each host sent. A
 * chosen bar points out what belongs to it, and leads to the same call in the trace.
 */
import { useMemo, useState, type ReactNode } from 'react'
import type { Child, Entry, Inside, Network, Run } from '../shared.ts'
import { traceOf } from '../trace.ts'
import { endOf, hostOf, isFailed, lanesOf, marksOf, outcomeOf, placeAll, subagentOf, type CallSpan, type Placed } from '../network.ts'
import { bytes, clock, count, duration, moment } from '../format.ts'
import { Block, Figures, Fold, Mono, Pairs, Raw } from './parts.tsx'
import { nameOf, titleOf, useNow } from './TraceSection.tsx'
import css from './SessionInfo.module.css'

/** Lanes that one row of the timeline grows to, and hosts with a row of their own. */
const MAX_LANES = 6
const MAX_HOSTS = 8
/** Links to the requests of one call, and rows of the table. */
const MAX_LINKS = 8
const MAX_ROWS = 200

/** Where a link leads: a call in the trace, or a request here. */
export type Target = { section: 'trace'; span: string } | { section: 'network'; request?: string }

const sizeOf = (size: number | null | undefined): string => size === null || size === undefined ? '—' : bytes(size)

export function networkFigures(network: Network): (readonly [string, ReactNode])[] {
  return [
    ['Requests', count(network.requests)],
    ['Hosts', count(network.hosts.length)],
    ['Sent', bytes(network.sent)],
    ['Received', bytes(network.received)],
    ['Failed', <span className={network.failed > 0 ? css.error : undefined} key="failed">{count(network.failed)}</span>],
    ['New hosts', count(network.hosts.filter((host) => host.first).length)],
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
}

export function NetworkSection({ network, entries, more, busy, live, session, subagents, request, earlier, go, look }: Props) {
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
      <Figures figures={networkFigures(network)} />
      {network.requests === 0 ? <p className={css.note}>No requests of this session are known. They are kept until bundsh restarts, and longer only with the log on, under Network &gt; Audit.</p> : null}
      {run === undefined ? null : (
        <Block
          end={
            <span className={css.steps}>
              <button aria-label="Earlier run" className={css.step} disabled={index === 0} onClick={() => { setChosen(runs[index - 1]!.entry) }} type="button">‹</button>
              <span className={css.faded}>Run {index + 1} of {runs.length}</span>
              <button aria-label="Later run" className={css.step} disabled={index === runs.length - 1} onClick={() => { setChosen(runs[index + 1]!.entry) }} type="button">›</button>
            </span>
          }
          note={titleOf(run)}
          title="Timeline"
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
          />
        </Block>
      )}
      {older > 0 ? <p className={css.note}>{count(older)} {older === 1 ? 'request is' : 'requests are'} from before the loaded entries.</p> : null}
      {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? 'Loading…' : 'Load earlier entries'}</button> : null}
      {network.hosts.length === 0 ? null : <Hosts network={network} />}
      <Fold title="What this cannot see">
        <p className={css.note}>Only bundsh itself is watched. Shell commands, MCP servers on this computer and the agent's browser make connections of their own, which are not shown.</p>
        <p className={css.note}>Which call made a request is not recorded. They are matched by time, so with tools that ran at once several are named.</p>
        <p className={css.note}>Sizes are of the content, as it was on the network. A dash means that Bun did not report one. Network in the sidebar on the left shows all sessions, and what belongs to none.</p>
      </Fold>
    </>
  )
}

/** One bar with what it stands for. */
type Item = { key: string; start: number; end: number; kind: string; failed: boolean; label: string } & ({ span: CallSpan } | { placed: Placed })

function Timeline({ run, placed, live, session, names, chosen, go, look }: {
  run: Run
  placed: readonly Placed[]
  live: boolean
  session: string
  names: ReadonlyMap<string, string>
  chosen: string | undefined
  go: Props['go']
  look: Props['look']
}) {
  const [selected, setSelected] = useState(chosen !== undefined && placed.some(({ key }) => key === chosen) ? chosen : undefined)
  const now = useNow(live)
  const end = endOf(run, placed, live ? now : null)
  const width = end - run.start
  const spans = run.spans.filter((span): span is CallSpan => span.kind !== 'marker')
  const callItems = spans.map((span): Item => {
    const until = span.kind === 'waiting' && live ? end : span.end
    return {
      key: span.key, start: span.start, end: until, kind: span.kind, span, label: `${nameOf(span)}, ${duration(until - span.start)}`,
      failed: span.kind === 'model' ? span.data.error !== null : span.kind === 'waiting' ? false : span.data.isError,
    }
  })
  const requestItems = placed.map((each): Item => {
    const { event } = each
    const until = event.ms === undefined ? (event.state === 'open' ? end : event.at) : Math.min(end, event.at + event.ms)
    return { key: each.key, start: event.at, end: until, kind: 'request', placed: each, failed: isFailed(event), label: `${hostOf(event)}, ${outcomeOf(event)}, ${duration(event.ms ?? until - event.at)}` }
  })
  // The hosts keep their places while a run grows: in the order in which they were first asked.
  const byHost = Map.groupBy(requestItems, (item) => 'placed' in item ? hostOf(item.placed.event) : '')
  const hosts = [...byHost].slice(0, MAX_HOSTS)
  const others = [...byHost].slice(MAX_HOSTS)
  const rows: [name: string, items: readonly Item[]][] = [
    ['Model calls', callItems.filter(({ kind }) => kind === 'model')],
    ['Tool calls', callItems.filter(({ kind }) => kind !== 'model')],
    ...hosts,
    ...others.length === 0 ? [] : [[`${others.length} more hosts`, others.flatMap(([, items]) => items)] as [string, Item[]]],
  ]
  const item = [...callItems, ...requestItems].find(({ key }) => key === selected)
  const belongs = new Set<string>(item === undefined ? [] : [item.key, ...'placed' in item
    ? item.placed.calls.map(({ key }) => key)
    : placed.filter(({ calls }) => calls.some(({ key }) => key === item.key)).map(({ key }) => key)])
  const place = (at: number): string => `${((at - run.start) / width) * 100}%`
  return (
    <>
      <div className={css.legend}>
        <span><span className={css.dot} data-kind="model" /> Model call</span>
        <span><span className={css.dot} data-kind="tool" /> Tool call</span>
        <span><span className={css.dot} data-kind="request" /> Request</span>
        <span><span className={css.dot} data-error="" /> Failed</span>
      </div>
      <div className={css.lanes}>
        {rows.filter(([, items]) => items.length > 0).map(([name, items]) => (
          <div className={css.laneRow} key={name}>
            <span className={css.laneName} title={name}>{name}</span>
            <div className={css.laneTracks}>
              {lanesOf(items, MAX_LANES).map((lane, index) => (
                <div className={css.lane} key={index}>
                  {lane.map((bar) => (
                    <button
                      aria-label={bar.label}
                      aria-pressed={bar.key === selected}
                      className={css.laneBar}
                      data-dim={item !== undefined && !belongs.has(bar.key) ? '' : undefined}
                      data-error={bar.failed ? '' : undefined}
                      data-kind={bar.kind}
                      key={bar.key}
                      onClick={() => { setSelected(bar.key === selected ? undefined : bar.key) }}
                      style={{ insetInlineStart: `min(${place(bar.start)}, 100% - 6px)`, width: `${((bar.end - bar.start) / width) * 100}%` }}
                      title={bar.label}
                      type="button"
                    />
                  ))}
                </div>
              ))}
            </div>
            <span className={css.laneCount}>{count(items.length)}</span>
          </div>
        ))}
        <div aria-hidden="true" className={css.laneRow}>
          <span />
          <div className={css.axis}>{marksOf(width).map((mark) => <span key={mark} style={{ insetInlineStart: `${(mark / width) * 100}%` }}>{mark === 0 ? '0' : duration(mark)}</span>)}</div>
          <span />
        </div>
      </div>
      {item === undefined
        ? <p className={css.note}>{placed.length === 0 ? 'bundsh made no request in this run that is known.' : 'Choose a bar to see what belongs to it.'}</p>
        : 'placed' in item
          ? <RequestDetail go={go} key={item.key} look={look} placed={item.placed} subagent={subagentOf(item.placed.event, session, names)} />
          : <CallDetail go={go} item={item} requests={placed.filter(({ key }) => key !== item.key && belongs.has(key))} select={setSelected} />}
      {placed.length === 0 ? null : (
        <Fold end={<span className={css.faded}>{count(placed.length)}</span>} title="Requests of this run">
          <table className={css.table}>
            <thead><tr><th>Time</th><th>Host</th><th>Outcome</th><th>During</th><th className={css.number}>Took</th><th className={css.number}>Received</th></tr></thead>
            <tbody>
              {placed.slice(-MAX_ROWS).reverse().map(({ event, key, calls }) => (
                <tr key={key}>
                  <td>{clock(event.at)}</td>
                  <td><button className={css.link} onClick={() => { setSelected(key) }} type="button">{hostOf(event)}</button></td>
                  <td className={isFailed(event) ? css.error : undefined}>{outcomeOf(event)}</td>
                  <td>{subagentOf(event, session, names) ?? (calls.length === 0 ? '—' : calls.map(shortName).join(' or '))}</td>
                  <td className={css.number}>{event.ms === undefined ? '—' : duration(event.ms)}</td>
                  <td className={css.number}>{sizeOf(event.received)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {placed.length > MAX_ROWS ? <p className={css.note}>The latest {MAX_ROWS} of {count(placed.length)}.</p> : null}
        </Fold>
      )}
    </>
  )
}

const shortName = (span: CallSpan): string => span.kind === 'model' ? 'model call' : nameOf(span)

/** A call, and links to the requests that may be its own. */
function CallDetail({ item, requests, go, select }: { item: Item & { span: CallSpan }; requests: readonly Placed[]; go: Props['go']; select: (key: string) => void }) {
  return (
    <div className={css.detail}>
      <p aria-live="polite"><strong>{nameOf(item.span)}</strong> · {duration(item.end - item.start)}</p>
      <p className={css.note}>
        {requests.length === 0
          ? 'bundsh made no request that is known while it ran. Programs that a tool starts are not seen.'
          : `${count(requests.length)} ${requests.length === 1 ? 'request' : 'requests'} while it ran:`}
      </p>
      <div className={css.actions}>
        {requests.slice(0, MAX_LINKS).map(({ event, key }) => <button className={css.copy} key={key} onClick={() => { select(key) }} type="button">{hostOf(event)} · {outcomeOf(event)}</button>)}
        {requests.length > MAX_LINKS ? <span className={css.faded}>and {count(requests.length - MAX_LINKS)} more</span> : null}
      </div>
      <button className={css.link} onClick={() => { go({ section: 'trace', span: item.key }) }} type="button">Open in Trace</button>
    </div>
  )
}

function RequestDetail({ placed: { event, calls }, subagent, go, look }: { placed: Placed; subagent: string | null; go: Props['go']; look: Props['look'] }) {
  const [inside, setInside] = useState<'closed' | 'loading' | Inside | { error: string }>('closed')
  const open = async (): Promise<void> => {
    if (inside !== 'closed') {
      setInside('closed')
      return
    }
    setInside('loading')
    try {
      setInside(await look(event.id, event.at))
    } catch (error) {
      setInside({ error: error instanceof Error ? error.message : String(error) })
    }
  }
  const during = calls.map(shortName)
  return (
    <div className={css.detail}>
      <p aria-live="polite"><strong>{hostOf(event)}</strong> · <span className={isFailed(event) ? css.error : undefined}>{outcomeOf(event)}</span></p>
      <Pairs pairs={[
        ['Made', subagent !== null ? `By ${subagent}` : during.length === 0 ? 'Outside the calls in the trace' : during.length === 1 ? `During ${during[0]}` : `During ${during.join(' and ')}: either may have made it`],
        ['Started', moment(event.at)],
        ['Took', event.ms === undefined ? null : duration(event.ms)],
        ['Sent', sizeOf(event.sent)],
        ['Received', sizeOf(event.received)],
        ['Protocol', `${event.protocol.toUpperCase()}${event.method === undefined ? '' : ` ${event.method}`}`],
        ['TLS', event.tls ? [event.tls.version, event.tls.cipher, event.tls.sni ? `SNI ${event.tls.sni}` : undefined].filter(Boolean).join(' · ') || null : null],
        ['Address', event.address === undefined ? null : <Mono key="address">{event.address}{event.port === undefined ? '' : ` port ${event.port}`}</Mono>],
        ['New host', event.first === true ? 'Yes, the first contact with it' : null],
      ]} />
      <div className={css.actions}>
        {calls.map((span) => <button className={css.copy} key={span.key} onClick={() => { go({ section: 'trace', span: span.key }) }} type="button">Open {shortName(span)} in Trace</button>)}
        {event.method === undefined ? null : <button className={css.copy} onClick={() => { void open() }} type="button">{inside === 'closed' ? 'Look inside' : 'Hide what is inside'}</button>}
      </div>
      {inside === 'closed' ? null : inside === 'loading' ? <p className={css.note}>Loading…</p> : 'error' in inside ? <p className={css.error}>{inside.error}</p> : <InsideView inside={inside} />}
    </div>
  )
}

/** Pretty-prints complete JSON bodies while leaving streaming/truncated or non-JSON content as-is. */
function readableBody({ text = '', cut }: NonNullable<Inside['sent']>): string {
  if (cut || !/^\s*[[{]/u.test(text)) return text
  try { return JSON.stringify(JSON.parse(text), undefined, 2) } catch { return text }
}

/** What was sent and what came back. Keys and tokens were masked before it left the network plugin. */
function InsideView({ inside }: { inside: Inside }) {
  const content = (title: string, body: Inside['sent']): ReactNode => body === undefined ? null : (
    <Block title={title}>
      {body.bytes === 0 ? <p className={css.note}>Nothing</p> : body.text === undefined ? <p className={css.note}>{bytes(body.bytes)} that are not text</p> : <Raw text={readableBody(body)} />}
      {body.cut ? <p className={css.note}>Only the start. All of it was {bytes(body.bytes)}.</p> : null}
    </Block>
  )
  const headers = (title: string, rows: Inside['responseHeaders']): ReactNode => rows === undefined ? null : (
    <Fold end={<span className={css.faded}>{count(rows.length)}</span>} title={title}><Raw text={rows.map(([name, value]) => `${name}: ${value}`).join('\n')} /></Fold>
  )
  return (
    <>
      <p className={css.mono}>{inside.method} {inside.url}</p>
      {inside.sent === undefined ? <p className={css.note}>Bun does not report the content of this kind of request.</p> : null}
      {content('Sent', inside.sent)}
      {content('Received', inside.received)}
      {headers('Sent headers', inside.requestHeaders)}
      {headers('Received headers', inside.responseHeaders)}
    </>
  )
}

/** Every host of the session with what it sent, as bars in a table. */
function Hosts({ network }: { network: Network }) {
  const most = Math.max(1, ...network.hosts.map(({ received }) => received ?? 0))
  return (
    <Block note="Over the whole session, with its subagents." title="By host">
      <table className={css.table}>
        <thead><tr><th>Host</th><th className={css.number}>Requests</th><th className={css.number}>Failed</th><th className={css.number}>Sent</th><th className={css.number}>Received</th><th aria-hidden="true" className={css.hostBars} /></tr></thead>
        <tbody>
          {network.hosts.slice(0, MAX_ROWS).map(({ host, requests, failed, sent, received, first }) => (
            <tr key={host}>
              <td className={css.mono}>{host}{first ? <span className={css.faded}> new</span> : null}</td>
              <td className={css.number}>{count(requests)}</td>
              <td className={`${css.number} ${failed > 0 ? css.error : ''}`}>{count(failed)}</td>
              <td className={css.number}>{sizeOf(sent)}</td>
              <td className={css.number}>{sizeOf(received)}</td>
              <td aria-hidden="true">{received ? <div className={css.hostBar} style={{ width: `${(received / most) * 100}%` }} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Block>
  )
}
