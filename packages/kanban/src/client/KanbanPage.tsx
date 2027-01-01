/** The board of one workspace: five columns, and dialogs to write, read and start a card. */
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, Tag, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { STATUSES, spellOut, type Actor, type CardDetail, type CardSummary, type Change, type History, type Status, type WorkspaceEntry } from '../shared.ts'
import { ApiError, type Answer, messageOf, read, send, useBoard } from './api.ts'
import css from './KanbanPage.module.css'

export interface PageInjected { openSession: (id: string) => void }

const COLUMNS: Record<Status, string> = { todo: 'To do', running: 'Running', blocked: 'Blocked', review: 'Review', done: 'Done' }
const BLOCKS: Record<string, string> = {
  'needs-input': 'Needs your answer', 'missing-access': 'Lacks access', failed: 'Could not do it', error: 'Error', stopped: 'Stopped', interrupted: 'Interrupted',
}
const REMEMBERED = 'bundsh-kanban.workspace'
const DRAG_MIME = 'application/x-bundsh-kanban-card'
const canStart = ({ status, archived }: CardSummary): boolean => !archived && status !== 'running' && status !== 'done'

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

function formatDuration(ms: number): string {
  if (ms < 1_000) return `${Math.max(0, Math.round(ms))} ms`
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`
  const minutes = Math.floor(ms / 60_000)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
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

function TextFields({ title, body, onTitle, onBody, onSubmit }: { title: string; body: string; onTitle: (text: string) => void; onBody: (text: string) => void; onSubmit?: () => void }) {
  return (
    <form className={css.form} onSubmit={(event) => { event.preventDefault(); onSubmit?.() }}>
      <Input value={title} onChange={(event) => { onTitle(event.target.value) }} placeholder="Title" aria-label="Title" maxLength={200} data-modal-autofocus />
      <textarea className={css.text} value={body} onChange={(event) => { onBody(event.target.value) }} onKeyDown={onSubmit ? onSubmitShortcut(onSubmit) : undefined} placeholder="What a session that starts from this card has to know" aria-label="Text" maxLength={20_000} rows={8} />
    </form>
  )
}

function NewCard({ workspace, onClose }: { workspace: string; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const { act, busy, error } = useAct()
  const submit = (): void => {
    if (busy || !title.trim()) return
    void act({ action: 'create', workspace, title, body }).then((done) => { if (done) onClose() })
  }
  return (
    <Modal
      open onClose={onClose} title="New card" closeLabel="Close"
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy || !title.trim()} onClick={submit}>Add</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <TextFields title={title} body={body} onTitle={setTitle} onBody={setBody} onSubmit={submit} />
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
const writtenBy = ({ author, editor }: { author: Actor; editor: Actor }, nameOf: NameOf): string => {
  const [first, last] = [nameOf(author), nameOf(editor)]
  return first === last ? `Written by ${first}` : `Written by ${first}, last changed by ${last}`
}

/** Shows exactly what will be sent. It is read once: if the card changes while this is open, the engine refuses to start it. */
function StartCard({ id, nameOf, onClose, onBack }: { id: number; nameOf: NameOf; onClose: () => void; onBack: () => void }) {
  const { detail, error: unread, loading } = useDetail(id, '')
  const { act, busy, error, errorStatus } = useAct()
  const card = detail?.card
  const conflict = errorStatus === 409
  return (
    <Modal
      open onClose={onClose} title="Start this card?" closeLabel="Close" contentClassName={css.scroll as string}
      footer={(
        <>
          <Button variant="outline" onClick={onBack}>Back</Button>
          <Button variant="primary" disabled={busy || !card || conflict} onClick={() => { if (card) void act({ action: 'start', id, revision: card.revision, mode: detail.mode }).then((done) => { if (done) onClose() }) }}>Start session</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error ? (conflict ? `${error} Go back to see the card as it is now.` : error) : unread} />
        {loading && !card && !unread && <p className={css.note}>Loading…</p>}
        {card && (
          <>
            <p className={css.note}>A new session gets this text as your message. It works with the permissions of any new session (<strong>{detail.mode}</strong>). Comments are not sent.</p>
            {byOthers(card) && <p className={css.warning} role="note">{writtenBy(card, nameOf)}. Read the text before you start it.</p>}
            <pre className={css.sent} tabIndex={0}>{spellOut(card.body ? `${card.title}\n\n${card.body}` : card.title)}</pre>
          </>
        )}
      </div>
    </Modal>
  )
}

function CardDialog({ card, waiting, nameOf, titleOf, openSession, onClose, onStart }: { card: CardSummary; waiting: boolean; nameOf: NameOf; titleOf: (session: string) => string; openSession: (id: string) => void; onClose: () => void; onStart: () => void }) {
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
  return (
    <Modal
      open onClose={onClose} title={spellOut(card.title)} closeLabel="Close" contentClassName={css.scroll as string}
      footer={draft
        ? (
          <>
            <Button variant="outline" onClick={() => { clear(); setDraft(undefined) }}>Cancel</Button>
            {editConflict
              ? <Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => { save(revision) }}>Save over latest</Button>
              : <Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => { save(draft.revision) }}>Save</Button>}
          </>
        )
        : (
          <>
            {/* A blocked card goes on when the user answers in its session, so that comes first once there is one. */}
            {canStart(card) && <Button variant={card.session ? 'outline' : 'primary'} onClick={onStart}>{card.session ? 'Start again' : 'Start'}</Button>}
            {card.session && <Button variant="primary" onClick={() => { openSession(card.session as string) }}>Open session</Button>}
          </>
        )}
    >
      <div className={css.form}>
        <Problem text={error ?? unread} />
        {waiting && <p className={css.warning} role="note">The session waits for your answer.</p>}
        {card.block && <p className={css.warning} role="note"><strong>{BLOCKS[card.block.kind]}:</strong> {spellOut(card.block.reason)}</p>}
        {draft
          ? <TextFields title={draft.title} body={draft.body} onTitle={(title) => { setDraft({ ...draft, title }) }} onBody={(body) => { setDraft({ ...draft, body }) }} onSubmit={() => { if (!editConflict) save(draft.revision) }} />
          : detail
            ? (
              <>
                <p className={css.note}>{writtenBy(card, nameOf)}</p>
                {detail.card.body && <pre className={css.body}>{spellOut(detail.card.body)}</pre>}
                <div className={css.bar}>
                  <label htmlFor={`${id}-column`}>Column</label>
                  <select id={`${id}-column`} className={css.select} value={card.status} disabled={busy || card.archived} onChange={(event) => { setDeleting(false); clear(); void act({ action: 'move', id: card.id, revision, status: event.target.value as Status }) }}>
                    {STATUSES.map(status => <option key={status} value={status} disabled={status === 'running'}>{COLUMNS[status]}</option>)}
                  </select>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setDeleting(false); clear(); setDraft({ title: detail.card.title, body: detail.card.body, revision: detail.card.revision }) }}>Edit</Button>
                  {card.status !== 'running' && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setDeleting(false); clear(); void act({ action: 'archive', id: card.id, revision, archived: !card.archived }) }}>{card.archived ? 'Take out of the archive' : 'Archive'}</Button>}
                  {card.status !== 'running' && (deleting
                    ? (
                      <>
                        <Button size="sm" variant="outline" className={css.danger} disabled={busy} onClick={() => { void act({ action: 'delete', id: card.id, revision }).then((done) => { if (done) onClose() }) }}>Delete for good</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => { clear(); setDeleting(false) }}>Cancel</Button>
                      </>
                    )
                    : <Button size="sm" variant="outline" onClick={() => { clear(); setDeleting(true) }}>Delete</Button>)}
                </div>
                {detail.runs.length > 0 && (
                  <section>
                    <h3>Runs</h3>
                    <ul className={css.list}>
                      {detail.runs.map(run => (
                        <li key={run.id}>
                          <button type="button" className={css.link} onClick={() => { openSession(run.session) }}>{titleOf(run.session)}</button>
                          <span className={css.note}> {new Date(run.startedAt).toLocaleString()}{run.endedAt !== undefined ? ` · ${formatDuration(run.endedAt - run.startedAt)}` : ''}{run.outcome ? ` · ${run.outcome}` : ''}</span>
                          {run.summary && <pre className={css.body}>{spellOut(run.summary)}</pre>}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <section>
                  <h3>Comments</h3>
                  <ul className={css.list}>
                    {detail.comments.map(({ id: key, author, text, at }) => <li key={key}><strong>{nameOf(author)}</strong><span className={css.note}> {new Date(at).toLocaleString()}</span><pre className={css.body}>{spellOut(text)}</pre></li>)}
                  </ul>
                  <textarea className={css.text} value={comment} onChange={(event) => { setComment(event.target.value) }} onKeyDown={onSubmitShortcut(addComment)} placeholder="Add a comment" aria-label="Comment" maxLength={10_000} rows={2} />
                  <Button size="sm" variant="outline" className={css.own} disabled={busy || !comment.trim()} onClick={addComment}>Comment</Button>
                </section>
                <details className={css.history}>
                  <summary>History</summary>
                  <ul className={css.list}>{detail.history.map(({ at, actor, what }, index) => <li key={index}>{new Date(at).toLocaleString()}: {actor.kind === 'system' ? 'It' : nameOf(actor)} {what}</li>)}</ul>
                </details>
              </>
            )
            : loading && !unread && <p className={css.note}>Loading…</p>}
      </div>
    </Modal>
  )
}

function DeleteBoardModal({ workspace, count, onClose }: { workspace: { id: string; title: string }; count: number; onClose: () => void }) {
  const { act, busy, error } = useAct()
  return (
    <Modal
      open onClose={onClose} title={`Delete the board of ${workspace.title}?`} closeLabel="Close" tone="warning"
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={() => { void act({ action: 'delete-board', workspace: workspace.id }).then((done) => { if (done) onClose() }) }}>Delete board</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <p className={css.note}>{count === 0 ? 'The board has no cards.' : count === 1 ? 'Its only card, with its comments and history, is gone for good.' : `All ${count} cards, with their comments and history, are gone for good.`} Sessions and files stay.</p>
      </div>
    </Modal>
  )
}

function Copied({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState('Copy')
  return (
    <div className={css.bar}>
      <span>{label}</span>
      <Button size="sm" variant="outline" className={css.last} aria-label={`Copy: ${label}`} onClick={() => { void writeClipboard(text).then((done) => { setState(done ? 'Copied' : 'Could not copy') }) }}>{state}</Button>
      <pre className={css.command} tabIndex={0}>{text}</pre>
    </div>
  )
}

/** Lets agents outside bundsh reach the board. The token is in this dialog and nowhere else, so closing it forgets it. */
function OutsideAgents({ workspace, address, onClose }: { workspace: WorkspaceEntry; address: string | undefined; onClose: () => void }) {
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
      open onClose={onClose} title={`Agents outside bundsh: ${workspace.title}`} closeLabel="Close" contentClassName={css.scroll as string}
      footer={(
        <>
          {on && <Button variant="outline" className={css.danger} disabled={busy} onClick={() => { change('mcp-off') }}>Turn off</Button>}
          {address && <Button variant={on ? 'outline' : 'primary'} disabled={busy} onClick={() => { change('mcp-on') }}>{on ? 'Make a new token' : 'Turn on'}</Button>}
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <p className={css.note}>Claude Code, Codex and other programs on this computer can use this board over MCP. They can read all of it, including the end of what a session answered, add cards and comments, and change cards in To do. They cannot start, finish, archive or delete a card.</p>
        {!address && <p className={css.warning} role="note">This works only while bundsh listens on this computer alone, which it does not now.</p>}
        {on && !token && <p>It is on. The token was shown when it was made. If you lost it, make a new one: the old one stops working at once.</p>}
        {on && token && address && (
          <>
            <p className={css.warning} role="note">Copy the token now. It is not shown again, and whoever has it can use this board.</p>
            <Copied label="Token" text={token} />
            <p className={css.note}>Set the variable BUNDSH_KANBAN_TOKEN to it where you start the program, so that it is in no command.</p>
            <Copied label="Claude Code" text={`claude mcp add --transport http bundsh-kanban ${address} --header 'Authorization: Bearer \${BUNDSH_KANBAN_TOKEN}'`} />
            <Copied label="Codex" text={`codex mcp add bundsh-kanban --url ${address} --bearer-token-env-var BUNDSH_KANBAN_TOKEN`} />
            <Copied label="Address, for other programs" text={address} />
          </>
        )}
      </div>
    </Modal>
  )
}

function CardTile({ card, waiting, dropBefore, nameOf, onOpen, onStart, onOpenSession, onDragOver, onDragEnd, onDrop }: { card: CardSummary; waiting: boolean; dropBefore: boolean; nameOf: NameOf; onOpen: () => void; onStart: () => void; onOpenSession: () => void; onDragOver: (event: DragEvent) => void; onDragEnd: () => void; onDrop?: (event: DragEvent) => void }) {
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
        {waiting && <Tag>Needs you</Tag>}
        {card.block && <Tag>{BLOCKS[card.block.kind]}</Tag>}
        {byOthers(card) && <span title={writtenBy(card, nameOf)}>by {card.author.kind === 'person' ? spellOut(card.author.login) : 'an agent'}</span>}
        {card.comments > 0 && <span>{card.comments} {card.comments === 1 ? 'comment' : 'comments'}</span>}
        {card.status === 'todo' && canStart(card) && <Button size="sm" variant="outline" className={css.start} aria-label={`Start ${labelTitle}`} onClick={onStart}>Start</Button>}
        {card.status !== 'todo' && !card.archived && card.session && <Button size="sm" variant="outline" className={css.start} aria-label={`Open session for ${labelTitle}`} onClick={onOpenSession}>Open</Button>}
      </div>
    </li>
  )
}

export function KanbanPage({ useSessions, openSession }: PropsRuntime<'main'> & PageInjected) {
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
  const titleOf = (session: string): string => sessions[session]?.displayTitle ?? 'A session that is gone'
  const nameOf: NameOf = actor => actor.kind === 'user' ? 'you' : actor.kind === 'system' ? 'bundsh' : actor.kind === 'mcp' ? 'an agent outside bundsh' : actor.kind === 'person' ? spellOut(`${actor.login} on ${actor.host}`) : `the agent of “${titleOf(actor.session)}”`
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
        setNotice('Move the card to To do first.')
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
        <h1>Kanban</h1>
        {workspaces.length > 0 && (
          <select className={css.select} aria-label="Workspace" value={workspace?.id ?? ''} onChange={(event) => { choose(event.target.value) }}>
            {workspaces.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        )}
        {workspace?.board && (
          <>
            <Button size="sm" variant="primary" onClick={() => { setNotice(undefined); setDialog({ kind: 'new' }) }}>New card</Button>
            <Input className={css.filter as string} value={filter} onChange={(event) => { setFilter(event.target.value) }} placeholder="Filter cards" aria-label="Filter cards" />
            <label className={css.note}><input type="checkbox" checked={archive} onChange={(event) => { setArchive(event.target.checked) }} /> Show archive</label>
            <Button size="sm" className={css.last} onClick={() => { setNotice(undefined); setDialog({ kind: 'mcp' }) }}>Outside agents{workspace.mcp ? ': on' : ''}</Button>
            <Button size="sm" onClick={() => { setNotice(undefined); setDialog({ kind: 'delete-board' }) }}>Delete board</Button>
          </>
        )}
      </header>
      <div role="status" style={{ display: 'contents' }}>{!connected && <p className={css.error}>Not connected to bundsh. Trying again.</p>}</div>
      <Problem text={error} />
      <div role="status" style={{ display: 'contents' }}>{notice && <p className={css.note}>{notice}</p>}</div>
      {snapshot && workspaces.length === 0 && <p className={css.empty}>Open a folder first. Each workspace can have a board.</p>}
      {workspace && !workspace.board && (
        <div className={css.empty}>
          <p>{workspace.title} has no board yet. Agents that work there get a tool to read it and to add cards. Only you can start or finish a card.</p>
          <Button variant="primary" disabled={busy} onClick={() => { setNotice(undefined); void act({ action: 'create-board', workspace: workspace.id }) }}>Create a board</Button>
        </div>
      )}
      {workspace?.board && (
        <div className={css.board}>
          {STATUSES.map((status) => {
            const column = visibleCards.filter(card => card.status === status)
            const isTarget = dragOver?.status === status && dragOver.before === undefined
            return (
              <section key={status} className={css.column} data-drop-target={isTarget || undefined} aria-label={COLUMNS[status]} onDragOver={handleDragOver(status)} onDrop={drop(status)}>
                <h2>{COLUMNS[status]} <span className={css.count}>{column.length}</span></h2>
                <ul className={css.cards}>
                  {column.map(card => (
                    <CardTile
                      key={card.id} card={card} waiting={isWaiting(card)} dropBefore={dragOver?.status === status && dragOver.before === card.id} nameOf={nameOf}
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
      {dialog?.kind === 'new' && workspace && <NewCard workspace={workspace.id} onClose={close} />}
      {dialog?.kind === 'card' && shown && <CardDialog key={shown.id} card={shown} waiting={isWaiting(shown)} nameOf={nameOf} titleOf={titleOf} openSession={openSession} onClose={close} onStart={() => { setDialog({ kind: 'start', id: shown.id }) }} />}
      {dialog?.kind === 'start' && <StartCard key={dialog.id} id={dialog.id} nameOf={nameOf} onClose={close} onBack={() => { setDialog({ kind: 'card', id: dialog.id }) }} />}
      {dialog?.kind === 'mcp' && workspace?.board && <OutsideAgents workspace={workspace} address={snapshot?.mcp} onClose={close} />}
      {dialog?.kind === 'delete-board' && workspace && <DeleteBoardModal workspace={workspace} count={allCards.length} onClose={close} />}
    </div>
  )
}
