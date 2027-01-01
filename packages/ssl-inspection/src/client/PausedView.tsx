/** Requests that wait. The oldest is shown, and goes only when the user says so. */
import { useState } from 'react'
import { Button, Input, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DECIDE_ROUTE, SETTINGS_ROUTE, type Paused, type State } from '../shared.ts'
import { draftOf, editOf, parseHosts, targetOf, type Draft } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import type { Inspection } from './useInspection.ts'

/** What the user typed, by the number of the request. It outlives a look at another tab. */
export type Drafts = Map<number, Draft>
type Send = Pick<Inspection, 'busy' | 'send' | 'error'>
type Translate = (key: Key, params?: Record<string, string | number>) => string

function Editor({ paused, drafts, busy, send, error, tr }: { paused: Paused; drafts: Drafts } & Send & { tr: Translate }) {
  // The parent gives each request its own editor, so a later answer of the engine does not undo what the user typed.
  const [draft, keep] = useState(() => drafts.get(paused.id) ?? draftOf(paused))
  const setDraft = (next: Draft): void => {
    drafts.set(paused.id, next)
    keep(next)
  }
  const { headers } = draft
  const change = (key: number, next: { name?: string; value?: string }): void => {
    setDraft({ ...draft, headers: headers.map(header => header.key === key ? { ...header, ...next } : header) })
  }
  const decide = (action: 'forward' | 'drop'): void => {
    void send(DECIDE_ROUTE, { action, id: paused.id, ...action === 'forward' && { edit: editOf(draft, paused) } }).then((done) => { if (done) drafts.delete(paused.id) })
  }
  return (
    <div className={css.inside}>
      <p className={css.url}><strong>{paused.protocol}://{targetOf(paused)}</strong></p>
      <div className={css.bar}>
        <Input className={css.method!} value={draft.method} aria-label={tr('methodAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, method: event.target.value }) }} />
        <Input className={css.grow!} value={draft.path} aria-label={tr('pathAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, path: event.target.value }) }} />
      </div>
      <section>
        <h3>{tr('headersTitle')}</h3>
        <div className={css.headers}>
          {headers.map(({ key, name, value }) => (
            <div key={key}>
              <Input value={name} aria-label={tr('headerNameAria')} spellCheck={false} onChange={(event) => { change(key, { name: event.target.value }) }} />
              <Input value={value} aria-label={name === '' ? tr('headerValueUnnamed') : tr('headerValueAria', { name })} spellCheck={false} onChange={(event) => { change(key, { value: event.target.value }) }} />
              <Button size="sm" aria-label={name === '' ? tr('removeUnnamed') : tr('removeAria', { name })} onClick={() => { setDraft({ ...draft, headers: headers.filter(header => header.key !== key) }) }}>{tr('remove')}</Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => { setDraft({ ...draft, headers: [...headers, { key: Math.max(-1, ...headers.map(({ key }) => key)) + 1_000, name: '', value: '' }] }) }}>{tr('addHeader')}</Button>
      </section>
      <section>
        <h3>{tr('bodyTitle')}</h3>
        {paused.body.text === undefined && paused.body.bytes > 0
          ? <p>{tr('bytesNotText', { bytes: paused.body.bytes.toLocaleString() })}</p>
          : <textarea className={css.text} rows={8} value={draft.body} readOnly={!paused.editable} aria-label={tr('bodyAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, body: event.target.value }) }} />}
        {!paused.editable && <p>{tr('bodyLocked')}</p>}
      </section>
      <p>{tr('maskedNote')}</p>
      {/* Here, because the top of the page can be out of sight. */}
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>
        <Button size="sm" variant="primary" disabled={busy} onClick={() => { decide('forward') }}>{tr('forward')}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { decide('drop') }}>{tr('drop')}</Button>
      </div>
    </div>
  )
}

export function PausedView({ state, drafts, busy, send, error, tr }: { state: State; drafts: Drafts } & Send & { tr: Translate }) {
  const saved = state.interceptHosts.join(', ')
  const [hosts, setHosts] = useState(saved)
  const { paused, waiting, intercepting } = state
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>{tr('pauseTitle')}</strong>
          <p>{tr('pauseHint')}</p>
        </div>
        <Switch checked={intercepting} disabled={busy} label={tr('pauseTitle')} onChange={(on) => { void send(SETTINGS_ROUTE, { intercepting: on }) }} />
      </div>
      <form className={css.bar} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { interceptHosts: parseHosts(hosts) }) }}>
        <Input className={css.grow!} value={hosts} placeholder={tr('hostsPlaceholder')} aria-label={tr('hostsLabel')} spellCheck={false} onChange={(event) => { setHosts(event.target.value) }} />
        <Button size="sm" variant="outline" type="submit" disabled={busy || parseHosts(hosts).join(', ') === saved}>{tr('save')}</Button>
      </form>
      {paused
        ? (
            <>
              <div className={css.bar}>
                <span className={css.count}>{waiting === 1 ? tr('waitingOne') : tr('waitingMany', { waiting })}</span>
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'forward-all' }) }}>{tr('forwardAll')}</Button>}
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'drop-all' }) }}>{tr('dropAll')}</Button>}
              </div>
              <Editor key={paused.id} paused={paused} drafts={drafts} busy={busy} send={send} error={error} tr={tr} />
            </>
          )
        : <p className={css.empty}>{!intercepting ? tr('emptyNone') : state.running ? tr('emptyPauseYet') : tr('emptyProxyOff')}</p>}
    </>
  )
}
