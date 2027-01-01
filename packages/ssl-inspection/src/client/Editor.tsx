/** The form for a request, whether it waits or is sent again, and for an answer. */
import { useEffect, useState, type ReactNode } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Edit, Paused } from '../shared.ts'
import { draftOf, editOf, targetOf, type Draft } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'

/** What the user typed, by form. It outlives a look at another tab. */
export type Drafts = Map<string, Draft>
type Translate = (key: Key, params?: Record<string, string | number>) => string
interface EditorProps { drafts: Drafts; name: string; error: string | undefined; buttons: (edit: () => Edit) => ReactNode; tr: Translate }

function Form({ paused, drafts, name: own, error, buttons, tr }: EditorProps & { paused: Paused }) {
  // Each form is an editor of its own, so a later answer of the engine does not undo what the user typed.
  const [draft, keep] = useState(() => drafts.get(own) ?? draftOf(paused))
  const setDraft = (next: Draft): void => {
    drafts.set(own, next)
    keep(next)
  }
  const { headers } = draft
  const isAnswer = paused.kind === 'answer'
  const change = (key: number, next: { name?: string; value?: string }): void => {
    setDraft({ ...draft, headers: headers.map(header => header.key === key ? { ...header, ...next } : header) })
  }
  return (
    <div className={css.inside}>
      {isAnswer
        ? (
            <>
              <p className={css.url}><strong>{paused.method}</strong> {paused.protocol}://{targetOf(paused)}{paused.path}</p>
              <label className={css.bar}>{tr('statusLabel')}<Input className={css.method!} value={draft.status} inputMode="numeric" spellCheck={false} onChange={(event) => { setDraft({ ...draft, status: event.target.value }) }} /></label>
            </>
          )
        : (
            <>
              <p className={css.url}><strong>{paused.protocol}://{targetOf(paused)}</strong></p>
              <div className={css.bar}>
                <Input className={css.method!} value={draft.method} aria-label={tr('methodAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, method: event.target.value }) }} />
                <Input className={css.grow!} value={draft.path} aria-label={tr('pathAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, path: event.target.value }) }} />
              </div>
            </>
          )}
      <section>
        <h3>{tr('headersTitle')}</h3>
        <div className={css.headers}>
          {headers.map(({ key, name, value }) => (
            <div key={key}>
              <Input value={name} aria-label={tr('headerNameAria')} spellCheck={false} onChange={(event) => { change(key, { name: event.target.value }) }} />
              <Input value={value} aria-label={name === '' ? tr('headerValueUnnamed') : tr('headerValueAria', { name })} spellCheck={false} onChange={(event) => { change(key, { value: event.target.value }) }} />
              <Button size="sm" aria-label={name === '' ? tr('removeUnnamed') : tr('removeAria', { name })} onClick={() => { setDraft({ ...draft, headers: headers.filter(header => header.key !== key) }) }}>{tr('remove')}</Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => { setDraft({ ...draft, headers: [...headers, { key: Math.max(-1, ...headers.map(({ key }) => key)) + 1_000, name: '', value: '' }] }) }}>{tr('addHeader')}</Button>
      </section>
      <section>
        <h3>{tr('bodyTitle')}</h3>
        {paused.body.text === undefined && paused.body.bytes > 0
          ? <p>{tr('bytesNotText', { bytes: paused.body.bytes.toLocaleString() })}</p>
          : <textarea className={css.text} rows={8} value={draft.body} readOnly={!paused.editable} aria-label={tr('bodyAria')} spellCheck={false} onChange={(event) => { setDraft({ ...draft, body: event.target.value }) }} />}
        {!paused.editable && <p>{tr(isAnswer ? 'answerLocked' : 'bodyLocked')}</p>}
      </section>
      <p>{tr(isAnswer ? 'answerMasked' : 'maskedNote')}</p>
      {isAnswer && <p>{tr('answerDrop')}</p>}
      {/* Here, because the top of the page can be out of sight. */}
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      <div className={css.bar}>{buttons(() => editOf(draft, paused))}</div>
    </div>
  )
}

/** Gets the request once, because it does not change. The parent gives it a `key`, one for each `name`. */
export function Editor({ url, ...rest }: EditorProps & { url: string }) {
  const [paused, setPaused] = useState<Paused | undefined>(undefined)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  useEffect(() => {
    const stop = new AbortController()
    fetch(url, { credentials: 'same-origin', signal: stop.signal })
      .then(async (response) => {
        const body = await response.json() as Paused & { error?: string }
        if (!response.ok) throw new Error(body.error)
        setPaused(body)
      })
      .catch((reason: unknown) => { if (!stop.signal.aborted) setProblem(reason instanceof Error ? reason.message : String(reason)) })
    return () => { stop.abort() }
  }, [url])
  return paused ? <Form paused={paused} {...rest} /> : <p className={css.inside}>{problem ?? rest.tr('loading')}</p>
}
