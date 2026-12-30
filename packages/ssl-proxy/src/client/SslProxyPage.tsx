/** What went through the proxy, what waits for the user, and how to set it up. */
import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Modal, SegmentedControl, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  CERT_ROUTE, CHANGE_ROUTE, DECIDE_ROUTE, DETAIL_ROUTE, HELD_ROUTE, STREAM_ROUTE,
  type Body, type Change, type Detail, type HeldRequest, type ProxyEvent, type State, type StreamMessage, type TlsInfo,
} from '../shared.ts'
import { chromiumFlags, curlOf, duration, envFor, outcomeOf, receive, size, splitHosts, targetOf, testCommand, trustCommands, untrustCommands, type Shell } from '../view.ts'
import css from './SslProxyPage.module.css'

type View = 'requests' | 'intercept' | 'setup'

/** More rows than anyone reads, and few enough to draw again with each change. */
const MAX_ROWS = 300
const RETRY_MS = 5_000

const textOf = (reason: unknown): string => reason instanceof Error ? reason.message : String(reason)

async function ask<T>(route: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(route, { credentials: 'same-origin', ...init })
  const body = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? `The engine answered ${response.status}.`)
  return body
}
const send = (route: string, body: object): Promise<unknown> =>
  ask(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

interface Live { events: ReadonlyMap<number, ProxyEvent>; state: State | undefined; connected: boolean }

function useLive(): Live {
  const [live, setLive] = useState<Live>({ events: new Map(), state: undefined, connected: false })
  useEffect(() => {
    let source: EventSource
    let timer: ReturnType<typeof setTimeout> | undefined
    const open = (): void => {
      source = new EventSource(STREAM_ROUTE)
      source.onmessage = ({ data }: MessageEvent<string>) => {
        const message = JSON.parse(data) as StreamMessage
        setLive(({ events }) => ({ events: receive(events, message), state: message.state, connected: true }))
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
  }, [])
  return live
}

/** Runs what a click asks for, one at a time, and keeps what went wrong. */
function useAction(): { busy: boolean; error: string | undefined; run: (route: string, body: object, done?: () => void) => void } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const run = (route: string, body: object, done?: () => void): void => {
    setBusy(true)
    setError(undefined)
    send(route, body).then(() => { done?.() }, (reason: unknown) => { setError(textOf(reason)) }).finally(() => { setBusy(false) })
  }
  return { busy, error, run }
}

function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState<string | undefined>(undefined)
  return (
    <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setCopied(text) }, () => {}) }}>
      {copied === text ? 'Copied' : label}
    </Button>
  )
}

function Command({ title, text }: { title: string; text: string }) {
  return (
    <>
      <div className={css.bar}><h3 className={css.count}>{title}</h3><Copy text={text} /></div>
      <pre tabIndex={0}>{text}</pre>
    </>
  )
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

const tlsRows = ({ version, cipher, sni, alpn, issuer, validTo }: TlsInfo): [string, string][] =>
  [['Version', version], ['Cipher', cipher], ['Name', sni], ['Protocol', alpn], ['Issuer', issuer], ['Valid until', validTo]]
    .filter((row): row is [string, string] => row[1] !== undefined)

// -- Requests

function Inside({ event: { id, at, state, status, held, tls } }: { event: ProxyEvent }) {
  const [detail, setDetail] = useState<Detail | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  // Again when it goes on, and when the answer starts and ends, because there is more to see then.
  useEffect(() => {
    if (held === 'waiting') return
    const stop = new AbortController()
    ask<Detail>(`${DETAIL_ROUTE}?id=${id}&at=${at}`, { signal: stop.signal }).then((found) => {
      setDetail(found)
      setError(undefined)
    }, (reason: unknown) => { if (!stop.signal.aborted) setError(textOf(reason)) })
    return () => { stop.abort() }
  }, [id, at, state, status, held])
  if (held === 'waiting') return <p className={css.inside}>It waits for you under Intercept.</p>
  if (held === 'dropped') return <p className={css.inside}>It was not sent.</p>
  if (!detail) return <p className={css.inside}>{error ?? 'Loading'}</p>
  return (
    <div className={css.inside}>
      <div className={css.bar}>
        <p className={css.url}><strong>{detail.method}</strong> {detail.url}</p>
        <Copy text={curlOf(detail)} label="Copy as cURL" />
      </div>
      {tls && <Headers title="TLS to the server" rows={tlsRows(tls)} />}
      {detail.sent && <Content title="Sent" body={detail.sent} />}
      {detail.received && <Content title="Received" body={detail.received} />}
      <Headers title="Sent headers" rows={detail.requestHeaders} />
      {detail.responseHeaders && <Headers title="Received headers" rows={detail.responseHeaders} />}
    </div>
  )
}

const heldTag = { waiting: undefined, forwarded: 'forwarded', edited: 'edited', dropped: 'dropped' }

function Row({ event, change, busy }: { event: ProxyEvent; change: (wanted: Change) => void; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const { text, tone } = outcomeOf(event)
  const target = targetOf(event)
  const held = event.held && heldTag[event.held]
  return (
    <li className={css.row}>
      <span className={css.dot} data-tone={tone} aria-hidden="true" />
      {event.method === undefined ? <span className={css.name}>{target}</span> : <button type="button" className={css.name} aria-expanded={open} onClick={() => { setOpen(!open) }}>{target}</button>}
      <span className={css.outcome} data-tone={tone}>{text}</span>
      <span className={css.details}>
        <span>{new Date(event.at).toLocaleTimeString()}</span>
        <span>{event.protocol.toUpperCase()}{event.method && ` ${event.method}`}</span>
        {event.address !== undefined && event.address !== event.host && <span>{event.address}</span>}
        {event.ms !== undefined && <span>{duration(event.ms)}</span>}
        {(event.sent > 0 || event.received > 0) && <span>{size(event.sent)} sent, {size(event.received)} received</span>}
        {event.names !== undefined && <Tag tone="solid">names {event.names}</Tag>}
        {event.untouched && <Tag tone="neutral">not decrypted</Tag>}
        {held && <Tag tone="neutral">{held}</Tag>}
        {event.refused && <Tag tone="solid">certificate refused</Tag>}
        {event.refused && <Button size="sm" variant="outline" disabled={busy} onClick={() => { change({ addUntouched: [event.host] }) }}>Do not decrypt this host</Button>}
      </span>
      {open && <Inside event={event} />}
    </li>
  )
}

function RequestsView({ live, change, busy }: { live: Live; change: (wanted: Change) => void; busy: boolean }) {
  const [text, setText] = useState('')
  const [failedOnly, setFailedOnly] = useState(false)
  const [paused, setPaused] = useState<ReadonlyMap<number, ProxyEvent> | undefined>(undefined)
  const wanted = text.trim().toLowerCase()
  const events = [...(paused ?? live.events).values()].reverse()
    .filter(event => (!failedOnly || outcomeOf(event).tone === 'failed') && (!wanted || [event.host, event.names, event.address].some(value => value?.includes(wanted))))
  return (
    <>
      <div className={css.filter}>
        <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder="Filter by host or address" aria-label="Filter" />
        <Button size="sm" variant="outline" onClick={() => { setFailedOnly(!failedOnly) }}>{failedOnly ? 'All outcomes' : 'Only failed'}</Button>
        <Button size="sm" variant="outline" onClick={() => { setPaused(paused ? undefined : live.events) }}>{paused ? 'Resume' : 'Pause'}</Button>
      </div>
      {events.length === 0
        ? <p className={css.empty}>{wanted || failedOnly ? 'Nothing matches.' : live.state?.port === undefined ? 'The proxy is off. Turn it on under Setup.' : 'Nothing yet. Start a program with the environment from Setup.'}</p>
        : <ul className={css.rows}>{events.slice(0, MAX_ROWS).map(event => <Row key={`${event.id} ${event.at}`} event={event} change={change} busy={busy} />)}</ul>}
      {events.length > MAX_ROWS && <p className={css.note}>The latest {MAX_ROWS} of {events.length}. Use the filter to find others.</p>}
    </>
  )
}

// -- Intercept

/** Sends only what was changed, so that the rest goes on exactly as it came. */
function Editor({ request }: { request: HeldRequest }) {
  const { busy, error, run } = useAction()
  const [method, setMethod] = useState(request.method)
  const [path, setPath] = useState(request.path)
  const [headers, setHeaders] = useState<readonly [string, string][]>(request.headers)
  const [body, setBody] = useState(request.body)
  const set = (index: number, row: [string, string]): void => { setHeaders(headers.map((old, at) => at === index ? row : old)) }
  const forward = (): void => {
    run(DECIDE_ROUTE, {
      id: request.id, action: 'forward',
      ...method !== request.method && { method }, ...path !== request.path && { path }, ...body !== request.body && { body },
      ...headers !== request.headers && { headers: headers.map(([name, value]) => [name.trim(), value]).filter(([name]) => name) },
    })
  }
  return (
    <div className={css.card}>
      <div className={css.bar}>
        <h3 className={css.count}>{request.protocol.toUpperCase()} {targetOf(request)}</h3>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { run(DECIDE_ROUTE, { id: request.id, action: 'drop' }) }}>Drop</Button>
        <Button size="sm" variant="primary" disabled={busy} onClick={forward}>Forward</Button>
      </div>
      {error && <p className={css.error} role="alert">{error}</p>}
      <p className={css.note}>A mark such as [masked-1] stands for a key. It is put back when the request goes on. Secrets in the middle of a text are not recognized.</p>
      <Input value={method} onChange={(event) => { setMethod(event.target.value) }} aria-label="Method" />
      <Input value={path} onChange={(event) => { setPath(event.target.value) }} aria-label="Path" />
      <div className={css.bar}>
        <h3 className={css.count}>Headers</h3>
        <Button size="sm" variant="outline" onClick={() => { setHeaders([...headers, ['', '']]) }}>Add header</Button>
      </div>
      {headers.map(([name, value], index) => (
        <div key={index} className={css.edit}>
          <Input value={name} onChange={(event) => { set(index, [event.target.value, value]) }} aria-label="Header name" />
          <Input value={value} onChange={(event) => { set(index, [name, event.target.value]) }} aria-label={`Value of ${name || 'the new header'}`} />
          <Button size="sm" variant="outline" aria-label={`Remove ${name || 'the new header'}`} onClick={() => { setHeaders(headers.filter((_, at) => at !== index)) }}>Remove</Button>
        </div>
      ))}
      <h3>Content{request.bytes === undefined ? '' : ` (${size(request.bytes)})`}</h3>
      {body === undefined
        ? <p className={css.note}>{request.long ? 'It is longer than 2 MB, so it cannot be shown or changed here.' : 'It is not text, so it cannot be changed here.'}</p>
        : <textarea className={css.text} value={body} rows={8} spellCheck={false} aria-label="Content" onChange={(event) => { setBody(event.target.value) }} />}
    </div>
  )
}

function Chosen({ id }: { id: number }) {
  const [request, setRequest] = useState<HeldRequest | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  useEffect(() => {
    const stop = new AbortController()
    ask<HeldRequest>(`${HELD_ROUTE}?id=${id}`, { signal: stop.signal }).then(setRequest, (reason: unknown) => { if (!stop.signal.aborted) setError(textOf(reason)) })
    return () => { stop.abort() }
  }, [id])
  return request ? <Editor request={request} /> : <p className={css.empty}>{error ?? 'Loading'}</p>
}

function Hosts({ label, placeholder, hosts, busy, add, remove }: {
  label: string; placeholder: string; hosts: readonly string[]; busy: boolean; add: (hosts: string[], done: () => void) => void; remove: (host: string) => void
}) {
  const [text, setText] = useState('')
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    const added = splitHosts(text)
    if (added.length > 0) add(added, () => { setText('') })
  }
  return (
    <>
      <form className={css.filter} onSubmit={submit}>
        <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder={placeholder} aria-label={label} />
        <Button size="sm" variant="outline" type="submit" disabled={busy || !text.trim()}>Add</Button>
      </form>
      {hosts.length > 0 && (
        <ul className={css.rows}>
          {hosts.map(host => (
            <li key={host} className={css.host}>
              <span>{host}</span>
              <Button size="sm" variant="outline" disabled={busy} aria-label={`Remove ${host}`} onClick={() => { remove(host) }}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function InterceptView({ state, change, busy }: { state: State; change: (wanted: Change, done?: () => void) => void; busy: boolean }) {
  const all = useAction()
  const [chosen, setChosen] = useState<number | undefined>(undefined)
  const { held, intercept, interceptHosts, port } = state
  const current = held.some(({ id }) => id === chosen) ? chosen : held[0]?.id
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>Hold requests</strong>
          <p>Each request waits here until you forward or drop it. Turning this off, or Forward all, sends all that wait. It is off again after a restart.</p>
        </div>
        <Switch checked={intercept} disabled={busy} label="Hold requests" onChange={(on) => { change({ intercept: on }) }} />
      </div>
      {intercept && port === undefined && <p className={css.note} role="status">The proxy is off, so nothing can arrive. Turn it on under Setup.</p>}
      <div className={css.card}>
        <h3>Only these hosts</h3>
        <p className={css.note}>{interceptHosts.length === 0 ? 'Without one here, requests to every host wait.' : 'Requests to other hosts go through at once.'} Hosts that are not decrypted never wait.</p>
        <Hosts label="Hosts to hold" placeholder="api.example.com, *.example.org" hosts={interceptHosts} busy={busy} add={(hosts, done) => { change({ addInterceptHosts: hosts }, done) }} remove={(host) => { change({ removeInterceptHost: host }) }} />
      </div>
      <div className={css.bar}>
        <span className={css.count} aria-live="polite">{held.length} waiting. After 100, more are refused.</span>
        {held.length > 0 && <Button size="sm" variant="outline" disabled={all.busy} onClick={() => { all.run(DECIDE_ROUTE, { action: 'forward_all' }) }}>Forward all</Button>}
        {held.length > 0 && <Button size="sm" variant="outline" disabled={all.busy} onClick={() => { all.run(DECIDE_ROUTE, { action: 'drop_all' }) }}>Drop all</Button>}
      </div>
      {all.error && <p className={css.error} role="alert">{all.error}</p>}
      {held.length > 1 && (
        <ul className={css.rows}>
          {held.map(({ id, method, url }) => <li key={id}><button type="button" className={css.waiting} aria-current={id === current || undefined} onClick={() => { setChosen(id) }}><strong>{method}</strong> {url}</button></li>)}
        </ul>
      )}
      {current !== undefined && <Chosen key={current} id={current} />}
    </>
  )
}

// -- Setup

function Setting({ title, children, checked, disabled, onChange }: { title: string; children: ReactNode; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className={css.setting}>
      <div><strong>{title}</strong><p>{children}</p></div>
      <Switch checked={checked} disabled={disabled} label={title} onChange={onChange} />
    </div>
  )
}

function Port({ state: { wantedPort }, change, busy }: { state: State; change: (wanted: Change) => void; busy: boolean }) {
  const [text, setText] = useState(wantedPort === 0 ? '' : String(wantedPort))
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    change({ port: text.trim() === '' ? 0 : Number(text) })
  }
  return (
    <form className={css.filter} onSubmit={submit}>
      <Input value={text} onChange={(event) => { setText(event.target.value) }} placeholder="Any free port" aria-label="Port" inputMode="numeric" />
      <Button size="sm" variant="outline" type="submit" disabled={busy}>Save port</Button>
    </form>
  )
}

function SetupView({ state, change, busy }: { state: State; change: (wanted: Change, done?: () => void) => void; busy: boolean }) {
  const shellId = useId()
  const [shell, setShell] = useState<Shell>('posix')
  const [asking, setAsking] = useState<'save' | 'renew' | 'delete' | undefined>(undefined)
  const { ca, env, login, port, retired, saved, untouched } = state
  const flags = chromiumFlags(state)
  const trust = ca?.saved ? trustCommands(ca.certPath) : undefined
  const untrust = untrustCommands([...retired, ...ca?.saved ? [ca.name] : []])
  const questions = {
    save: {
      title: 'Save the key on this computer?', yes: 'Save',
      text: 'Any agent in bundsh can read this file, also a read-only one, and so can other programs of yours. If you make your system or browser trust the certificate, whoever has the key can pose as any website to you. Without this, the key is only in memory.',
      wanted: { saved: true },
    },
    renew: { title: 'Make a new certificate?', yes: 'Make a new one', text: 'Programs that use the old certificate or password stop working until you set them up again.', wanted: { authority: 'renew' } },
    delete: { title: 'Delete the certificate?', yes: 'Delete', text: 'This turns the proxy off and deletes the certificate and its key. If your system trusts it, remove it there too. The commands stay on this page.', wanted: { authority: 'delete' } },
  } satisfies Record<string, { title: string; yes: string; text: string; wanted: Change }>
  const question = asking && questions[asking]
  return (
    <>
      <Setting title="Proxy" checked={port !== undefined} disabled={busy} onChange={(on) => { change({ on }) }}>
        {port === undefined ? 'Off. Nothing listens.' : `On, at 127.0.0.1:${port}. Only programs that know the password can use it.`} Certificates of servers are always checked.
      </Setting>
      <Setting title="Start with bundsh" checked={state.autoStart} disabled={busy} onChange={(autoStart) => { change({ autoStart }) }}>Useful with a port of your choice and a saved key.</Setting>
      <Setting title="Keep the key after a restart" checked={saved} disabled={busy} onChange={(on) => { if (on) setAsking('save'); else change({ saved: false }) }}>
        {saved ? 'The key and the password are in files that agents in bundsh can read.' : 'Off: each start of bundsh makes a new key, only in memory, and a new password.'}
      </Setting>
      <div className={css.card}><h3>Port</h3><Port state={state} change={change} busy={busy} /></div>

      {env && (
        <div className={css.card}>
          <div className={css.bar}>
            <h3 className={css.count}>Use it in a shell</h3>
            <SegmentedControl id={shellId} value={shell} onChange={setShell} label="Shell" options={[{ value: 'posix', label: 'bash, zsh' }, { value: 'fish', label: 'fish' }, { value: 'powershell', label: 'PowerShell' }]} />
          </div>
          <p className={css.note}>Programs that you start in this shell afterwards go through the proxy. It holds the password, so do not share it.</p>
          <Command title="Environment" text={envFor(env, shell)} />
          <Command title="Try it" text={testCommand(env)} />
          {flags && login && (
            <>
              <Command title="Chrome and Chromium" text={flags} />
              <p className={css.note}>The browser asks for a name and a password: {login.user} and <code>{login.password}</code></p>
            </>
          )}
        </div>
      )}

      <div className={css.card}>
        <h3>Do not decrypt</h3>
        <p className={css.note}>Connections to these hosts pass through unread. Programs that trust only their own certificates, WebSockets and gRPC need this.</p>
        <Hosts label="Hosts to pass on" placeholder="api.example.com, *.example.org" hosts={untouched} busy={busy} add={(hosts, done) => { change({ addUntouched: hosts }, done) }} remove={(host) => { change({ removeUntouched: host }) }} />
      </div>

      <div className={css.card}>
        <h3>Certificate</h3>
        {ca ? (
          <>
            <dl className={css.headers}>
              <div><dt>Name</dt><dd>{ca.name}</dd></div>
              <div><dt>SHA-256</dt><dd>{ca.fingerprint256}</dd></div>
              <div><dt>Valid until</dt><dd>{new Date(ca.notAfter).toLocaleString()}</dd></div>
              <div><dt>File</dt><dd>{ca.certPath}</dd></div>
            </dl>
            <div className={css.bar}>
              <a className={css.link} href={CERT_ROUTE} download>Download</a>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsking('renew') }}>Make a new one</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsking('delete') }}>Delete</Button>
            </div>
          </>
        ) : (
          <div className={css.bar}>
            <p className={css.count}>There is none yet. Turning the proxy on makes one.</p>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { change({ authority: 'create' }) }}>Make it now</Button>
          </div>
        )}
      </div>

      {(trust || retired.length > 0) && (
        <details className={css.limits}>
          <summary>Make your system trust it, or stop that</summary>
          <div className={css.card}>
            <p className={css.note}>bundsh never does this itself. The environment above needs none of it.</p>
            {trust && <Command title="macOS: trust" text={trust.mac} />}
            {trust && <Command title="Debian and Ubuntu: trust" text={trust.linux} />}
            <Command title="macOS: remove" text={untrust.mac} />
            <Command title="Debian and Ubuntu: remove" text={untrust.linux} />
            {retired.length > 0 && (
              <div className={css.bar}>
                <p className={css.count}>These also remove {retired.length === 1 ? 'an old certificate' : `${retired.length} old certificates`}.</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => { change({ forgetRetired: true }) }}>Forget the old ones</Button>
              </div>
            )}
          </div>
        </details>
      )}

      <Modal
        open={question !== undefined} onClose={() => { setAsking(undefined) }} title={question?.title ?? ''} closeLabel="Close" tone="warning" {...question && { description: question.text }}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setAsking(undefined) }}>Cancel</Button>
            <Button variant="primary" onClick={() => {
              if (question) change(question.wanted)
              setAsking(undefined)
            }}>{question?.yes}</Button>
          </>
        )}
      />
    </>
  )
}

export function SslProxyPage() {
  const id = useId()
  const live = useLive()
  const { busy, error, run } = useAction()
  const [view, setView] = useState<View>('requests')
  const { state } = live
  const change = (wanted: Change, done?: () => void): void => { run(CHANGE_ROUTE, wanted, done) }
  const waiting = state?.held.length ?? 0
  const problem = error ?? state?.error
  return (
    <div className={css.main}>
      <div className={css.column}>
        <h1>SSL proxy</h1>
        <p className={css.intro}>See what other programs on this computer send over HTTPS. What bundsh itself sends is under Network.</p>
        <div className={css.page}>
          <SegmentedControl
            id={id} value={view} onChange={setView} label="SSL proxy"
            options={[{ value: 'requests', label: 'Requests' }, { value: 'intercept', label: waiting > 0 ? `Intercept (${waiting})` : 'Intercept' }, { value: 'setup', label: 'Setup' }]}
          />
          {state && !live.connected && <p className={css.error} role="status">Not connected to bundsh. Trying again.</p>}
          {problem && <p className={css.error} role="alert">{problem}</p>}
          <div id={`${id}-${view}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`} className={css.panel}>
            {view === 'requests' && <RequestsView live={live} change={change} busy={busy} />}
            {view === 'intercept' && state && <InterceptView state={state} change={change} busy={busy} />}
            {view === 'setup' && state && <SetupView state={state} change={change} busy={busy} />}
            {!state && view !== 'requests' && <p className={css.empty}>Loading</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
