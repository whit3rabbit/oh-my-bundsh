/** What people ask of the account, the repositories it is read from, and a form to add one. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CHANGE_ROUTE, DAYS, LIST_ROUTE, type Change, type Item, type Snapshot, type Source } from '../shared.ts'
import { messageOf, post } from './api.ts'
import { RunDialog, Runs, useRuns } from './Runs.tsx'
import { Token } from './Send.tsx'
import css from './InboxPage.module.css'

/** While the page is visible. */
const LOOK_MS = 2 * 60_000

export interface PageInjected { openSession: (id: string) => void }

function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden')
  useEffect(() => {
    const look = (): void => { setVisible(document.visibilityState !== 'hidden') }
    document.addEventListener('visibilitychange', look)
    return () => { document.removeEventListener('visibilitychange', look) }
  }, [])
  return visible
}

const nameOf = ({ repository }: Source): string => `${repository.owner}/${repository.name}`

type Boards = NonNullable<Snapshot['boards']>

function Row({ source, item, boards, busy, mark, makeCard, run }: { source: Source; item: Item; boards: Boards; busy: boolean; mark: () => void; makeCard: (board: string) => void; run: (() => void) | undefined }): ReactNode {
  const [choosing, setChoosing] = useState(false)
  const [chosen, setChosen] = useState<string>()
  // Never a guess: on the wrong board, the agent would work in another project.
  const likely = boards.length === 1 ? boards[0] : boards.find(({ title }) => title.toLowerCase() === source.repository.name.toLowerCase())
  const board = boards.find(({ id }) => id === chosen) ?? likely
  const reference = `${nameOf(source)} ${item.request && source.repository.forge === 'gitlab' ? '!' : '#'}${item.number}`
  return (
    <li className={css.item} data-done={item.done || undefined}>
      <div className={css.bar}>
        <Tag>{item.reason === 'mention' ? 'Mention' : 'Assigned'}</Tag>
        {/^https?:\/\//iu.test(item.url)
          ? <a className={css.title} href={item.url} target="_blank" rel="noopener noreferrer">{item.title || reference}</a>
          : <span className={css.title}>{item.title || reference}</span>}
        <span className={css.last} />
        {run && <Button variant="outline" size="sm" disabled={busy} onClick={run} aria-label={`Run: ${item.title || reference}`}>Run…</Button>}
        {item.card === null && boards.length > 0 && !choosing && <Button variant="outline" size="sm" disabled={busy} onClick={() => { setChoosing(true) }} aria-label={`Make a card: ${item.title || reference}`}>Make a card</Button>}
        <Button variant="outline" size="sm" disabled={busy} onClick={mark} aria-label={`${item.done ? 'Put back' : 'Done'}: ${item.title || reference}`}>{item.done ? 'Put back' : 'Done'}</Button>
      </div>
      <p className={css.facts}>
        {[reference, item.author ? `${item.author.login}${item.author.bot ? ' (bot)' : ''}` : 'unknown author', new Date(item.at).toLocaleString(), ...item.edited ? ['edited'] : [], ...item.open ? [] : ['closed'], ...item.card === null ? [] : [`card #${item.card}`]].join(' · ')}
      </p>
      {item.text && <p className={css.text}>{item.text}</p>}
      {choosing && item.card === null && (
        <div className={css.bar}>
          <select className={css.select} aria-label="Board for the card" value={board?.id ?? ''} onChange={(event) => { setChosen(event.target.value) }}>
            {!board && <option value="">Choose a board</option>}
            {boards.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
          <Button variant="primary" size="sm" disabled={busy || !board} onClick={() => { if (board) makeCard(board.id) }}>Add to To do</Button>
          <Button variant="outline" size="sm" onClick={() => { setChoosing(false) }}>Cancel</Button>
        </div>
      )}
    </li>
  )
}

export function InboxPage({ openSession }: PageInjected): ReactNode {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [showDone, setShowDone] = useState(false)
  const [address, setAddress] = useState('')
  const [account, setAccount] = useState('')
  const [asked, setAsked] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const visible = useVisible()
  const runs = useRuns(visible)
  const [wanted, setWanted] = useState<{ key: string; id: string; name: string }>()
  /** Only the last answer counts: an earlier one may not know a change. */
  const latest = useRef(0)

  const look = useCallback(async (again: boolean): Promise<void> => {
    const turn = ++latest.current
    setReading(true)
    try {
      const next = await post<Snapshot>(LIST_ROUTE, { again })
      if (turn !== latest.current) return
      setSnapshot(next)
      setError(undefined)
    } catch (failure) {
      if (turn === latest.current) setError(messageOf(failure))
    } finally {
      if (turn === latest.current) setReading(false)
    }
  }, [])

  useEffect(() => {
    if (!visible) return
    void look(false)
    const timer = setInterval(() => { void look(false) }, LOOK_MS)
    return () => { clearInterval(timer) }
  }, [visible, look])

  const boards = snapshot?.boards ?? []
  const change = async (wanted: Change): Promise<boolean> => {
    setBusy(true)
    setNotice(undefined)
    try {
      const { card } = await post<{ card?: number }>(CHANGE_ROUTE, wanted)
      if (wanted.action === 'card') setNotice(`Card #${card} is in To do on the board of ${boards.find(({ id }) => id === wanted.board)?.title}. It starts only when you start it there.`)
      await look(false)
      return true
    } catch (failure) {
      setError(messageOf(failure))
      return false
    } finally {
      setBusy(false)
    }
  }
  const add = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await change({ action: 'add', address, account })) setAddress('')
  }

  const sources = snapshot?.sources ?? []
  const all = sources.flatMap(source => source.items.map(item => ({ source, item }))).sort((a, b) => b.item.at.localeCompare(a.item.at))
  const shown = all.filter(({ item }) => showDone || !item.done)
  const failed = sources.filter(source => source.error !== null)
  const done = all.filter(({ item }) => item.done).length

  return (
    <main className={css.main}>
      <div className={css.bar}>
        <h1>Inbox</h1>
        {sources.length > 0 && <Button variant="outline" size="sm" disabled={reading} onClick={() => { void look(true) }}>{reading ? 'Checking…' : 'Check now'}</Button>}
        {done > 0 && <Button variant="outline" size="sm" aria-pressed={showDone} onClick={() => { setShowDone(!showDone) }}>{showDone ? 'Hide done' : `Show done (${done})`}</Button>}
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
      <div role="status" style={{ display: 'contents' }}>{notice && <p className={css.note}>{notice}</p>}</div>
      <div role="status" style={{ display: 'contents' }}>{snapshot && !snapshot.available && <p className={css.note}>The inbox reads through GitHub, GitLab &amp; Gitea, which is off. Turn it on under Settings &gt; Git.</p>}</div>

      {/* The reason is below the list, which can be long. */}
      <div role="status" style={{ display: 'contents' }}>{failed.length > 0 && <p className={css.error}>Could not read {failed.map(nameOf).join(', ')}. The reason is below, under Repositories.</p>}</div>
      {!snapshot && !error && <p className={css.note}>Reading…</p>}
      {sources.length > 0 && shown.length === 0 && !reading && failed.length === 0 && <p className={css.note}>Nothing waits for you from the last {DAYS} days.</p>}
      <ul className={css.list}>
        {shown.map(({ source, item }) => (
          <Row
            key={`${source.key} ${item.id}`} source={source} item={item} boards={boards} busy={busy}
            mark={() => { void change({ action: 'done', key: source.key, id: item.id, done: !item.done }) }}
            run={runs.view?.available && runs.view.workspaces.length > 0 ? () => { setWanted({ key: source.key, id: item.id, name: source.repository.name }) } : undefined}
            makeCard={(board) => { void change({ action: 'card', key: source.key, id: item.id, board }) }}
          />
        ))}
      </ul>

      {runs.view && (sources.length > 0 || runs.view.runs.length > 0) && <Runs view={runs.view} bots={new Set(sources.filter(({ bot }) => bot).map(({ key }) => key))} error={runs.error} change={runs.change} openSession={openSession} />}
      {wanted && runs.view && (
        <RunDialog
          entry={wanted} view={runs.view} onClose={() => { setWanted(undefined) }}
          onStarted={(view) => { runs.show(view); setWanted(undefined); void look(false) }}
        />
      )}

      {snapshot && (
        <section className={css.sources}>
          <h2>Repositories</h2>
          <p className={css.note}>
            The inbox shows comments and new issues that name the account with @, and open issues and requests that are assigned to it.
            It reads with your own sign-in of gh, glab or gt, or your token of Settings &gt; Git, only while this page is open. It writes only with a token of the separate account, and only what you send with a click.
            {snapshot.boards?.length === 0 && ' To turn an entry into a card, first create a board under Kanban.'}
          </p>
          <ul className={css.list}>
            {sources.map(source => (
              <li key={source.key} className={css.source}>
                <div className={css.bar}>
                  <span className={css.name}>{source.repository.host}/{nameOf(source)}</span>
                  <span className={css.note}>@{source.account}</span>
                  {asked === source.key
                    ? <>
                        <Button className={css.last} variant="outline" size="sm" disabled={busy} onClick={() => { setAsked(undefined); void change({ action: 'remove', key: source.key }) }}>Remove, and forget what is done</Button>
                        <Button variant="outline" size="sm" onClick={() => { setAsked(undefined) }}>Keep</Button>
                      </>
                    : <Button className={css.last} variant="outline" size="sm" disabled={busy} onClick={() => { setAsked(source.key) }} aria-label={`Remove ${nameOf(source)}`}>Remove</Button>}
                </div>
                {source.error && <p role="alert" className={css.error}>{source.error}{source.checkedAt !== null && ` Shown is what was read at ${new Date(source.checkedAt).toLocaleTimeString()}.`}</p>}
                {snapshot.available && <Token source={source} busy={busy} onChanged={() => { void look(false) }} />}
                {source.truncated && <p className={css.note}>So much happened here that some of it was not read.</p>}
              </li>
            ))}
          </ul>
          {snapshot.available && (
            <form className={css.bar} onSubmit={(event) => { void add(event) }}>
              <Input className={css.address ?? ''} aria-label="Address of the repository" placeholder="https://github.com/owner/name" value={address} onChange={(event) => { setAddress(event.target.value) }} />
              <Input className={css.account ?? ''} aria-label="Account to look for" placeholder="Account, such as my-bot" value={account} onChange={(event) => { setAccount(event.target.value) }} />
              <Button variant="outline" type="submit" size="sm" disabled={busy || !address.trim() || !account.trim()}>Add</Button>
            </form>
          )}
        </section>
      )}
    </main>
  )
}
