/** One note with what the user can do with it, on the page and below an answer. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { spellOut, type Note } from '../shared.ts'
import { messageOf, send } from './api.ts'
import { authorKey, typeKey, type Say } from './locales.ts'
import { NoteForm } from './NoteForm.tsx'
import css from './Memory.module.css'

export function NoteView({ note, t, deleted }: { note: Note; t: Say; deleted?: () => void }) {
  const [mode, setMode] = useState<'show' | 'edit' | 'delete'>('show')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { key, name, version, description } = note
  const remove = async (): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await send({ action: 'delete', key, name, version })
      deleted?.()
    } catch (cause) {
      setError(t('notDeleted', { reason: messageOf(cause) }))
      setBusy(false)
      setMode('show')
    }
  }
  if (mode === 'edit') {
    return <NoteForm note={note} t={t} cancel={() => { setMode('show') }}
      save={async (words) => { await send({ action: 'edit', key, name, version, ...words }); setMode('show') }} />
  }
  return (
    <div className={css.note}>
      <p className={css.description}>{spellOut(description)}</p>
      {note.text !== '' && <pre className={css.body}>{spellOut(note.text)}</pre>}
      <p className={css.hint}>{[t(typeKey(note.type)), t(authorKey(note.by)), new Date(note.updated).toLocaleString(), name].join(' · ')}</p>
      <div className={css.actions}>
        {mode === 'delete'
          ? <>
              <span className={css.question}>{t('deleteQuestion')}</span>
              {/* First, so that a double click deletes nothing. */}
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setMode('show') }}>{t('keep')}</Button>
              <Button variant="outline" size="sm" disabled={busy} aria-label={t('deleteNowNamed', { note: description })} onClick={() => { void remove() }}>{t('deleteNow')}</Button>
            </>
          : <>
              <Button variant="ghost" size="sm" aria-label={t('editNamed', { note: description })} onClick={() => { setMode('edit') }}>{t('edit')}</Button>
              <Button variant="ghost" size="sm" aria-label={t('deleteNamed', { note: description })} onClick={() => { setMode('delete') }}>{t('delete')}</Button>
            </>}
      </div>
      <p className={css.error} role="alert">{error}</p>
    </div>
  )
}
