/** Requests and answers that wait. One is shown, at first the oldest, and each goes only when the user says so. */
import { useState } from 'react'
import { Button, Input, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DECIDE_ROUTE, PAUSED_ROUTE, SETTINGS_ROUTE, type Edit, type State, type Waiting } from '../shared.ts'
import { parseHosts, targetOf } from '../view.ts'
import { Editor, type Drafts } from './Editor.tsx'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import type { Inspection } from './useInspection.ts'

type Send = Pick<Inspection, 'busy' | 'send' | 'error'>
type Translate = (key: Key, params?: Record<string, string | number>) => string

/** With the time, because the numbers start again with bundsh. A request and its answer have the same one. */
const keyOf = ({ kind, id, at }: Waiting): string => `${kind}-${at}-${id}`

export function PausedView({ state, chosen, choose, drafts, busy, send, error, tr }: { state: State; chosen: number | undefined; choose: (id: number) => void; drafts: Drafts } & Send & { tr: Translate }) {
  const saved = state.interceptHosts.join(', ')
  const [hosts, setHosts] = useState(saved)
  const { queue, waiting, intercepting, interceptingAnswers } = state
  const shown = queue.find(({ id }) => id === chosen) ?? queue[0]
  const decide = (action: 'forward' | 'drop', edit?: Edit): void => {
    void send(DECIDE_ROUTE, { action, kind: shown!.kind, id: shown!.id, ...edit && { edit } }).then((done) => { if (done) drafts.delete(keyOf(shown!)) })
  }
  return (
    <>
      <div className={css.setting}>
        <div>
          <strong>{tr('pauseTitle')}</strong>
          <p>{tr('pauseHint')}</p>
        </div>
        <Switch checked={intercepting} disabled={busy} label={tr('pauseTitle')} onChange={(on) => { void send(SETTINGS_ROUTE, { intercepting: on }) }} />
      </div>
      <div className={css.setting}>
        <div>
          <strong>{tr('answersTitle')}</strong>
          <p>{tr('answersHint')}</p>
        </div>
        <Switch checked={interceptingAnswers} disabled={busy} label={tr('answersTitle')} onChange={(on) => { void send(SETTINGS_ROUTE, { interceptingAnswers: on }) }} />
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
                  {queue.map(one => <li key={keyOf(one)}><button type="button" aria-pressed={one === shown} onClick={() => { choose(one.id) }}>{one.kind === 'answer' && `${tr('queueAnswer', { status: one.status ?? '' })}: `}<strong>{one.method}</strong> {targetOf(one)}{one.path}</button></li>)}
                </ul>
              )}
              <Editor
                key={keyOf(shown)} name={keyOf(shown)} url={`${PAUSED_ROUTE}?id=${shown.id}&kind=${shown.kind}`} drafts={drafts} error={error} tr={tr}
                buttons={edit => (
                  <>
                    <Button size="sm" variant="primary" disabled={busy} onClick={() => { decide('forward', edit()) }}>{tr('forward')}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => { decide('drop') }}>{tr('drop')}</Button>
                  </>
                )}
              />
            </>
          )
        : <p className={css.empty}>{!intercepting && !interceptingAnswers ? tr('emptyNone') : state.running ? tr('emptyPauseYet') : tr('emptyProxyOff')}</p>}
    </>
  )
}
