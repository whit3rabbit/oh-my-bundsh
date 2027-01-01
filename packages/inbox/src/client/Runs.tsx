/** Starts a run on an entry, and shows what the runs did, their limits, and a button to stop one. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { LIMIT_RANGES, RUNS_ROUTE, type Limits, type Prepared, type Run, type RunChange, type RunStatus, type RunsView } from '../shared.ts'
import { messageOf, post } from './api.ts'
import { canSend, SendDialog, SentFacts } from './Send.tsx'
import css from './InboxPage.module.css'

const LOOK_MS = 10_000
const LOOK_WHILE_ONE_WORKS_MS = 1_500
const NAMES: Record<RunStatus, string> = {
  starting: 'Starting', running: 'Running', done: 'Finished', 'needs-you': 'Needs you', limit: 'Limit reached', stopped: 'Stopped', failed: 'Failed', interrupted: 'Interrupted',
}
const LIMIT_NAMES: Record<keyof Limits, string> = { runs: 'Runs in 24 hours', minutes: 'Minutes for one run', tokens: 'Tokens in 24 hours' }
/** The page cannot prevent it: the engine draws the chat. */
const IMAGES = 'In a browser, opening its session loads the images in the answer. A hostile text can make the agent put content of your files into the address of one, which sends it away. The desktop window blocks this.'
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
    const look = async (): Promise<void> => {
      if (stopped || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      const ok = await change({ action: 'view' })
      if (stopped) return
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

export function RunDialog({ entry, view, onClose, onStarted }: { entry: { key: string; id: string; name: string }; view: RunsView; onClose: () => void; onStarted: (view: RunsView) => void }): ReactNode {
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
  return (
    <Modal
      open onClose={onClose} title="Run an agent on this" closeLabel="Close" contentClassName={css.scroll as string}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !prepared || !workspace} onClick={() => { void start() }}>Start run</Button></>}
    >
      <div className={css.dialog}>
        {error && <p role="alert" className={css.error}>{error}</p>}
        {!prepared && !error && <p className={css.note}>Reading…</p>}
        {prepared && (
          <>
            <p className={css.warning} role="note">Text by {prepared.writer} is in this message. Read it before you start: it may try to make the agent do something else.</p>
            <label className={css.dialog}>
              Workspace with the code of this repository
              <select className={css.select} aria-label="Workspace for the run" value={workspace?.id ?? ''} onChange={(event) => { setChosen(event.target.value) }}>
                {!workspace && <option value="">Choose a workspace</option>}
                {workspaces.map(({ id: value, title, folder }) => <option key={value} value={value}>{title} ({folder})</option>)}
              </select>
            </label>
            <p>
              The agent works in a new Git worktree, from the last commit. It can only read and change files there: its tools cannot run commands, go online or get wider permissions.
              The run stops after {limits.minutes} {limits.minutes === 1 ? 'minute' : 'minutes'}, or if it needs an answer. It commits, pushes and posts nothing: you can send an answer or a draft afterwards, once you have read it.
            </p>
            <p>{IMAGES}</p>
            <p className={css.note}>A new session gets this text:</p>
            <pre className={css.exact} tabIndex={0}>{prepared.text}</pre>
          </>
        )}
      </div>
    </Modal>
  )
}

function LimitsForm({ limits, change, close }: { limits: Limits; change: (change: RunChange) => Promise<boolean>; close: () => void }): ReactNode {
  const [typed, setTyped] = useState(() => ({ runs: String(limits.runs), minutes: String(limits.minutes), tokens: String(limits.tokens) }))
  const names = Object.keys(LIMIT_NAMES) as (keyof Limits)[]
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
          {LIMIT_NAMES[name]}
          <Input inputMode="numeric" aria-label={LIMIT_NAMES[name]} title={`From ${count(LIMIT_RANGES[name][0])} to ${count(LIMIT_RANGES[name][1])}`} value={typed[name]} onChange={(event) => { setTyped({ ...typed, [name]: event.target.value }) }} />
        </label>
      ))}
      <Button variant="primary" type="submit" size="sm" disabled={!valid}>Save</Button>
      <Button variant="outline" size="sm" onClick={close}>Cancel</Button>
    </form>
  )
}

function RunRow({ run, stopping, stop, openSession, send }: { run: Run; stopping: boolean; stop: () => void; openSession: (id: string) => void; send: ((kind: 'reply' | 'draft') => void) | undefined }): ReactNode {
  const works = run.endedAt === null
  const minutes = Math.round(((run.endedAt ?? Date.now()) - run.startedAt) / 60_000)
  return (
    <li className={css.item}>
      <div className={css.bar}>
        <Tag>{NAMES[run.status]}</Tag>
        <span className={css.title}>{run.what}</span>
        <span className={css.last} />
        {works && <Button variant="outline" size="sm" className={css.error} disabled={stopping} onClick={stop} aria-label={`Stop: ${run.what}`}>Stop</Button>}
        {send && !works && run.branch !== null && canSend(run.reply) && <Button variant="outline" size="sm" onClick={() => { send('reply') }} aria-label={`Answer: ${run.what}`}>Answer…</Button>}
        {send && !works && run.branch !== null && run.files > 0 && canSend(run.draft) && <Button variant="outline" size="sm" onClick={() => { send('draft') }} aria-label={`Open a draft: ${run.what}`}>Open a draft…</Button>}
        {run.branch !== null && <Button variant="outline" size="sm" onClick={() => { openSession(run.session) }} aria-label={`Open session: ${run.what}`}>Open session</Button>}
      </div>
      {run.reason && <p>{run.reason}</p>}
      <SentFacts run={run} />
      <p className={css.facts}>
        {[`text by ${run.writer}`, new Date(run.startedAt).toLocaleString(), `${minutes} min`, `${count(run.tokens)} tokens`, ...run.branch === null ? [] : [`branch ${run.branch}`], ...run.refused === 0 ? [] : [`${run.refused} ${run.refused === 1 ? 'call' : 'calls'} refused`]].join(' · ')}
      </p>
    </li>
  )
}

export function Runs({ view, bots, error, change, openSession }: { view: RunsView; /** The repositories with a token. */ bots: ReadonlySet<string>; error: string | undefined; change: (change: RunChange) => Promise<boolean>; openSession: (id: string) => void }): ReactNode {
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
      <h2>Runs</h2>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {!view.available && <p className={css.note}>To let an agent work on an entry, install Git and turn on the plugin Project picker: bundsh plugin enable project-picker</p>}
      {view.available && view.workspaces.length === 0 && <p className={css.note}>To let an agent work on an entry, first open the folder of its repository as a workspace.</p>}
      {editing
        ? <LimitsForm limits={limits} change={change} close={() => { setEditing(false) }} />
        : (
          <div className={css.bar}>
            <span className={css.note}>Last 24 hours: {used.runs} of {limits.runs} runs, {count(used.tokens)} of {count(limits.tokens)} tokens. One run at a time, {limits.minutes} min each at most.</span>
            <Button variant="outline" size="sm" onClick={() => { setEditing(true) }}>Change limits</Button>
          </div>
        )}
      {view.runs.length > 0 && <p className={css.warning} role="note">{IMAGES.replace('its session', 'the session of a run')}</p>}
      {view.runs.some(run => run.branch !== null) && <p className={css.note}>Worktrees stay in .agents/worktrees until you remove them in the sidebar&apos;s Git tab (Worktree &gt; Remove this worktree) or with <code>git worktree remove</code>.</p>}
      <ul className={css.list}>
        {view.runs.map(run => <RunRow key={run.id} run={run} stopping={stopping.has(run.id)} stop={() => { stop(run.id) }} openSession={openSession} send={bots.has(run.repository) ? (kind) => { setSending({ run, kind }) } : undefined} />)}
      </ul>
      {sending && <SendDialog key={`${sending.run.id} ${sending.kind}`} run={sending.run} kind={sending.kind} onClose={() => { setSending(undefined) }} onSent={() => { void change({ action: 'view' }) }} />}
    </section>
  )
}
