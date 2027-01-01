/** The board of one workspace: five columns, and dialogs to write, read and start a card. */
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, Tag, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { STATUSES, spellOut, type Actor, type CardDetail, type CardSummary, type Change, type History, type Status, type WorkspaceEntry } from '../shared.ts'
import { ApiError, type Answer, messageOf, read, send, useBoard } from './api.ts'
import { en, type Key } from './locales.ts'
import css from './KanbanPage.module.css'

/** English text for a key, with `{name}` interpolation. Compositions without an injected `t` (the tests) read it. */
const enOf = (key: Key, params?: Record<string, string | number>): string => {
  let text = en[key] ?? key
  if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
  return text
}
type Tr = typeof enOf

export interface PageInjected { openSession: (id: string) => void; readonly t?: Tr }

const COLUMN_KEYS: Record<Status, Key> = { todo: 'colTodo', running: 'colRunning', blocked: 'colBlocked', review: 'colReview', done: 'colDone' }
const BLOCK_KEYS: Record<string, Key> = {
  'needs-input': 'blocksNeedsInput', 'missing-access': 'blocksMissingAccess', failed: 'blocksFailed', error: 'blocksError', stopped: 'blocksStopped', interrupted: 'blocksInterrupted',
}
/** The names the store logs, shown as they are in English and said in the shipped languages. */
const RAW_KEYS: Record<string, Key> = {
  todo: 'rawTodo', running: 'rawRunning', blocked: 'rawBlocked', review: 'rawReview', done: 'rawDone',
  'needs-input': 'rawNeedsInput', 'missing-access': 'rawMissingAccess', failed: 'rawFailed', error: 'rawError', stopped: 'rawStopped', interrupted: 'rawInterrupted',
}
const OUTCOME_KEYS: Record<string, Key> = {
  ...RAW_KEYS, moved: 'outcomeMoved',
}
const REMEMBERED = 'bundsh-kanban.workspace'
const DRAG_MIME = 'application/x-bundsh-kanban-card'
const canStart = ({ status, archived }: CardSummary): boolean => !archived && status !== 'running' && status !== 'done'

const blockOf = (kind: string, tr: Tr): string => BLOCK_KEYS[kind] === undefined ? kind : tr(BLOCK_KEYS[kind]!)
const outcomeOf = (outcome: string, tr: Tr): string => OUTCOME_KEYS[outcome] === undefined ? outcome : tr(OUTCOME_KEYS[outcome]!)
/** What the store wrote about a card, in the words it keeps. One it does not know yet passes through. */
function historyOf(what: string, tr: Tr): string {
  if (what === 'created') return tr('histCreated')
  if (what === 'changed the text') return tr('histEdited')
  if (what === 'archived') return tr('histArchived')
  if (what === 'took it out of the archive') return tr('histUnarchived')
  if (what === 'could not start') return tr('histStartFailed')
  if (what === 'started') return tr('histStarted')
  if (what === 'marked it ready for review') return tr('histMarkedReview')
  if (what === 'is ready for review') return tr('histReadyReview')
  const moved = /^moved to ([a-z]+)$/u.exec(what)
  if (moved !== null) return tr('histMoved', { column: outcomeOf(moved[1]!, tr) })
  const blocked = /^blocked it \((.+)\)$/u.exec(what)
  if (blocked !== null) return tr('histBlockedIt', { kind: outcomeOf(blocked[1]!, tr) })
  const isBlocked = /^is blocked \((.+)\)$/u.exec(what)
  if (isBlocked !== null) return tr('histIsBlocked', { kind: outcomeOf(isBlocked[1]!, tr) })
  return what
}

function readRemembered(): string | undefined {
  try {
    return localStorage.getItem(REMEMBERED) ?? undefined
  } catch {
    return undefined
  }
}

function writeRemembered(id: string): void {
  try {
    localStorage.setItem(REMEMBERED, id)
  } catch { /* Storage may be blocked. */ }
}

function formatDuration(ms: number, tr: Tr): string {
  if (ms < 1_000) return tr('durMs', { count: Math.max(0, Math.round(ms)) })
  if (ms < 60_000) return tr('durS', { count: (ms / 1_000).toFixed(1) })
  const minutes = Math.floor(ms / 60_000)
  return minutes < 60 ? tr('durMin', { count: minutes }) : tr('durH', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}

function onSubmitShortcut(run: () => void) {
  return (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      run()
    }
  }
}

type Dialog = { kind: 'new' } | { kind: 'card' | 'start'; id: number } | { kind: 'delete-board' | 'mcp' }
type NameOf = (actor: History['actor']) => string
/** Makes a change, and returns the answer if it worked. A failure is shown at the top of the page or the dialog. */
type Act = (change: Change) => Promise<Answer | undefined>

function useAct(): { act: Act; busy: boolean; error: string | undefined; errorStatus: number | undefined; clear: () => void } {
  const inFlight = useRef(0)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ message: string; status?: number } | undefined>(undefined)
  const act: Act = async (change) => {
    inFlight.current++
    setBusy(true)
    try {
      const answer = await send(change)
      setFailure(undefined)
      return answer
    } catch (reason) {
      setFailure({ message: messageOf(reason), ...reason instanceof ApiError && { status: reason.status } })
      return undefined
    } finally {
      inFlight.current = Math.max(0, inFlight.current - 1)
      if (inFlight.current === 0) setBusy(false)
    }
  }
  return { act, busy, error: failure?.message, errorStatus: failure?.status, clear: () => { setFailure(undefined) } }
}

const Problem = ({ text }: { text: string | undefined }): ReactNode => text ? <p className={css.error} role="alert">{text}</p> : null

function TextFields({ title, body, onTitle, onBody, onSubmit, tr }: { title: string; body: string; onTitle: (text: string) => void; onBody: (text: string) => void; onSubmit?: () => void; tr: Tr }) {
  return (
    <form className={css.form} onSubmit={(event) => { event.preventDefault(); onSubmit?.() }}>
      <Input value={title} onChange={(event) => { onTitle(event.target.value) }} placeholder={tr('titlePlaceholder')} aria-label={tr('titlePlaceholder')} maxLength={200} data-modal-autofocus />
      <textarea className={css.text} value={body} onChange={(event) => { onBody(event.target.value) }} onKeyDown={onSubmit ? onSubmitShortcut(onSubmit) : undefined} placeholder={tr('bodyPlaceholder')} aria-label={tr('bodyAria')} maxLength={20_000} rows={8} />
    </form>
  )
}

function NewCard({ workspace, onClose, tr }: { workspace: string; onClose: () => void; tr: Tr }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const { act, busy, error } = useAct()
  const submit = (): void => {
    if (busy || !title.trim()) return
    void act({ action: 'create', workspace, title, body }).then((done) => { if (done) onClose() })
  }
  return (
    <Modal
      open onClose={onClose} title={tr('newCard')} closeLabel={tr('close')}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{tr('cancel')}</Button>
          <Button variant="primary" disabled={busy || !title.trim()} onClick={submit}>{tr('add')}</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <TextFields title={title} body={body} onTitle={setTitle} onBody={setBody} onSubmit={submit} tr={tr} />
      </div>
    </Modal>
  )
}

/** A card with everything about it. It is read again when `moved` changes, and resets immediately when `id` changes. */
function useDetail(id: number, moved: string): { detail: CardDetail | undefined; error: string | undefined; loading: boolean } {
  const [state, setState] = useState<{ id: number; detail: CardDetail | undefined; error: string | undefined; loading: boolean }>({ id, detail: undefined, error: undefined, loading: true })
  useEffect(() => {
    let stale = false
    setState(before => before.id === id ? { ...before, loading: true } : { id, detail: undefined, error: undefined, loading: true })
    read(id).then(
      (detail) => { if (!stale) setState({ id, detail, error: undefined, loading: false }) },
      (reason: unknown) => { if (!stale) setState(before => ({ id, detail: before.id === id ? before.detail : undefined, error: messageOf(reason), loading: false })) },
    )
    return () => { stale = true }
  }, [id, moved])
  if (state.id !== id) return { detail: undefined, error: undefined, loading: true }
  return { detail: state.detail, error: state.error, loading: state.loading }
}

/** Also when the user changed it last: they may have corrected one word of somebody else's text. */
const byOthers = ({ author, editor }: { author: Actor; editor: Actor }): boolean => author.kind !== 'user' || editor.kind !== 'user'
const writtenBy = ({ author, editor }: { author: Actor; editor: Actor }, nameOf: NameOf, tr: Tr): string => {
  const [first, last] = [nameOf(author), nameOf(editor)]
  return first === last ? tr('writtenBy', { name: first }) : tr('writtenByChanged', { name: first, editor: last })
}

/** Shows exactly what will be sent. It is read once: if the card changes while this is open, the engine refuses to start it. */
function StartCard({ id, nameOf, onClose, onBack, tr }: { id: number; nameOf: NameOf; onClose: () => void; onBack: () => void; tr: Tr }) {
  const { detail, error: unread, loading } = useDetail(id, '')
  const { act, busy, error, errorStatus } = useAct()
  const card = detail?.card
  const conflict = errorStatus === 409
  return (
    <Modal
      open onClose={onClose} title={tr('startCardTitle')} closeLabel={tr('close')} contentClassName={css.scroll as string}
      footer={(
        <>
          <Button variant="outline" onClick={onBack}>{tr('back')}</Button>
          <Button variant="primary" disabled={busy || !card || conflict} onClick={() => { if (card) void act({ action: 'start', id, revision: card.revision, mode: detail.mode }).then((done) => { if (done) onClose() }) }}>{tr('startSession')}</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error ? (conflict ? `${error} ${tr('conflictBack')}` : error) : unread} />
        {loading && !card && !unread && <p className={css.note}>{tr('loading')}</p>}
        {card && (
          <>
            <p className={css.note}>{tr('startIntroBefore')}<strong>{detail.mode}</strong>{tr('startIntroAfter')}</p>
            {byOthers(card) && <p className={css.warning} role="note">{writtenBy(card, nameOf, tr)}{tr('readFirst')}</p>}
            <pre className={css.sent} tabIndex={0}>{spellOut(card.body ? `${card.title}\n\n${card.body}` : card.title)}</pre>
          </>
        )}
      </div>
    </Modal>
  )
}

function CardDialog({ card, order, waiting, nameOf, titleOf, openSession, onClose, onStart, tr }: { card: CardSummary; /** The cards of its column, from the top. */ order: readonly number[]; waiting: boolean; nameOf: NameOf; titleOf: (session: string) => string; openSession: (id: string) => void; onClose: () => void; onStart: () => void; tr: Tr }) {
  const id = useId()
  const { detail, error: unread, loading } = useDetail(card.id, `${card.revision}/${card.comments}`)
  /** The text while it is changed, with the revision that it is based on. */
  const [draft, setDraft] = useState<{ title: string; body: string; revision: number } | undefined>(undefined)
  const [comment, setComment] = useState('')
  const [deleting, setDeleting] = useState(false)
  const { act, busy, error, errorStatus, clear } = useAct()
  const { revision } = card
  const save = (targetRevision: number): void => {
    if (!draft || busy || !draft.title.trim()) return
    void act({ action: 'edit', id: card.id, title: draft.title, body: draft.body, revision: targetRevision }).then((saved) => {
      // What was typed in the meantime is not saved yet. It is based on what was.
      if (saved) setDraft(now => !now || (now.title === draft.title && now.body === draft.body) ? undefined : { ...now, revision: saved.revision ?? now.revision })
    })
  }
  const addComment = (): void => {
    if (busy || !comment.trim()) return
    setDeleting(false)
    clear()
    void act({ action: 'comment', id: card.id, text: comment }).then((done) => { if (done) setComment(now => now === comment ? '' : now) })
  }
  const editConflict = !!draft && errorStatus === 409
  const place = order.indexOf(card.id)
  /** The board arrives a moment after the answer. Until then, `revision` and `order` are those from before the move. */
  const [moved, setMoved] = useState(0)
  const first = place < 1 || revision < moved
  const last = place < 0 || place === order.length - 1 || revision < moved
  /** Without `before`, it goes to the end. */
  const moveTo = (before: number | undefined): void => {
    setDeleting(false)
    clear()
    void act({ action: 'move', id: card.id, revision, status: card.status, ...before !== undefined && { before } }).then((done) => { if (done?.revision !== undefined) setMoved(done.revision) })
  }
  return (
    <Modal
      open onClose={onClose} title={spellOut(card.title)} closeLabel={tr('close')} contentClassName={css.scroll as string}
      footer={draft
        ? (
          <>
            <Button variant="outline" onClick={() => { clear(); setDraft(undefined) }}>{tr('cancel')}</Button>
            {editConflict
              ? <Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => { save(revision) }}>{tr('saveOverLatest')}</Button>
              : <Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => { save(draft.revision) }}>{tr('save')}</Button>}
          </>
        )
        : (
          <>
            {/* A blocked card goes on when the user answers in its session, so that comes first once there is one. */}
            {canStart(card) && <Button variant={card.session ? 'outline' : 'primary'} onClick={onStart}>{card.session ? tr('startAgain') : tr('start')}</Button>}
            {card.session && <Button variant="primary" onClick={() => { openSession(card.session as string) }}>{tr('openSession')}</Button>}
          </>
        )}
    >
      <div className={css.form}>
        <Problem text={error ?? unread} />
        {waiting && <p className={css.warning} role="note">{tr('waitingNote')}</p>}
        {card.block && <p className={css.warning} role="note"><strong>{blockOf(card.block.kind, tr)}:</strong> {spellOut(card.block.reason)}</p>}
        {draft
          ? <TextFields title={draft.title} body={draft.body} onTitle={(title) => { setDraft({ ...draft, title }) }} onBody={(body) => { setDraft({ ...draft, body }) }} onSubmit={() => { if (!editConflict) save(draft.revision) }} tr={tr} />
          : detail
            ? (
              <>
                <p className={css.note}>{writtenBy(card, nameOf, tr)}</p>
                {detail.card.body && <pre className={css.body}>{spellOut(detail.card.body)}</pre>}
                <div className={css.bar}>
                  <label htmlFor={`${id}-column`}>{tr('columnLabel')}</label>
                  <select id={`${id}-column`} className={css.select} value={card.status} disabled={busy || card.archived} onChange={(event) => { setDeleting(false); clear(); void act({ action: 'move', id: card.id, revision, status: event.target.value as Status }) }}>
                    {STATUSES.map(status => <option key={status} value={status} disabled={status === 'running'}>{tr(COLUMN_KEYS[status])}</option>)}
                  </select>
                  {/* What dragging the card does */}
                  <Button size="sm" variant="outline" className={css.step} disabled={busy} aria-disabled={first} onClick={() => { if (!first) moveTo(order[place - 1]) }}>{tr('moveUp')}</Button>
                  <Button size="sm" variant="outline" className={css.step} disabled={busy} aria-disabled={last} onClick={() => { if (!last) moveTo(order[place + 2]) }}>{tr('moveDown')}</Button>
                  <span className={css.note} role="status">{place >= 0 && tr('placeInColumn', { place: place + 1, count: order.length })}</span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setDeleting(false); clear(); setDraft({ title: detail.card.title, body: detail.card.body, revision: detail.card.revision }) }}>{tr('edit')}</Button>
                  {card.status !== 'running' && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setDeleting(false); clear(); void act({ action: 'archive', id: card.id, revision, archived: !card.archived }) }}>{card.archived ? tr('unarchive') : tr('archive')}</Button>}
                  {card.status !== 'running' && (deleting
                    ? (
                      <>
                        <Button size="sm" variant="outline" className={css.danger} disabled={busy} onClick={() => { void act({ action: 'delete', id: card.id, revision }).then((done) => { if (done) onClose() }) }}>{tr('deleteForGood')}</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => { clear(); setDeleting(false) }}>{tr('cancel')}</Button>
                      </>
                    )
                    : <Button size="sm" variant="outline" onClick={() => { clear(); setDeleting(true) }}>{tr('delete')}</Button>)}
                </div>
                {detail.runs.length > 0 && (
                  <section>
                    <h3>{tr('runsHeading')}</h3>
                    <ul className={css.list}>
                      {detail.runs.map(run => (
                        <li key={run.id}>
                          <button type="button" className={css.link} onClick={() => { openSession(run.session) }}>{titleOf(run.session)}</button>
                          <span className={css.note}> {new Date(run.startedAt).toLocaleString()}{run.endedAt !== undefined ? ` · ${formatDuration(run.endedAt - run.startedAt, tr)}` : ''}{run.outcome ? ` · ${outcomeOf(run.outcome, tr)}` : ''}</span>
                          {run.summary && <pre className={css.body}>{spellOut(run.summary)}</pre>}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <section>
                  <h3>{tr('commentsHeading')}</h3>
                  <ul className={css.list}>
                    {detail.comments.map(({ id: key, author, text, at }) => <li key={key}><strong>{nameOf(author)}</strong><span className={css.note}> {new Date(at).toLocaleString()}</span><pre className={css.body}>{spellOut(text)}</pre></li>)}
                  </ul>
                  <textarea className={css.text} value={comment} onChange={(event) => { setComment(event.target.value) }} onKeyDown={onSubmitShortcut(addComment)} placeholder={tr('commentPlaceholder')} aria-label={tr('commentAria')} maxLength={10_000} rows={2} />
                  <Button size="sm" variant="outline" className={css.own} disabled={busy || !comment.trim()} onClick={addComment}>{tr('commentButton')}</Button>
                </section>
                <details className={css.history}>
                  <summary>{tr('historyHeading')}</summary>
                  <ul className={css.list}>{detail.history.map(({ at, actor, what }, index) => <li key={index}>{new Date(at).toLocaleString()}: {actor.kind === 'system' ? tr('historyIt') : nameOf(actor)} {historyOf(what, tr)}</li>)}</ul>
                </details>
              </>
            )
            : loading && !unread && <p className={css.note}>{tr('loading')}</p>}
      </div>
    </Modal>
  )
}

function DeleteBoardModal({ workspace, count, onClose, tr }: { workspace: { id: string; title: string }; count: number; onClose: () => void; tr: Tr }) {
  const { act, busy, error } = useAct()
  return (
    <Modal
      open onClose={onClose} title={tr('deleteBoardTitle', { title: workspace.title })} closeLabel={tr('close')} tone="warning"
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{tr('cancel')}</Button>
          <Button variant="primary" disabled={busy} onClick={() => { void act({ action: 'delete-board', workspace: workspace.id }).then((done) => { if (done) onClose() }) }}>{tr('deleteBoardButton')}</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <p className={css.note}>{count === 0 ? tr('deleteBoardNone') : count === 1 ? tr('deleteBoardOne') : tr('deleteBoardMany', { count })}{tr('deleteBoardStays')}</p>
      </div>
    </Modal>
  )
}

function Copied({ label, text, tr }: { label: string; text: string; tr: Tr }) {
  const [state, setState] = useState<Key>('copy')
  return (
    <div className={css.bar}>
      <span>{label}</span>
      <Button size="sm" variant="outline" className={css.last} aria-label={tr('copyAria', { label })} onClick={() => { void writeClipboard(text).then((done) => { setState(done ? 'copied' : 'copyFailed') }) }}>{tr(state)}</Button>
      <pre className={css.command} tabIndex={0}>{text}</pre>
    </div>
  )
}

/** Lets agents outside bundsh reach the board. The token is in this dialog and nowhere else, so closing it forgets it. */
function OutsideAgents({ workspace, address, onClose, tr }: { workspace: WorkspaceEntry; address: string | undefined; onClose: () => void; tr: Tr }) {
  const [token, setToken] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const change = (action: 'mcp-on' | 'mcp-off'): void => {
    setBusy(true)
    send({ action, workspace: workspace.id }).then(
      (answer) => {
        setToken(answer.token)
        setError(undefined)
      },
      (reason: unknown) => { setError(messageOf(reason)) },
    ).finally(() => { setBusy(false) })
  }
  const on = workspace.mcp || token !== undefined
  return (
    <Modal
      open onClose={onClose} title={tr('outsideTitle', { title: workspace.title })} closeLabel={tr('close')} contentClassName={css.scroll as string}
      footer={(
        <>
          {on && <Button variant="outline" className={css.danger} disabled={busy} onClick={() => { change('mcp-off') }}>{tr('turnOff')}</Button>}
          {address && <Button variant={on ? 'outline' : 'primary'} disabled={busy} onClick={() => { change('mcp-on') }}>{on ? tr('newToken') : tr('turnOn')}</Button>}
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <p className={css.note}>{tr('outsideIntro')}</p>
        {!address && <p className={css.warning} role="note">{tr('outsideLocalOnly')}</p>}
        {on && !token && <p>{tr('tokenOnceNote')}</p>}
        {on && token && address && (
          <>
            <p className={css.warning} role="note">{tr('tokenCopyNow')}</p>
            <Copied label={tr('tokenLabel')} text={token} tr={tr} />
            <p className={css.note}>{tr('tokenEnvNote')}</p>
            <Copied label={tr('claudeCode')} text={`claude mcp add --transport http bundsh-kanban ${address} --header 'Authorization: Bearer \${BUNDSH_KANBAN_TOKEN}'`} tr={tr} />
            <Copied label={tr('codex')} text={`codex mcp add bundsh-kanban --url ${address} --bearer-token-env-var BUNDSH_KANBAN_TOKEN`} tr={tr} />
            <Copied label={tr('addressForOthers')} text={address} tr={tr} />
          </>
        )}
      </div>
    </Modal>
  )
}

function CardTile({ card, waiting, dropBefore, nameOf, tr, onOpen, onStart, onOpenSession, onDragOver, onDragEnd, onDrop }: { card: CardSummary; waiting: boolean; dropBefore: boolean; nameOf: NameOf; tr: Tr; onOpen: () => void; onStart: () => void; onOpenSession: () => void; onDragOver: (event: DragEvent) => void; onDragEnd: () => void; onDrop?: (event: DragEvent) => void }) {
  const labelTitle = spellOut(card.title)
  return (
    <li
      className={css.card} data-archived={card.archived || undefined} data-drop-before={dropBefore || undefined}
      draggable={!card.archived} onDragStart={(event) => { event.dataTransfer.setData(DRAG_MIME, String(card.id)); event.dataTransfer.effectAllowed = 'move' }}
      onDragOver={card.archived ? undefined : onDragOver} onDragEnd={onDragEnd} onDrop={card.archived ? undefined : onDrop}
    >
      <button type="button" className={css.title} onClick={onOpen}>{labelTitle}</button>
      {card.block?.reason && <p className={css.reason}>{spellOut(card.block.reason)}</p>}
      <div className={css.facts}>
        <span>#{card.id}</span>
        {waiting && <Tag>{tr('needsYou')}</Tag>}
        {card.block && <Tag>{blockOf(card.block.kind, tr)}</Tag>}
        {byOthers(card) && <span title={writtenBy(card, nameOf, tr)}>{tr('byline', { name: card.author.kind === 'person' ? spellOut(card.author.login) : tr('anAgent') })}</span>}
        {card.comments > 0 && <span>{tr(card.comments === 1 ? 'commentOne' : 'commentMany', { count: card.comments })}</span>}
        {card.status === 'todo' && canStart(card) && <Button size="sm" variant="outline" className={css.start} aria-label={tr('startCardAria', { title: labelTitle })} onClick={onStart}>{tr('start')}</Button>}
        {card.status !== 'todo' && !card.archived && card.session && <Button size="sm" variant="outline" className={css.start} aria-label={tr('openCardAria', { title: labelTitle })} onClick={onOpenSession}>{tr('openShort')}</Button>}
      </div>
    </li>
  )
}

export function KanbanPage({ useSessions, openSession, t }: PropsRuntime<'main'> & PageInjected) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? enOf, [t])
  const sessions = useSessions(state => state.byId) as Readonly<Record<string, { displayTitle: string } | undefined>>
  const [chosen, setChosen] = useState<string | undefined>(readRemembered)
  const [dialog, setDialog] = useState<Dialog | undefined>(undefined)
  const [archive, setArchive] = useState(false)
  const [filter, setFilter] = useState('')
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [dragOver, setDragOver] = useState<{ status: Status; before?: number } | undefined>(undefined)
  const { snapshot, connected } = useBoard(chosen)
  const { act, busy, error, clear } = useAct()
  const workspaces = snapshot?.workspaces ?? []
  const workspace = workspaces.find(({ id }) => id === chosen)
  const first = (workspaces.find(({ board }) => board) ?? workspaces[0])?.id
  useEffect(() => {
    // The remembered one can be gone.
    if (snapshot && !workspace && first !== chosen) setChosen(first)
  }, [snapshot, workspace, first, chosen])

  const choose = (id: string): void => {
    writeRemembered(id)
    clear()
    setNotice(undefined)
    setFilter('')
    setChosen(id)
  }
  const titleOf = (session: string): string => sessions[session]?.displayTitle ?? tr('sessionGone')
  const nameOf: NameOf = actor => actor.kind === 'user' ? tr('you') : actor.kind === 'system' ? tr('bundshName') : actor.kind === 'mcp' ? tr('outsideAgentName') : actor.kind === 'person' ? spellOut(tr('personOn', { login: actor.login, host: actor.host })) : tr('agentOfSession', { session: titleOf(actor.session) })
  const allCards = snapshot?.cards ?? []
  const query = filter.trim().toLowerCase()
  const visibleCards = allCards.filter((card) => {
    if (!archive && card.archived) return false
    if (!query) return true
    return `#${card.id}`.includes(query)
      || String(card.id) === query
      || card.title.toLowerCase().includes(query)
      || (card.block?.reason.toLowerCase().includes(query) ?? false)
      || nameOf(card.author).toLowerCase().includes(query)
      || nameOf(card.editor).toLowerCase().includes(query)
  })
  const isWaiting = ({ session, status }: CardSummary): boolean => status === 'running' && session !== undefined && (snapshot?.waiting.includes(session) ?? false)
  const close = (): void => { setDialog(undefined) }
  const clearDrag = (): void => { setDragOver(undefined) }
  const handleDragOver = (status: Status, before?: number) => (event: DragEvent): void => {
    // A file or a selected text is not for the board, and nothing would tell when its drag ends.
    if (!event.dataTransfer.types.includes(DRAG_MIME)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    setDragOver(current => current?.status === status && current.before === before ? current : { status, ...before !== undefined && { before } })
  }
  const drop = (status: Status, before?: number) => (event: DragEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    clearDrag()
    const raw = event.dataTransfer.getData(DRAG_MIME)
    const id = raw ? Number(raw) : NaN
    const card = allCards.find(entry => entry.id === id)
    if (!card || card.archived || card.id === before) return
    const targetBefore = before !== undefined && allCards.some(entry => entry.id === before && !entry.archived) ? before : undefined
    // Dropping a card on Running asks as the button does. Nothing starts without the text on the screen.
    if (status === 'running' && card.status !== 'running') {
      if (canStart(card)) {
        setNotice(undefined)
        setDialog({ kind: 'start', id: card.id })
      } else {
        setNotice(tr('moveToTodoFirst'))
      }
      return
    }
    if (card.status === status) {
      const ids = allCards.filter(entry => entry.status === status && !entry.archived).map(entry => entry.id)
      const from = ids.indexOf(card.id)
      const without = ids.filter(entry => entry !== card.id)
      const at = targetBefore === undefined ? -1 : without.indexOf(targetBefore)
      without.splice(at < 0 ? without.length : at, 0, card.id)
      if (without.indexOf(card.id) === from) return
    }
    setNotice(undefined)
    void act({ action: 'move', id: card.id, revision: card.revision, status, ...targetBefore !== undefined && { before: targetBefore } })
  }
  const shown = dialog && 'id' in dialog ? snapshot?.cards.find(({ id }) => id === dialog.id) : undefined

  return (
    <div className={css.main}>
      <header className={css.head}>
        <h1>{tr('title')}</h1>
        {workspaces.length > 0 && (
          <select className={css.select} aria-label={tr('workspaceAria')} value={workspace?.id ?? ''} onChange={(event) => { choose(event.target.value) }}>
            {workspaces.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        )}
        {workspace?.board && (
          <>
            <Button size="sm" variant="primary" onClick={() => { setNotice(undefined); setDialog({ kind: 'new' }) }}>{tr('newCard')}</Button>
            <Input className={css.filter as string} value={filter} onChange={(event) => { setFilter(event.target.value) }} placeholder={tr('filterPlaceholder')} aria-label={tr('filterPlaceholder')} />
            <label className={css.note}><input type="checkbox" checked={archive} onChange={(event) => { setArchive(event.target.checked) }} /> {tr('showArchive')}</label>
            <Button size="sm" className={css.last} onClick={() => { setNotice(undefined); setDialog({ kind: 'mcp' }) }}>{tr('outsideAgents')}{workspace.mcp ? tr('outsideOn') : ''}</Button>
            <Button size="sm" onClick={() => { setNotice(undefined); setDialog({ kind: 'delete-board' }) }}>{tr('deleteBoardButton')}</Button>
          </>
        )}
      </header>
      <div role="status" style={{ display: 'contents' }}>{!connected && <p className={css.error}>{tr('notConnected')}</p>}</div>
      <Problem text={error} />
      <div role="status" style={{ display: 'contents' }}>{notice && <p className={css.note}>{notice}</p>}</div>
      {snapshot && workspaces.length === 0 && <p className={css.empty}>{tr('openFolderFirst')}</p>}
      {workspace && !workspace.board && (
        <div className={css.empty}>
          <p>{tr('noBoardYet', { title: workspace.title })}</p>
          <Button variant="primary" disabled={busy} onClick={() => { setNotice(undefined); void act({ action: 'create-board', workspace: workspace.id }) }}>{tr('createBoard')}</Button>
        </div>
      )}
      {workspace?.board && (
        <div className={css.board}>
          {STATUSES.map((status) => {
            const column = visibleCards.filter(card => card.status === status)
            const isTarget = dragOver?.status === status && dragOver.before === undefined
            return (
              <section key={status} className={css.column} data-drop-target={isTarget || undefined} aria-label={tr(COLUMN_KEYS[status])} onDragOver={handleDragOver(status)} onDrop={drop(status)}>
                <h2>{tr(COLUMN_KEYS[status])} <span className={css.count}>{column.length}</span></h2>
                <ul className={css.cards}>
                  {column.map(card => (
                    <CardTile
                      key={card.id} card={card} waiting={isWaiting(card)} dropBefore={dragOver?.status === status && dragOver.before === card.id} nameOf={nameOf} tr={tr}
                      onDragOver={handleDragOver(status, card.id)} onDragEnd={clearDrag} onDrop={drop(status, card.id)}
                      onOpen={() => { setNotice(undefined); setDialog({ kind: 'card', id: card.id }) }}
                      onStart={() => { setNotice(undefined); setDialog({ kind: 'start', id: card.id }) }}
                      onOpenSession={() => { if (card.session) openSession(card.session) }}
                    />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      {dialog?.kind === 'new' && workspace && <NewCard workspace={workspace.id} onClose={close} tr={tr} />}
      {dialog?.kind === 'card' && shown && <CardDialog key={shown.id} card={shown} order={allCards.filter(({ status, archived }) => status === shown.status && !archived).map(({ id }) => id)} waiting={isWaiting(shown)} nameOf={nameOf} titleOf={titleOf} openSession={openSession} onClose={close} onStart={() => { setDialog({ kind: 'start', id: shown.id }) }} tr={tr} />}
      {dialog?.kind === 'start' && <StartCard key={dialog.id} id={dialog.id} nameOf={nameOf} onClose={close} onBack={() => { setDialog({ kind: 'card', id: dialog.id }) }} tr={tr} />}
      {dialog?.kind === 'mcp' && workspace?.board && <OutsideAgents workspace={workspace} address={snapshot?.mcp} onClose={close} tr={tr} />}
      {dialog?.kind === 'delete-board' && workspace && <DeleteBoardModal workspace={workspace} count={allCards.length} onClose={close} tr={tr} />}
    </div>
  )
}
