/** The board of one workspace: five columns, and dialogs to write, read and start a card. */
import { useEffect, useId, useState, type DragEvent, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, Tag, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { STATUSES, spellOut, type Actor, type CardDetail, type CardSummary, type Change, type History, type Status, type WorkspaceEntry } from '../shared.ts'
import { messageOf, read, send, useBoard } from './api.ts'
import css from './KanbanPage.module.css'

export interface PageInjected { openSession: (id: string) => void }

const COLUMNS: Record<Status, string> = { todo: 'To do', running: 'Running', blocked: 'Blocked', review: 'Review', done: 'Done' }
const BLOCKS: Record<string, string> = {
  'needs-input': 'Needs your answer', 'missing-access': 'Lacks access', failed: 'Could not do it', error: 'Error', stopped: 'Stopped', interrupted: 'Interrupted',
}
const REMEMBERED = 'bundsh-kanban.workspace'
const canStart = ({ status, archived }: CardSummary): boolean => !archived && status !== 'running' && status !== 'done'

type Dialog = { kind: 'new' } | { kind: 'card' | 'start'; id: number } | { kind: 'delete-board' | 'mcp' }
type NameOf = (actor: History['actor']) => string
/** Makes a change, and says whether it worked. A failure is shown at the top of the page or the dialog. */
type Act = (change: Change) => Promise<boolean>

function useAct(): { act: Act; busy: boolean; error: string | undefined; clear: () => void } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const act: Act = async (change) => {
    setBusy(true)
    try {
      await send(change)
      setError(undefined)
      return true
    } catch (reason) {
      setError(messageOf(reason))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { act, busy, error, clear: () => { setError(undefined) } }
}

const Problem = ({ text }: { text: string | undefined }): ReactNode => text ? <p className={css.error} role="alert">{text}</p> : null

function TextFields({ title, body, onTitle, onBody }: { title: string; body: string; onTitle: (text: string) => void; onBody: (text: string) => void }) {
  return (
    <>
      <Input value={title} onChange={(event) => { onTitle(event.target.value) }} placeholder="Title" aria-label="Title" maxLength={200} data-modal-autofocus />
      <textarea className={css.text} value={body} onChange={(event) => { onBody(event.target.value) }} placeholder="What a session that starts from this card has to know" aria-label="Text" maxLength={20_000} rows={8} />
    </>
  )
}

function NewCard({ workspace, onClose }: { workspace: string; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const { act, busy, error } = useAct()
  return (
    <Modal
      open onClose={onClose} title="New card" closeLabel="Close"
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy || !title.trim()} onClick={() => { void act({ action: 'create', workspace, title, body }).then((done) => { if (done) onClose() }) }}>Add</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error} />
        <TextFields title={title} body={body} onTitle={setTitle} onBody={setBody} />
      </div>
    </Modal>
  )
}

/** A card with everything about it. It is read again when `moved` changes, and what was read last stays until then. */
function useDetail(id: number, moved: string): { detail: CardDetail | undefined; error: string | undefined } {
  const [state, setState] = useState<{ detail: CardDetail | undefined; error: string | undefined }>({ detail: undefined, error: undefined })
  useEffect(() => {
    let stale = false
    read(id).then(
      (detail) => { if (!stale) setState({ detail, error: undefined }) },
      (reason: unknown) => { if (!stale) setState(({ detail }) => ({ detail, error: messageOf(reason) })) },
    )
    return () => { stale = true }
  }, [id, moved])
  return state
}

const writtenBy = ({ author, editor }: { author: Actor; editor: Actor }, nameOf: NameOf): string => {
  const [first, last] = [nameOf(author), nameOf(editor)]
  return first === last ? `Written by ${first}` : `Written by ${first}, last changed by ${last}`
}

/** Shows exactly what will be sent. It is read once: if the card changes while this is open, the engine refuses to start it. */
function StartCard({ id, nameOf, onClose, onBack }: { id: number; nameOf: NameOf; onClose: () => void; onBack: () => void }) {
  const { detail, error: unread } = useDetail(id, '')
  const { act, busy, error } = useAct()
  const card = detail?.card
  return (
    <Modal
      open onClose={onClose} title="Start this card?" closeLabel="Close" contentClassName={css.scroll as string}
      footer={(
        <>
          <Button variant="outline" onClick={onBack}>Back</Button>
          <Button variant="primary" disabled={busy || !card || !!error} onClick={() => { if (card) void act({ action: 'start', id, revision: card.revision }).then((done) => { if (done) onClose() }) }}>Start session</Button>
        </>
      )}
    >
      <div className={css.form}>
        <Problem text={error ? `${error} Go back to see the card as it is now.` : unread} />
        {card && (
          <>
            <p className={css.note}>A new session gets this text as your message. It works with the permissions of any new session (<strong>{detail.mode}</strong>). Comments are not sent.</p>
            {card.editor.kind !== 'user' && <p className={css.warning} role="note">{writtenBy(card, nameOf)}. Read the text before you start it.</p>}
            <pre className={css.sent} tabIndex={0}>{spellOut(card.body ? `${card.title}\n\n${card.body}` : card.title)}</pre>
          </>
        )}
      </div>
    </Modal>
  )
}

function CardDialog({ card, waiting, nameOf, titleOf, openSession, onClose, onStart }: { card: CardSummary; waiting: boolean; nameOf: NameOf; titleOf: (session: string) => string; openSession: (id: string) => void; onClose: () => void; onStart: () => void }) {
  const id = useId()
  const { detail, error: unread } = useDetail(card.id, `${card.revision}/${card.comments}`)
  /** The text while it is changed, with the revision that it is based on. */
  const [draft, setDraft] = useState<{ title: string; body: string; revision: number } | undefined>(undefined)
  const [comment, setComment] = useState('')
  const [deleting, setDeleting] = useState(false)
  const { act, busy, error } = useAct()
  const { revision } = card
  return (
    <Modal
      open onClose={onClose} title={spellOut(card.title)} closeLabel="Close" contentClassName={css.scroll as string}
      footer={draft
        ? (
          <>
            <Button variant="outline" onClick={() => { setDraft(undefined) }}>Cancel</Button>
            <Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => { void act({ action: 'edit', id: card.id, ...draft }).then((done) => { if (done) setDraft(undefined) }) }}>Save</Button>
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
          ? <TextFields title={draft.title} body={draft.body} onTitle={(title) => { setDraft({ ...draft, title }) }} onBody={(body) => { setDraft({ ...draft, body }) }} />
          : detail && (
            <>
              <p className={css.note}>{writtenBy(card, nameOf)}</p>
              {detail.card.body && <pre className={css.body}>{spellOut(detail.card.body)}</pre>}
              <div className={css.bar}>
                <label htmlFor={`${id}-column`}>Column</label>
                <select id={`${id}-column`} className={css.select} value={card.status} disabled={busy || card.archived} onChange={(event) => { void act({ action: 'move', id: card.id, revision, status: event.target.value as Status }) }}>
                  {STATUSES.map(status => <option key={status} value={status} disabled={status === 'running'}>{COLUMNS[status]}</option>)}
                </select>
                <Button size="sm" variant="outline" onClick={() => { setDraft({ title: detail.card.title, body: detail.card.body, revision: detail.card.revision }) }}>Edit</Button>
                {card.status !== 'running' && <Button size="sm" variant="outline" disabled={busy} onClick={() => { void act({ action: 'archive', id: card.id, revision, archived: !card.archived }) }}>{card.archived ? 'Take out of the archive' : 'Archive'}</Button>}
                {card.status !== 'running' && (deleting
                  ? <Button size="sm" variant="outline" className={css.danger} disabled={busy} onClick={() => { void act({ action: 'delete', id: card.id, revision }).then((done) => { if (done) onClose() }) }}>Delete for good</Button>
                  : <Button size="sm" variant="outline" onClick={() => { setDeleting(true) }}>Delete</Button>)}
              </div>
              {detail.runs.length > 0 && (
                <section>
                  <h3>Runs</h3>
                  <ul className={css.list}>
                    {detail.runs.map(run => (
                      <li key={run.id}>
                        <button type="button" className={css.link} onClick={() => { openSession(run.session) }}>{titleOf(run.session)}</button>
                        <span className={css.note}> {new Date(run.startedAt).toLocaleString()}</span>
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
                <textarea className={css.text} value={comment} onChange={(event) => { setComment(event.target.value) }} placeholder="Add a comment" aria-label="Comment" maxLength={10_000} rows={2} />
                <Button size="sm" variant="outline" className={css.own} disabled={busy || !comment.trim()} onClick={() => { void act({ action: 'comment', id: card.id, text: comment }).then((done) => { if (done) setComment('') }) }}>Comment</Button>
              </section>
              <details className={css.history}>
                <summary>History</summary>
                <ul className={css.list}>{detail.history.map(({ at, actor, what }, index) => <li key={index}>{new Date(at).toLocaleString()}: {actor.kind === 'system' ? 'It' : nameOf(actor)} {what}</li>)}</ul>
              </details>
            </>
          )}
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

function CardTile({ card, waiting, nameOf, onOpen, onStart, onDrop }: { card: CardSummary; waiting: boolean; nameOf: NameOf; onOpen: () => void; onStart: () => void; onDrop: (event: DragEvent) => void }) {
  return (
    <li
      className={css.card} data-archived={card.archived || undefined}
      draggable={!card.archived} onDragStart={(event) => { event.dataTransfer.setData('text/plain', String(card.id)); event.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(event) => { event.preventDefault() }} onDrop={onDrop}
    >
      <button type="button" className={css.title} onClick={onOpen}>{spellOut(card.title)}</button>
      <div className={css.facts}>
        <span>#{card.id}</span>
        {waiting && <Tag>Needs you</Tag>}
        {card.block && <Tag>{BLOCKS[card.block.kind]}</Tag>}
        {card.editor.kind !== 'user' && <span title={writtenBy(card, nameOf)}>by an agent</span>}
        {card.comments > 0 && <span>{card.comments} {card.comments === 1 ? 'comment' : 'comments'}</span>}
        {card.status === 'todo' && canStart(card) && <Button size="sm" variant="outline" className={css.start} aria-label={`Start ${card.title}`} onClick={onStart}>Start</Button>}
      </div>
    </li>
  )
}

export function KanbanPage({ useSessions, openSession }: PropsRuntime<'main'> & PageInjected) {
  const sessions = useSessions(state => state.byId) as Readonly<Record<string, { displayTitle: string } | undefined>>
  const [chosen, setChosen] = useState<string | undefined>(() => localStorage.getItem(REMEMBERED) ?? undefined)
  const [dialog, setDialog] = useState<Dialog | undefined>(undefined)
  const [archive, setArchive] = useState(false)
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
    localStorage.setItem(REMEMBERED, id)
    clear()
    setChosen(id)
  }
  const titleOf = (session: string): string => sessions[session]?.displayTitle ?? 'A session that is gone'
  const nameOf: NameOf = actor => actor.kind === 'user' ? 'you' : actor.kind === 'system' ? 'bundsh' : actor.kind === 'mcp' ? 'an agent outside bundsh' : `the agent of “${titleOf(actor.session)}”`
  const cards = (snapshot?.cards ?? []).filter(card => archive || !card.archived)
  const isWaiting = ({ session, status }: CardSummary): boolean => status === 'running' && session !== undefined && (snapshot?.waiting.includes(session) ?? false)
  const close = (): void => { setDialog(undefined) }
  const drop = (status: Status, before?: number) => (event: DragEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const card = cards.find(({ id }) => id === Number(event.dataTransfer.getData('text/plain')))
    if (!card || card.id === before) return
    // Dropping a card on Running asks as the button does. Nothing starts without the text on the screen.
    if (status === 'running' && card.status !== 'running') {
      if (canStart(card)) setDialog({ kind: 'start', id: card.id })
      return
    }
    void act({ action: 'move', id: card.id, revision: card.revision, status, ...before !== undefined && { before } })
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
            <Button size="sm" variant="primary" onClick={() => { setDialog({ kind: 'new' }) }}>New card</Button>
            <label className={css.note}><input type="checkbox" checked={archive} onChange={(event) => { setArchive(event.target.checked) }} /> Show archive</label>
            <Button size="sm" className={css.last} onClick={() => { setDialog({ kind: 'mcp' }) }}>Outside agents{workspace.mcp ? ': on' : ''}</Button>
            <Button size="sm" onClick={() => { setDialog({ kind: 'delete-board' }) }}>Delete board</Button>
          </>
        )}
      </header>
      {!connected && <p className={css.error} role="status">Not connected to bundsh. Trying again.</p>}
      <Problem text={error} />
      {snapshot && workspaces.length === 0 && <p className={css.empty}>Open a folder first. Each workspace can have a board.</p>}
      {workspace && !workspace.board && (
        <div className={css.empty}>
          <p>{workspace.title} has no board yet. Agents that work there get a tool to read it and to add cards. Only you can start or finish a card.</p>
          <Button variant="primary" disabled={busy} onClick={() => { void act({ action: 'create-board', workspace: workspace.id }) }}>Create a board</Button>
        </div>
      )}
      {workspace?.board && (
        <div className={css.board}>
          {STATUSES.map((status) => {
            const column = cards.filter(card => card.status === status)
            return (
              <section key={status} className={css.column} aria-label={COLUMNS[status]} onDragOver={(event) => { event.preventDefault() }} onDrop={drop(status)}>
                <h2>{COLUMNS[status]} <span className={css.count}>{column.length}</span></h2>
                <ul className={css.cards}>
                  {column.map(card => (
                    <CardTile
                      key={card.id} card={card} waiting={isWaiting(card)} nameOf={nameOf} onDrop={drop(status, card.id)}
                      onOpen={() => { setDialog({ kind: 'card', id: card.id }) }} onStart={() => { setDialog({ kind: 'start', id: card.id }) }}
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
      {dialog?.kind === 'start' && <StartCard id={dialog.id} nameOf={nameOf} onClose={close} onBack={() => { setDialog({ kind: 'card', id: dialog.id }) }} />}
      {dialog?.kind === 'mcp' && workspace?.board && <OutsideAgents workspace={workspace} address={snapshot?.mcp} onClose={close} />}
      {dialog?.kind === 'delete-board' && workspace && (
        <Modal
          open onClose={close} title={`Delete the board of ${workspace.title}?`} closeLabel="Close" tone="warning"
          footer={(
            <>
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button variant="primary" disabled={busy} onClick={() => { void act({ action: 'delete-board', workspace: workspace.id }).then(close) }}>Delete board</Button>
            </>
          )}
        >
          <p className={css.note}>All {snapshot?.cards.length} cards, with their comments and history, are gone for good. Sessions and files stay.</p>
        </Modal>
      )}
    </div>
  )
}
