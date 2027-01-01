/** The fields of a note, on the page and below an answer. */
import { useId, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { LIMITS, spellOut, TYPES, type Note, type NoteType } from '../shared.ts'
import { messageOf } from './api.ts'
import { hostText } from './host-text.ts'
import { typeKey, type Say } from './locales.ts'
import css from './Memory.module.css'

export interface Words { readonly description: string; readonly type: NoteType; readonly text: string }

export function NoteForm({ note, t, save, cancel }: { note?: Note | undefined; t: Say; save: (words: Words) => Promise<void>; cancel: () => void }) {
  const id = useId()
  const [words, setWords] = useState<Words>({ description: note?.description ?? '', type: note?.type ?? 'feedback', text: note?.text ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    if (busy || !words.description.trim()) return
    setBusy(true)
    setError('')
    save(words).catch((cause: unknown) => {
      setError(t('notSaved', { reason: hostText(messageOf(cause), t) }))
      setBusy(false)
    })
  }
  return (
    <form className={css.form} aria-label={note ? t('editNamed', { note: spellOut(note.description) }) : t('add')} onSubmit={submit}>
      <label className={css.label} htmlFor={`${id}-description`}>{t('description')}</label>
      <input id={`${id}-description`} className={css.input} autoFocus required maxLength={LIMITS.description} value={words.description} aria-describedby={`${id}-hint`}
        onChange={({ currentTarget: { value } }) => { setWords({ ...words, description: value }) }} />
      <p id={`${id}-hint`} className={css.hint}>{t('descriptionHint')}</p>
      <label className={css.label} htmlFor={`${id}-text`}>{t('text')}</label>
      <textarea id={`${id}-text`} className={css.input} rows={4} maxLength={LIMITS.text} value={words.text}
        onChange={({ currentTarget: { value } }) => { setWords({ ...words, text: value }) }} />
      <label className={css.label} htmlFor={`${id}-type`}>{t('type')}</label>
      <select id={`${id}-type`} className={css.input} value={words.type} onChange={({ currentTarget: { value } }) => { setWords({ ...words, type: value as NoteType }) }}>
        {TYPES.map(type => <option key={type} value={type}>{t(typeKey(type))}</option>)}
      </select>
      <div className={css.actions}>
        <Button type="submit" variant="primary" size="sm" disabled={busy || !words.description.trim()}>{t('save')}</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={cancel}>{t('cancel')}</Button>
      </div>
      <p className={css.error} role="alert">{error}</p>
    </form>
  )
}
