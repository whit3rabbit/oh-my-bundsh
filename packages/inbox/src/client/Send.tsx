/** The token of the separate account, and what is sent with it: an answer or a draft, after the user saw all of it. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SEND_ROUTE, type Letter, type Run, type SendChange, type Sent, type Source } from '../shared.ts'
import { ApiError, messageOf, post } from './api.ts'
import type { Key, Tr } from './locales.ts'
import css from './InboxPage.module.css'

const SCOPE_KEYS: Record<string, Key> = {
  github: 'scopeGithub',
  gitlab: 'scopeGitlab',
  gitea: 'scopeGitea',
}

export function Token({ source: { key, repository, account, bot }, busy, onChanged, tr }: { source: Source; busy: boolean; onChanged: () => void; tr: Tr }): ReactNode {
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
  const tokenAction = bot ? tr('replaceToken') : tr('addToken')
  return (
    <>
      <div className={css.bar}>
        <span className={css.note}>{bot ? tr('canAnswer', { account }) : tr('cannotAnswer', { account })}</span>
        {!open && <Button variant="outline" size="sm" disabled={busy || working} onClick={() => { setOpen(true) }} aria-label={tr('tokenButtonAria', { action: tokenAction, name })}>{tokenAction}</Button>}
        {bot && !open && <Button variant="outline" size="sm" disabled={busy || working} onClick={() => { void send({ action: 'forget', key }) }} aria-label={tr('removeTokenAria', { name })}>{tr('removeToken')}</Button>}
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {open && (
        window.isSecureContext
          ? (
            <form className={css.dialog} onSubmit={(event: FormEvent) => { event.preventDefault(); void send({ action: 'token', key, token }) }}>
              <p className={css.note}>
                {tr('tokenIntro', { host: repository.host, account, scope: tr(SCOPE_KEYS[repository.forge] ?? 'scopeFallback') })}{' '}
                {tr('tokenNote')}
              </p>
              <div className={css.bar}>
                <Input className={css.address ?? ''} type="password" autoComplete="off" aria-label={tr('tokenInputAria', { account })} value={token} onChange={(event) => { setToken(event.target.value) }} />
                <Button variant="primary" type="submit" size="sm" disabled={working || !token.trim()}>{working ? tr('checking') : tr('checkAndSave')}</Button>
                <Button variant="outline" size="sm" onClick={() => { setOpen(false); setToken(''); setError(undefined) }}>{tr('cancel')}</Button>
              </div>
            </form>
          )
          : (
            <div className={css.dialog}>
              <p className={css.warning} role="note">{tr('insecureWarning')}</p>
              <div className={css.bar}>
                <Button variant="outline" size="sm" onClick={() => { setOpen(false); setToken(''); setError(undefined) }}>{tr('close')}</Button>
              </div>
            </div>
          )
      )}
    </>
  )
}

/** What was sent about a run. Only an address can be opened. */
export function SentFacts({ run, tr }: { run: Run; tr: Tr }): ReactNode {
  const facts = ([['factAnswer', run.reply], ['factDraft', run.draft]] as const).flatMap(([key, where]) => where === null ? [] : [{ key, where }])
  if (facts.length === 0) return null
  return (
    <p className={css.facts}>
      {facts.map(({ key, where }, index) => (
        <span key={key}>
          {index > 0 && ' · '}
          {/^https:\/\//u.test(where) ? <a href={where} target="_blank" rel="noopener noreferrer">{tr('sentLink', { name: tr(key) })}</a>
            : where === 'unknown' ? tr('sentUnknown', { name: tr(key) })
              : where.startsWith('branch ') ? tr('sentBranch', { name: tr(key), where }) : tr('sentLink', { name: tr(key) })}
        </span>
      ))}
    </p>
  )
}

export const canSend = (where: string | null): boolean => where === null || where === 'unknown'

export function SendDialog({ run, kind, onClose, onSent, tr }: { run: Run; kind: 'reply' | 'draft'; onClose: () => void; onSent: () => void; tr: Tr }): ReactNode {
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
      open onClose={onClose} title={kind === 'draft' ? tr('draftTitle') : tr('replyTitle')} closeLabel={tr('close')} contentClassName={css.scroll as string}
      footer={<><Button variant="outline" onClick={onClose}>{tr('close')}</Button><Button variant="primary" disabled={busy || dead || !letter || (draft ? !title.trim() : !text.trim())} onClick={() => { void send() }}>{busy ? tr('sending') : tr('sendAs', { account: letter?.account ?? '' })}</Button></>}
    >
      <div className={css.dialog}>
        {error && <p role="alert" className={css.error}>{error}</p>}
        {!letter && !error && <p className={css.note}>{kind === 'draft' ? tr('comparing') : tr('reading')}</p>}
        {letter && (
          <>
            <p className={css.warning} role="note">
              {tr('sendWarning1', { writer: run.writer, what: letter.what, host: letter.host })}
              {tr('sendWarning2')}<code>@dependabot merge</code>{tr('sendWarning3')}
              {draft && tr('sendWarningCI')}
            </p>
            {letter.again && <p className={css.error}>{tr('sentBefore')}</p>}
            {draft && draft.ahead > 0 && <p className={css.warning} role="note">{tr('draftAhead', { commits: `${draft.ahead} ${draft.ahead === 1 ? 'commit' : 'commits'}`, target: draft.target, pronoun: draft.ahead === 1 ? 'it' : 'them' })}</p>}
            {draft && <p>{tr('draftSummary', { branch: draft.branch, target: draft.target, files: draft.files.length === 1 ? '1 file' : `${draft.files.length} files`, paths: draft.files.map(({ path }) => path).join(', ') })}</p>}
            {/* Before the fields, so that nobody writes a title without passing the changes. */}
            {draft?.files.map(({ path, isNew, diff }) => (
              <div key={path} className={css.dialog}>
                <span className={css.name}>{path}{isNew && tr('fileNew')}</span>
                <pre className={`${css.exact} ${css.diff}`} tabIndex={0} aria-label={tr('diffAria', { path })}>{diff}</pre>
              </div>
            ))}
            {draft && <label className={css.dialog}>{tr('titleLabel')}<Input aria-label={tr('titleAria')} value={title} onChange={(event) => { setTitle(event.target.value) }} /></label>}
            <label className={css.dialog}>
              {draft ? tr('description') : tr('commentOn', { what: letter.what })}
              <textarea className={css.write} aria-label={draft ? tr('descriptionAria') : tr('answerTextAria')} rows={8} value={text} onChange={(event) => { setText(event.target.value) }} />
            </label>
          </>
        )}
      </div>
    </Modal>
  )
}
