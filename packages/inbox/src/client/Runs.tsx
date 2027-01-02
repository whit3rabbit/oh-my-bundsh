/** Starts a run on an entry, and shows what the runs did, their limits, and a button to stop one. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { LIMIT_RANGES, RUNS_ROUTE, type Limits, type Prepared, type Run, type RunChange, type RunStatus, type RunsView } from '../shared.ts'
import { messageOf, post } from './api.ts'
import { canSend, SendDialog, SentFacts } from './Send.tsx'
import type { Key, Tr } from './locales.ts'
import { hostText } from './text.ts'
import css from './InboxPage.module.css'

const LOOK_MS = 10_000
const LOOK_WHILE_ONE_WORKS_MS = 1_500
const STATUS_KEYS: Record<RunStatus, Key> = {
  starting: 'runStarting', running: 'runRunning', done: 'runFinished', 'needs-you': 'runNeedsYou', limit: 'runLimit', stopped: 'runStopped', failed: 'runFailed', interrupted: 'runInterrupted',
}
const LIMIT_KEYS: Record<keyof Limits, Key> = { runs: 'limitRuns', minutes: 'limitMinutes', tokens: 'limitTokens' }
/** The page cannot prevent it: the engine draws the chat. */
const count = (number: number): string => number.toLocaleString('en-US')

export function useRuns(visible: boolean): { view: RunsView | undefined; error: string | undefined; show: (view: RunsView) => void; change: (change: RunChange) => Promise<boolean> } {
  const [view, setView] = useState<RunsView>()
  const [error, setError] = useState<string>()
  /** Only the last answer counts; mutations beat concurrent background polls. */
  const latest = useRef(0)
  const mutation = useRef(0)
  const change = useCallback(async (wanted: RunChange): Promise<boolean> => {
    const isView = wanted.action === 'view'
    const turn = ++latest.current
    const mutBefore = isView ? mutation.current : ++mutation.current
    try {
      const next = await post<RunsView>(RUNS_ROUTE, wanted)
      if (isView ? (turn === latest.current && mutBefore === mutation.current) : turn === latest.current) {
        setView(next)
        setError(undefined)
      }
      return true
    } catch (failure) {
      if (isView ? (turn === latest.current && mutBefore === mutation.current) : turn === latest.current) setError(messageOf(failure))
      return false
    }
  }, [])
  const show = useCallback((next: RunsView): void => { mutation.current++; latest.current++; setView(next) }, [])
  const works = view?.runs.some(({ endedAt }) => endedAt === null) ?? false
  useEffect(() => {
    if (!visible) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let errors = 0
    let round = 0
    const look = async (): Promise<void> => {
      const own = ++round
      if (stopped || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      const ok = await change({ action: 'view' })
      // The page was hidden and shown meanwhile, which started a new round.
      if (stopped || own !== round) return
      errors = ok ? 0 : Math.min(errors + 1, 5)
      const base = works ? LOOK_WHILE_ONE_WORKS_MS : LOOK_MS
      const delay = errors > 0 ? Math.min(base * 2 ** errors, 60_000) : base
      timer = setTimeout(() => { void look() }, delay)
    }
    const onVisibility = (): void => {
      clearTimeout(timer)
      if (document.visibilityState !== 'hidden') void look()
    }
    void look()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [visible, works, change])
  return { view, error, show, change }
}

export function RunDialog({ entry, view, onClose, onStarted, tr }: { entry: { key: string; id: string; name: string }; view: RunsView; onClose: () => void; onStarted: (view: RunsView) => void; tr: Tr }): ReactNode {
  const [prepared, setPrepared] = useState<Prepared>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const { key, id, name } = entry
  useEffect(() => {
    let gone = false
    post<Prepared>(RUNS_ROUTE, { action: 'prepare', key, id } satisfies RunChange).then(
      (answer) => { if (!gone) setPrepared(answer) },
      (failure: unknown) => { if (!gone) setError(messageOf(failure)) },
    )
    return () => { gone = true }
  }, [key, id])
  const { workspaces, limits } = view
  // Never a guess: in the wrong workspace, the agent would work on another project.
  const likely = workspaces.length === 1 ? workspaces[0] : workspaces.find(({ title }) => title.toLowerCase() === name.toLowerCase())
  const workspace = workspaces.find(other => other.id === chosen) ?? likely
  const start = async (): Promise<void> => {
    if (!prepared || !workspace) return
    setBusy(true)
    try {
      onStarted(await post<RunsView>(RUNS_ROUTE, { action: 'start', prepared: prepared.prepared, workspace: workspace.id } satisfies RunChange))
    } catch (failure) {
      setError(messageOf(failure))
      setBusy(false)
    }
  }
  const minutes = tr(limits.minutes === 1 ? 'minutesOne' : 'minutesMany', { count: limits.minutes })
  return (
    <Modal
      open onClose={onClose} title={tr('runDialogTitle')} closeLabel={tr('close')} contentClassName={css.scroll as string}
      footer={<><Button variant="outline" onClick={onClose}>{tr('cancel')}</Button><Button variant="primary" disabled={busy || !prepared || !workspace} onClick={() => { void start() }}>{tr('startRun')}</Button></>}
    >
      <div className={css.dialog}>
        {error && <p role="alert" className={css.error}>{error}</p>}
        {!prepared && !error && <p className={css.note}>{tr('reading')}</p>}
        {prepared && (
          <>
            <p className={css.warning} role="note">{tr('runWarning', { writer: prepared.writer })}</p>
            <label className={css.dialog}>
              {tr('workspaceLabel')}
              <select className={css.select} aria-label={tr('workspaceAria')} value={workspace?.id ?? ''} onChange={(event) => { setChosen(event.target.value) }}>
                {!workspace && <option value="">{tr('chooseWorkspace')}</option>}
                {workspaces.map(({ id: value, title, folder }) => <option key={value} value={value}>{title} ({folder})</option>)}
              </select>
            </label>
            <p>
              {tr('runExplain', { minutes })}
            </p>
            <p>{tr('imagesChat')}</p>
            <p className={css.note}>{tr('newSessionGets')}</p>
            <pre className={css.exact} tabIndex={0}>{prepared.text}</pre>
          </>
        )}
      </div>
    </Modal>
  )
}

function LimitsForm({ limits, change, close, tr }: { limits: Limits; change: (change: RunChange) => Promise<boolean>; close: () => void; tr: Tr }): ReactNode {
  const [typed, setTyped] = useState(() => ({ runs: String(limits.runs), minutes: String(limits.minutes), tokens: String(limits.tokens) }))
  const names = Object.keys(LIMIT_KEYS) as (keyof Limits)[]
  const valid = names.every((name) => {
    const [least, most] = LIMIT_RANGES[name]
    return /^\d+$/u.test(typed[name]) && Number(typed[name]) >= least && Number(typed[name]) <= most
  })
  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await change({ action: 'limits', limits: { runs: Number(typed.runs), minutes: Number(typed.minutes), tokens: Number(typed.tokens) } })) close()
  }
  return (
    <form className={css.bar} onSubmit={(event) => { void save(event) }}>
      {names.map(name => (
        <label key={name} className={css.limit}>
          {tr(LIMIT_KEYS[name])}
          <Input inputMode="numeric" aria-label={tr(LIMIT_KEYS[name])} aria-describedby={`bundsh-inbox-range-${name}`} value={typed[name]} onChange={(event) => { setTyped({ ...typed, [name]: event.target.value }) }} />
          <span id={`bundsh-inbox-range-${name}`} className={css.range}>{tr('limitRange', { least: count(LIMIT_RANGES[name][0]), most: count(LIMIT_RANGES[name][1]) })}</span>
        </label>
      ))}
      <Button variant="primary" type="submit" size="sm" disabled={!valid}>{tr('save')}</Button>
      <Button variant="outline" size="sm" onClick={close}>{tr('cancel')}</Button>
    </form>
  )
}

function RunRow({ run, stopping, stop, openSession, send, tr }: { run: Run; stopping: boolean; stop: () => void; openSession: (id: string) => void; send: ((kind: 'reply' | 'draft') => void) | undefined; tr: Tr }): ReactNode {
  const works = run.endedAt === null
  const minutes = Math.round(((run.endedAt ?? Date.now()) - run.startedAt) / 60_000)
  return (
    <li className={css.item}>
      <div className={css.bar}>
        <Tag>{tr(STATUS_KEYS[run.status])}</Tag>
        <span className={css.title}>{run.what}</span>
        <span className={css.last} />
        {works && <Button variant="outline" size="sm" className={css.error} disabled={stopping} onClick={stop} aria-label={tr('stopAria', { what: run.what })}>{tr('stop')}</Button>}
        {send && !works && run.branch !== null && canSend(run.reply) && <Button variant="outline" size="sm" onClick={() => { send('reply') }} aria-label={tr('answerAria', { what: run.what })}>{tr('answerButton')}</Button>}
        {send && !works && run.branch !== null && run.files > 0 && canSend(run.draft) && <Button variant="outline" size="sm" onClick={() => { send('draft') }} aria-label={tr('draftAria', { what: run.what })}>{tr('draftButton')}</Button>}
        {run.branch !== null && <Button variant="outline" size="sm" onClick={() => { openSession(run.session) }} aria-label={tr('openSessionAria', { what: run.what })}>{tr('openSession')}</Button>}
      </div>
      {run.reason && <p>{hostText(tr, run.reason)}</p>}
      <SentFacts run={run} tr={tr} />
      <p className={css.facts}>
        {[tr('textBy', { writer: run.writer }), new Date(run.startedAt).toLocaleString(), tr('minutesFact', { count: minutes }), tr('tokensFact', { count: count(run.tokens) }), ...run.branch === null ? [] : [tr('branchFact', { branch: run.branch })], ...run.refused === 0 ? [] : [run.refused === 1 ? tr('refusedOne') : tr('refusedMany', { count: run.refused })]].join(' · ')}
      </p>
    </li>
  )
}

export function Runs({ view, bots, error, change, openSession, tr }: { view: RunsView; /** The repositories with a token. */ bots: ReadonlySet<string>; error: string | undefined; change: (change: RunChange) => Promise<boolean>; openSession: (id: string) => void; tr: Tr }): ReactNode {
  const [editing, setEditing] = useState(false)
  const [sending, setSending] = useState<{ run: Run; kind: 'reply' | 'draft' }>()
  const [stopping, setStopping] = useState<ReadonlySet<number>>(() => new Set())
  const { limits, used } = view
  const stop = (id: number): void => {
    setStopping(old => new Set(old).add(id))
    void change({ action: 'stop', run: id }).finally(() => {
      setStopping((old) => { const next = new Set(old); next.delete(id); return next })
    })
  }
  return (
    <section className={css.sources}>
      <h2>{tr('runsHeading')}</h2>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {!view.available && <p className={css.note}>{tr('runsUnavailable')}</p>}
      {view.available && view.workspaces.length === 0 && <p className={css.note}>{tr('runsNoWorkspaces')}</p>}
      {editing
        ? <LimitsForm limits={limits} change={change} close={() => { setEditing(false) }} tr={tr} />
        : (
          <div className={css.bar}>
            <span className={css.note}>{tr('limitsSummary', { runs: used.runs, runLimit: limits.runs, tokens: count(used.tokens), tokenLimit: count(limits.tokens), minutes: limits.minutes })}</span>
            <Button variant="outline" size="sm" onClick={() => { setEditing(true) }}>{tr('changeLimits')}</Button>
          </div>
        )}
      {view.runs.length > 0 && <p className={css.warning} role="note">{tr('imagesRuns')}</p>}
      {view.runs.some(run => run.branch !== null) && <p className={css.note}>{tr('worktreeNote')} <code>git worktree remove</code>.</p>}
      <ul className={css.list}>
        {view.runs.map(run => <RunRow key={run.id} run={run} stopping={stopping.has(run.id)} stop={() => { stop(run.id) }} openSession={openSession} send={bots.has(run.repository) ? (kind) => { setSending({ run, kind }) } : undefined} tr={tr} />)}
      </ul>
      {sending && <SendDialog key={`${sending.run.id} ${sending.kind}`} run={sending.run} kind={sending.kind} onClose={() => { setSending(undefined) }} onSent={() => { void change({ action: 'view' }) }} tr={tr} />}
    </section>
  )
}
