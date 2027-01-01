/** Requests that wait. One is shown, at first the oldest, and each goes only when the user says so. */
import { useEffect, useState } from 'react'
import { Button, Input, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DECIDE_ROUTE, PAUSED_ROUTE, SETTINGS_ROUTE, type Paused, type State, type Waiting } from '../shared.ts'
import { draftOf, editOf, parseHosts, targetOf, type Draft } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import type { Inspection } from './useInspection.ts'

/** What the user typed, by request. It outlives a look at another tab. */
export type Drafts = Map<string, Draft>
type Send = Pick<Inspection, 'busy' | 'send' | 'error'>
type Translate = (key: Key, params?: Record<string, string | number>) => string

/** With the time, because the numbers start again with bundsh. */
const keyOf = ({ id, at }: Pick<Waiting, 'id' | 'at'>): string => `${at}-${id}`

function Editor({ paused, drafts, busy, send, error, tr }: { paused: Paused; drafts: Drafts } & Send & { tr: Translate }) {
  // The parent gives each request its own editor, so a later answer of the engine does not undo what the user typed.
  const [draft, keep] = useState(() => drafts.get(keyOf(paused)) ?? draftOf(paused))
  const setDraft = (next: Draft): void => {
    drafts.set(keyOf(paused), next)
    keep(next)
  }
  const { headers } = draft
  const change = (key: number, next: { name?: string; value?: string }): void => {
    setDraft({ ...draft, headers: headers.map(header => header.key === key ? { ...header, ...next } : header) })
  }
  const decide = (action: 'forward' | 'drop'): void => {
    void send(DECIDE_ROUTE, { action, id: paused.id, ...action === 'forward' && { edit: editOf(draft, paused) } }).then((done) => { if (done) drafts.delete(keyOf(paused)) })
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

/** Gets all of a request once. It does not change while it waits. */
function Waits({ id, drafts, busy, send, error, tr }: { id: number; drafts: Drafts } & Send & { tr: Translate }) {
  const [paused, setPaused] = useState<Paused | undefined>(undefined)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  useEffect(() => {
    const stop = new AbortController()
    fetch(`${PAUSED_ROUTE}?id=${id}`, { credentials: 'same-origin', signal: stop.signal })
      .then(async (response) => {
        const body = await response.json() as Paused & { error?: string }
        if (!response.ok) throw new Error(body.error)
        setPaused(body)
      })
      .catch((reason: unknown) => { if (!stop.signal.aborted) setProblem(reason instanceof Error ? reason.message : String(reason)) })
    return () => { stop.abort() }
  }, [id])
  if (!paused) return <p className={css.inside}>{problem ?? tr('loading')}</p>
  return <Editor paused={paused} drafts={drafts} busy={busy} send={send} error={error} tr={tr} />
}

export function PausedView({ state, chosen, choose, drafts, busy, send, error, tr }: { state: State; chosen: number | undefined; choose: (id: number) => void; drafts: Drafts } & Send & { tr: Translate }) {
  const saved = state.interceptHosts.join(', ')
  const [hosts, setHosts] = useState(saved)
  const { queue, waiting, intercepting } = state
  const shown = queue.find(({ id }) => id === chosen) ?? queue[0]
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
      {shown
        ? (
            <>
              <div className={css.bar}>
                <span className={css.count}>{waiting === 1 ? tr('waitingOne') : tr('waitingMany', { waiting })}</span>
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'forward-all' }) }}>{tr('forwardAll')}</Button>}
                {waiting > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void send(DECIDE_ROUTE, { action: 'drop-all' }) }}>{tr('dropAll')}</Button>}
              </div>
              {queue.length > 1 && (
                <ul className={css.queue} aria-label={tr('queueAria')}>
                  {queue.map(one => <li key={keyOf(one)}><button type="button" aria-pressed={one === shown} onClick={() => { choose(one.id) }}><strong>{one.method}</strong> {targetOf(one)}{one.path}</button></li>)}
                </ul>
              )}
              <Waits key={keyOf(shown)} id={shown.id} drafts={drafts} busy={busy} send={send} error={error} tr={tr} />
            </>
          )
        : <p className={css.empty}>{!intercepting ? tr('emptyNone') : state.running ? tr('emptyPauseYet') : tr('emptyProxyOff')}</p>}
    </>
  )
}
