/** Requests that wait. The oldest is shown, and goes only when the user says so. */
import { useState } from 'react'
import { Button, Input, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DECIDE_ROUTE, SETTINGS_ROUTE, type Paused, type State } from '../shared.ts'
import { draftOf, editOf, parseHosts, targetOf } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Inspection } from './useInspection.ts'

type Send = Pick<Inspection, 'busy' | 'send' | 'error'>

function Editor({ paused, busy, send, error }: { paused: Paused } & Send) {
  // The parent gives each request its own editor, so a later answer of the engine does not undo what the user typed.
  const [draft, setDraft] = useState(() => draftOf(paused))
  const { headers } = draft
  const change = (key: number, next: { name?: string; value?: string }): void => {
    setDraft({ ...draft, headers: headers.map(header => header.key === key ? { ...header, ...next } : header) })
  }
  const decide = (action: 'forward' | 'drop'): void => {
    void send(DECIDE_ROUTE, { action, id: paused.id, ...action === 'forward' && { edit: editOf(draft, paused) } })
  }
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{paused.protocol}://{targetOf(paused)}</strong></p>
      <div className={css.bar}>
        <Input className={css.method!} value={draft.method} aria-label="Method" spellCheck={false} onChange={(event) => { setDraft({ ...draft, method: event.target.value }) }} />
        <Input className={css.grow!} value={draft.path} aria-label="Path" spellCheck={false} onChange={(event) => { setDraft({ ...draft, path: event.target.value }) }} />
      </div>
      <section>
        <h3>Headers</h3>
        <div className={css.headers}>
          {headers.map(({ key, name, value }) => (
            <div key={key}>
              <Input value={name} aria-label="Name of the header" spellCheck={false} onChange={(event) => { change(key, { name: event.target.value }) }} />
              <Input value={value} aria-label={`Value of ${name || 'the header'}`} spellCheck={false} onChange={(event) => { change(key, { value: event.target.value }) }} />
              <Button size="sm" aria-label={`Remove ${name || 'the header'}`} onClick={() => { setDraft({ ...draft, headers: headers.filter(header => header.key !== key) }) }}>Remove</Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => { setDraft({ ...draft, headers: [...headers, { key: Math.max(-1, ...headers.map(({ key }) => key)) + 1_000, name: '', value: '' }] }) }}>Add a header</Button>
      </section>
      <section>
        <h3>Body</h3>
        {paused.body.text === undefined && paused.body.bytes > 0
          ? <p>{paused.body.bytes.toLocaleString()} bytes that are not text</p>
          : <textarea className={css.text} rows={8} value={draft.body} readOnly={!paused.editable} aria-label="Body" spellCheck={false} onChange={(event) => { setDraft({ ...draft, body: event.target.value }) }} />}
        {!paused.editable && <p>This body cannot be changed, because it is long, compressed or not plain text. It goes out as it is.</p>}
      </section>
      <p>What is shown as [masked] is a key, and goes out as the program sent it. To change a field that has one, write the real value.</p>
      {/* Here, because the top of the page can be out of sight. */}
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>
        <Button size="sm" variant="primary" disabled={busy} onClick={() => { decide('forward') }}>Forward</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { decide('drop') }}>Drop</Button>
      </div>
    </div>
  )
}

export function PausedView({ state, busy, send, error }: { state: State } & Send) {
  const saved = state.interceptHosts.join(', ')
  const [hosts, setHosts] = useState(saved)
  const { paused, waiting, intercepting } = state
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>Pause requests</strong>
          <p>Each request waits here until you forward or drop it. This is always off after a restart.</p>
        </div>
        <Switch checked={intercepting} disabled={busy} label="Pause requests" onChange={(on) => { void send(SETTINGS_ROUTE, { intercepting: on }) }} />
      </div>
      <form className={css.bar} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { interceptHosts: parseHosts(hosts) }) }}>
        <Input className={css.grow!} value={hosts} placeholder="All hosts, or some: api.example.com, *.example.org" aria-label="Hosts to pause" spellCheck={false} onChange={(event) => { setHosts(event.target.value) }} />
        <Button size="sm" variant="outline" type="submit" disabled={busy || parseHosts(hosts).join(', ') === saved}>Save</Button>
      </form>
      {paused
        ? (
            <>
              <div className={css.bar}>
                <span className={css.count}>{waiting === 1 ? '1 request waits' : `${waiting} requests wait. This is the oldest.`}</span>
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'forward-all' }) }}>Forward all</Button>}
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'drop-all' }) }}>Drop all</Button>}
              </div>
              <Editor key={paused.id} paused={paused} busy={busy} send={send} error={error} />
            </>
          )
        : <p className={css.empty}>{!intercepting ? 'Nothing waits.' : state.running ? 'Nothing waits yet.' : 'The proxy is off, so nothing can wait.'}</p>}
    </>
  )
}
