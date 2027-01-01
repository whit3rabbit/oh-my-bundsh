/** What a turn left in memory, below its answer. The agent saves without a question, so this is where the user sees it. */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { GLOBAL, spellOut, type Note } from '../shared.ts'
import type { Saved } from './api.ts'
import { say, type Say } from './locales.ts'
import { NoteView } from './NoteView.tsx'
import css from './Memory.module.css'

export interface SavedInjected { readonly saved: Saved; readonly t?: Say; readonly locale?: () => string | undefined }

export function SavedTail({ turn, saved, t, locale }: Pick<PropsRuntime<'conversation.chat.turnTail'>, 'turn'> & SavedInjected) {
  return turn.end === undefined ? null : <Tail turn={turn.turn} saved={saved} t={t ?? say} {...locale && { locale }} />
}

function Tail({ turn, saved, t, locale }: { turn: number; saved: Saved; t: Say; locale?: () => string | undefined }) {
  const notes = useSyncExternalStore(saved.subscribe, saved.current).filter(note => note.turn === turn)
  const [deleted, setDeleted] = useState<{ text: string; n: number } | null>(null)
  const line = useRef<HTMLParagraphElement>(null)
  // The button that had the keyboard is gone. This line says what became of it.
  useEffect(() => { if (deleted !== null) line.current?.focus({ preventScroll: true }) }, [deleted])
  const news = notes.filter(note => saved.isNew(note)).map(note => t('saved', { note: spellOut(note.description), scope: scopeOf(note, t) })).join('\n')
  return (
    <>
      {/* Always there, because a screen reader ignores one that comes with its text. */}
      <span className={css.hidden} role="status">{news}</span>
      {(notes.length > 0 || deleted !== null) && <div className={css.tail}>
        {notes.map(note => <Row key={`${note.key} ${note.name}`} note={note} t={t} {...locale && { locale }} deleted={() => { setDeleted(previous => ({ text: spellOut(note.description), n: (previous?.n ?? 0) + 1 })) }} />)}
        {deleted !== null && <p ref={line} tabIndex={-1} className={css.gone}>{t('deleted', { note: deleted.text })}</p>}
      </div>}
    </>
  )
}

const scopeOf = ({ key }: Note, t: Say): string => key === GLOBAL ? t('scopeAll') : t('scopeProject')

function Row({ note, t, locale, deleted }: { note: Note; t: Say; locale?: () => string | undefined; deleted: () => void }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" className={css.toggle} aria-expanded={open} aria-controls={id} onClick={() => { setOpen(!open) }}>
        {t('saved', { note: spellOut(note.description), scope: scopeOf(note, t) })}
      </button>
      <div id={id} className={css.card} hidden={!open}>{open && <NoteView note={note} t={t} {...locale && { locale }} deleted={deleted} />}</div>
    </div>
  )
}
