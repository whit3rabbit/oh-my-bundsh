/** Settings > Memory: all notes, for all projects or for one. */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { GLOBAL, spellOut, type Change, type Overview } from '../shared.ts'
import { messageOf, onChanged, read, send } from './api.ts'
import { hostText } from './host-text.ts'
import { say, type Say } from './locales.ts'
import { NoteForm } from './NoteForm.tsx'
import { NoteView } from './NoteView.tsx'
import css from './Memory.module.css'

export interface PageInjected { readonly t?: Say; readonly locale?: () => string | undefined }

const partsOf = (path: string): string[] => path.split(/[/\\]/u).filter(Boolean)
const nameOf = (path: string): string => partsOf(path).at(-1) ?? path
const shortPath = (path: string): string => partsOf(path).slice(-2).join('/')

export function MemoryPage({ t = say, locale }: Partial<PropsRuntime<'settings.section'>> & PageInjected) {
  const id = useId()
  const [key, setKey] = useState<string>(GLOBAL)
  const [view, setView] = useState<Overview & { readonly key: string } | null>(null)
  const [filter, setFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  /** An answer about the scope that was chosen before must not replace the newer one. */
  const wanted = useRef(key)

  const load = useCallback(async (): Promise<void> => {
    const asked = wanted.current
    try {
      const found = await read(asked)
      if (wanted.current === asked) {
        setView({ ...found, key: asked })
        setError('')
      }
    } catch (cause) {
      if (wanted.current === asked) setError(hostText(messageOf(cause), t))
    }
  }, [t])
  useEffect(() => {
    wanted.current = key
    void load()
  }, [key, load])
  useEffect(() => {
    // The agent may have saved something while another window was in front.
    const again = (): void => { if (document.visibilityState !== 'hidden') void load() }
    const stop = onChanged(again)
    document.addEventListener('visibilitychange', again)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', again)
    }
  }, [load])

  const change = async (what: Change, said = ''): Promise<void> => {
    setBusy(true)
    setError('')
    setDone('')
    try {
      await send(what)
      setDone(said)
    } catch (cause) {
      setError(t('notSaved', { reason: hostText(messageOf(cause), t) }))
    } finally {
      setBusy(false)
    }
  }
  const choose = (next: string): void => {
    setKey(next)
    setFilter('')
    setAdding(false)
    setClearing(false)
    setError('')
    setDone('')
  }

  const project = view?.projects.find(candidate => candidate.key === key)
  const nameCounts = new Map<string, number>()
  for (const { path } of view?.projects ?? []) {
    const base = nameOf(path)
    nameCounts.set(base, (nameCounts.get(base) ?? 0) + 1)
  }
  const folderLabel = t('folder')
  // Until the first answer about another scope, no note of the last one may be shown, or cleared.
  const notes = view?.key === key ? view.notes : undefined
  const wantedWords = filter.trim().toLowerCase()
  const shown = notes?.filter(({ name, description, text }) => `${name}\n${description}\n${text}`.toLowerCase().includes(wantedWords)) ?? []
  return (
    <div className={css.section}>
      <h2 className={css.title}>{t('title')}</h2>
      <p className={css.intro}>{t('intro')}</p>
      {view !== null && <p className={css.hint}>{folderLabel}{/[：:]$/u.test(folderLabel) ? '' : ' '}<code>{view.folder}</code></p>}
      {view !== null && <div className={css.line}>
        <div className={css.words}>
          <span className={css.label}>{t('background')}</span>
          <span id={`${id}-background`} className={css.hint}>{t('backgroundHint')}</span>
        </div>
        <Switch label={t('background')} describedBy={`${id}-background`} checked={view.background} disabled={busy} onChange={(on) => { void change({ action: 'background', on }) }} />
      </div>}
      <div className={css.field}>
        <label className={css.label} htmlFor={`${id}-scope`}>{t('scope')}</label>
        <select id={`${id}-scope`} className={css.input} value={key} onChange={({ currentTarget: { value } }) => { choose(value) }}>
          <option value={GLOBAL}>{t('scopeCount', { scope: t('scopeAll'), count: view?.global ?? 0 })}</option>
          {view?.projects.map(({ key: other, path, notes: count }) => {
            const base = nameOf(path)
            const scope = (nameCounts.get(base) ?? 0) > 1 ? shortPath(path) : base
            return <option key={other} value={other}>{t('scopeCount', { scope, count })}</option>
          })}
        </select>
      </div>
      {project !== undefined && <>
        <p className={css.path}>{project.path}</p>
        <div className={css.line}>
          <div className={css.words}>
            <span className={css.label}>{t('useHere')}</span>
            <span id={`${id}-here`} className={css.hint}>{t('useHereHint')}</span>
          </div>
          <Switch label={t('useHere')} describedBy={`${id}-here`} checked={!project.off} disabled={busy} onChange={(on) => { void change({ action: 'project', key, on }) }} />
        </div>
      </>}
      <p className={css.error} role="alert">{error}</p>
      <div className={css.status} role="status">{done !== '' && <p className={css.hint}>{done}</p>}</div>
      {notes !== undefined && <>
        {adding
          ? <div className={css.card}><NoteForm t={t} cancel={() => { setAdding(false) }} save={async (words) => { await send({ action: 'add', key, ...words }); setAdding(false); setDone(t('added')) }} /></div>
          : <div className={css.actions}>
              <Button variant="primary" size="sm" onClick={() => { setDone(''); setClearing(false); setAdding(true) }}>{t('add')}</Button>
              {notes.length > 0 && (clearing
                ? <>
                    <span className={css.question}>{notes.length === 1 ? t('clearQuestionOne') : t('clearQuestion', { count: notes.length })}</span>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setClearing(false) }}>{t('keep')}</Button>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => { void change({ action: 'clear', key }, t('cleared')).finally(() => { setClearing(false) }) }}>{notes.length === 1 ? t('deleteNow') : t('clearNow')}</Button>
                  </>
                : <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setClearing(true) }}>{t('clear')}</Button>)}
            </div>}
        {notes.length > 5 && <input type="search" className={css.input} aria-label={t('filter')} placeholder={t('filter')} value={filter} onChange={({ currentTarget: { value } }) => { setFilter(value) }} />}
        {notes.length === 0 && <p className={css.hint}>{t('none')}</p>}
        {notes.length > 0 && shown.length === 0 && <p className={css.hint}>{t('noMatch')}</p>}
        <ul className={css.list}>
          {shown.map(note => <li key={note.name} className={css.card}><NoteView note={note} t={t} {...locale && { locale }} deleted={() => { setDone(t('deleted', { note: spellOut(note.description) })) }} /></li>)}
        </ul>
        {view !== null && view.broken.length > 0 && <div className={css.field}>
          <h3 className={css.label}>{t('broken')}</h3>
          <ul className={css.list}>{view.broken.map(({ file, problem }) => <li key={file} className={css.hint}><code>{file}</code> {hostText(problem, t)}</li>)}</ul>
        </div>}
      </>}
    </div>
  )
}
