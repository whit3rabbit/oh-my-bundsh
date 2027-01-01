/** One note with what the user can do with it, on the page and below an answer. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { spellOut, type Note } from '../shared.ts'
import { messageOf, send } from './api.ts'
import { hostText } from './host-text.ts'
import { authorKey, typeKey, type Say } from './locales.ts'
import { NoteForm } from './NoteForm.tsx'
import css from './Memory.module.css'

type Mode = { readonly kind: 'show' } | { readonly kind: 'edit' | 'delete'; readonly version: string }

export function NoteView({ note, t, locale, deleted }: { note: Note; t: Say; locale?: () => string | undefined; deleted?: () => void }) {
  const [mode, setMode] = useState<Mode>({ kind: 'show' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { key, name, description } = note
  const shown = spellOut(description)
  const remove = async (): Promise<void> => {
    if (mode.kind !== 'delete') return
    setBusy(true)
    setError('')
    try {
      await send({ action: 'delete', key, name, version: mode.version })
      deleted?.()
    } catch (cause) {
      setError(t('notDeleted', { reason: hostText(messageOf(cause), t) }))
      setBusy(false)
      setMode({ kind: 'show' })
    }
  }
  if (mode.kind === 'edit') {
    const version = mode.version
    return <NoteForm note={note} t={t} cancel={() => { setMode({ kind: 'show' }) }}
      save={async (words) => { await send({ action: 'edit', key, name, version, ...words }); setMode({ kind: 'show' }) }} />
  }
  return (
    <div className={css.note}>
      <p className={css.description}>{shown}</p>
      {note.text !== '' && <pre className={css.body}>{spellOut(note.text)}</pre>}
      <p className={css.hint}>{[t(typeKey(note.type)), t(authorKey(note.by)), new Date(note.updated).toLocaleString(locale?.()), name].join(' · ')}</p>
      <div className={css.actions}>
        {mode.kind === 'delete'
          ? <>
              <span className={css.question}>{t('deleteQuestion')}</span>
              {/* First, so that a double click deletes nothing. */}
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setMode({ kind: 'show' }) }}>{t('keep')}</Button>
              <Button variant="outline" size="sm" disabled={busy} aria-label={t('deleteNowNamed', { note: shown })} onClick={() => { void remove() }}>{t('deleteNow')}</Button>
            </>
          : <>
              <Button variant="ghost" size="sm" aria-label={t('editNamed', { note: shown })} onClick={() => { setMode({ kind: 'edit', version: note.version }) }}>{t('edit')}</Button>
              <Button variant="ghost" size="sm" aria-label={t('deleteNamed', { note: shown })} onClick={() => { setMode({ kind: 'delete', version: note.version }) }}>{t('delete')}</Button>
            </>}
      </div>
      <p className={css.error} role="alert">{error}</p>
    </div>
  )
}
