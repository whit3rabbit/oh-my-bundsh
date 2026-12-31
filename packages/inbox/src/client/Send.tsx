/** The token of the separate account, and what is sent with it: an answer or a draft, after the user saw all of it. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SEND_ROUTE, type Letter, type Run, type SendChange, type Sent, type Source } from '../shared.ts'
import { ApiError, messageOf, post } from './api.ts'
import css from './InboxPage.module.css'

const SCOPES: Record<string, string> = {
  github: 'a fine-grained token for this repository, with write access to Contents, Issues and Pull requests',
  gitlab: 'a token with the scope api, and the role Developer in the project',
  gitea: 'a token with write access to repository and issue, and read access to user',
}

export function Token({ source: { key, repository, account, bot }, busy, onChanged }: { source: Source; busy: boolean; onChanged: () => void }): ReactNode {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string>()
  const send = async (change: SendChange): Promise<void> => {
    setWorking(true)
    setError(undefined)
    try {
      await post(SEND_ROUTE, change)
      setOpen(false)
      onChanged()
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      // Also after a mistake: a secret should not stay on the page.
      if (change.action === 'token') setToken('')
      setWorking(false)
    }
  }
  const name = `${repository.owner}/${repository.name}`
  return (
    <>
      <div className={css.bar}>
        <span className={css.note}>{bot ? `Can answer as @${account}, when you click.` : `Cannot answer: there is no token of @${account}.`}</span>
        {!open && <Button variant="outline" size="sm" disabled={busy || working} onClick={() => { setOpen(true) }} aria-label={`${bot ? 'Replace token' : 'Add token'}: ${name}`}>{bot ? 'Replace token' : 'Add token'}</Button>}
        {bot && !open && <Button variant="outline" size="sm" disabled={busy || working} onClick={() => { void send({ action: 'forget', key }) }} aria-label={`Remove token: ${name}`}>Remove token</Button>}
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {open && (
        window.isSecureContext
          ? (
            <form className={css.dialog} onSubmit={(event: FormEvent) => { event.preventDefault(); void send({ action: 'token', key, token }) }}>
              <p className={css.note}>
                Sign in to {repository.host} as @{account} and make {SCOPES[repository.forge] ?? 'a token'}. The account must be separate from yours, and may not manage the repository.
                bundsh keeps the token in the file with your other keys, as plain text that only you can read. A session with a shell runs as you, so it could read it too. A run of the inbox cannot.
              </p>
              <div className={css.bar}>
                <Input className={css.address ?? ''} type="password" autoComplete="off" aria-label={`Token of @${account}`} value={token} onChange={(event) => { setToken(event.target.value) }} />
                <Button variant="primary" type="submit" size="sm" disabled={working || !token.trim()}>{working ? 'Checking…' : 'Check and save'}</Button>
                <Button variant="outline" size="sm" onClick={() => { setOpen(false); setToken(''); setError(undefined) }}>Cancel</Button>
              </div>
            </form>
          )
          : (
            <div className={css.dialog}>
              <p className={css.warning} role="note">This page came over a connection without encryption, where others could read a token. Open bundsh over HTTPS or on the computer it runs on.</p>
              <div className={css.bar}>
                <Button variant="outline" size="sm" onClick={() => { setOpen(false); setToken(''); setError(undefined) }}>Close</Button>
              </div>
            </div>
          )
      )}
    </>
  )
}

/** What was sent about a run. Only an address can be opened. */
export function SentFacts({ run }: { run: Run }): ReactNode {
  const facts = ([['Answer', run.reply], ['Draft', run.draft]] as const).flatMap(([name, where]) => where === null ? [] : [{ name, where }])
  if (facts.length === 0) return null
  return (
    <p className={css.facts}>
      {facts.map(({ name, where }, index) => (
        <span key={name}>
          {index > 0 && ' · '}
          {/^https:\/\//u.test(where) ? <a href={where} target="_blank" rel="noopener noreferrer">{name} sent</a>
            : where === 'unknown' ? `${name}: it is not clear whether it arrived`
              : where.startsWith('branch ') ? `${name} not opened, but its ${where} is on the host` : `${name} sent`}
        </span>
      ))}
    </p>
  )
}

export const canSend = (where: string | null): boolean => where === null || where === 'unknown'

export function SendDialog({ run, kind, onClose, onSent }: { run: Run; kind: 'reply' | 'draft'; onClose: () => void; onSent: () => void }): ReactNode {
  const [letter, setLetter] = useState<Letter>()
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [dead, setDead] = useState(false)
  useEffect(() => {
    let gone = false
    setDead(false)
    post<Letter>(SEND_ROUTE, { action: kind, run: run.id } satisfies SendChange).then(
      (answer) => { if (!gone) { setLetter(answer); setTitle(answer.title); setText(answer.text) } },
      (failure: unknown) => { if (!gone) setError(messageOf(failure)) },
    )
    return () => { gone = true }
  }, [run.id, kind])
  const send = async (): Promise<void> => {
    if (!letter) return
    setBusy(true)
    setError(undefined)
    try {
      await post<Sent>(SEND_ROUTE, { action: 'send', prepared: letter.prepared, title, text } satisfies SendChange)
      onSent()
      onClose()
    } catch (failure) {
      setError(messageOf(failure))
      if (failure instanceof ApiError && !failure.retryable) setDead(true)
      onSent()
      setBusy(false)
    }
  }
  const draft = letter?.draft
  return (
    <Modal
      open onClose={onClose} title={kind === 'draft' ? 'Open a draft' : 'Answer'} closeLabel="Close" contentClassName={css.scroll as string}
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant="primary" disabled={busy || dead || !letter || (draft ? !title.trim() : !text.trim())} onClick={() => { void send() }}>{busy ? 'Sending…' : `Send as @${letter?.account ?? ''}`}</Button></>}
    >
      <div className={css.dialog}>
        {error && <p role="alert" className={css.error}>{error}</p>}
        {!letter && !error && <p className={css.note}>{kind === 'draft' ? 'Comparing with the host…' : 'Reading…'}</p>}
        {letter && (
          <>
            <p className={css.warning} role="note">
              The agent wrote this after it read text by {run.writer}. Read all of it: everyone who can see {letter.what} on {letter.host} will see it.
              {' '}Other bots there may take a line as an order, such as <code>@dependabot merge</code>, and this account may write. Nothing here can recognize all of those.
              {draft && ' CI of the repository may run the code of the new branch at once, with its secrets.'}
            </p>
            {letter.again && <p className={css.error}>Something was sent before, and no answer came. Look at the host first, or it may be there twice.</p>}
            {draft && draft.ahead > 0 && <p className={css.warning} role="note">The run started from a commit with {draft.ahead} {draft.ahead === 1 ? 'commit' : 'commits'} that {draft.target} does not have. The draft will show {draft.ahead === 1 ? 'it' : 'them'} too.</p>}
            {draft && <p>A new branch {draft.branch} with one commit, and a draft that asks to put it into {draft.target}. It changes {draft.files.length === 1 ? '1 file' : `${draft.files.length} files`}. Every changed line is shown here: {draft.files.map(({ path }) => path).join(', ')}. Nobody else's branch is changed, and nothing is merged.</p>}
            {/* Before the fields, so that nobody writes a title without passing the changes. */}
            {draft?.files.map(({ path, isNew, diff }) => (
              <div key={path} className={css.dialog}>
                <span className={css.name}>{path}{isNew && ' (new)'}</span>
                <pre className={`${css.exact} ${css.diff}`} tabIndex={0} aria-label={`Changes in ${path}`}>{diff}</pre>
              </div>
            ))}
            {draft && <label className={css.dialog}>Title, also of the commit<Input aria-label="Title of the draft" value={title} onChange={(event) => { setTitle(event.target.value) }} /></label>}
            <label className={css.dialog}>
              {draft ? 'Description' : `Comment on ${letter.what}`}
              <textarea className={css.write} aria-label={draft ? 'Description of the draft' : 'Text of the answer'} rows={8} value={text} onChange={(event) => { setText(event.target.value) }} />
            </label>
          </>
        )}
      </div>
    </Modal>
  )
}
