/** The proxy: what went through it, what waits, and how programs and browsers get to use it. */
import { useId, useMemo, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SETTINGS_ROUTE, type Shell } from '../shared.ts'
import type { Filters } from '../view.ts'
import type { Drafts } from './Editor.tsx'
import { HistoryView, NO_FILTERS, type Look } from './HistoryView.tsx'
import css from './InspectionPage.module.css'
import { enOf, type Key } from './locales.ts'
import { PausedView } from './PausedView.tsx'
import { SetupView } from './SetupView.tsx'
import { useInspection } from './useInspection.ts'

type View = 'requests' | 'paused' | 'setup'
type Translate = (key: Key, params?: Record<string, string | number>) => string

export interface InspectionPageInjected {
  readonly t: Translate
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
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [look, setLook] = useState<Look>({ editing: false })
  /** The one that waits and that the user chose. */
  const [waiting, setWaiting] = useState<number | undefined>(undefined)
  const drafts = useRef<Drafts>(new Map())
  const shell = chosenShell ?? state?.shell ?? 'posix'
  // Whoever comes here while a program waits wants to let it go. Later, only a click changes the view.
  const first = useRef<View | undefined>(undefined)
  if (state) first.current ??= state.waiting > 0 ? 'paused' : 'requests'
  const view = chosen ?? first.current ?? 'requests'
  // A form shows it beside its buttons.
  const form = view === 'paused' ? state?.queue.length : view === 'requests' && look.editing && state?.exchanges.some(({ id: one }) => one === look.chosen)
  const problem = form ? state?.error : error ?? state?.error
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
                {view === 'requests' && <HistoryView state={state} busy={busy} send={send} shell={shell} setShell={setShell} error={error} filters={filters} setFilters={setFilters} look={look} setLook={setLook} drafts={drafts.current} showPaused={(next) => { setWaiting(next); setView('paused') }} tr={tr} />}
                {view === 'paused' && <PausedView state={state} chosen={waiting} choose={setWaiting} drafts={drafts.current} busy={busy} send={send} error={error} tr={tr} />}
                {view === 'setup' && <div className={css.narrow}><SetupView state={state} busy={busy} send={send} shell={shell} setShell={setShell} tr={tr} /></div>}
              </div>
            </>
          )}
          <Limits tr={tr} />
        </div>
      </div>
    </div>
  )
}
