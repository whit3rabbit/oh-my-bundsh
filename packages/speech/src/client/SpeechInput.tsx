/** The microphone beside Send, and the row it turns into while it records, waits or has something to say. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactElement, ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Button, IconCloseOutlineRegular, IconMicrophoneOutlineRegular, IconStopFillRegular, StateDot, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { MAX_FILE_BYTES, MAX_FILE_SECONDS, MAX_RECORDING_SECONDS, megabytes, modelOf, MODELS } from '../shared.ts'
import { readMedia } from './audio.ts'
import { SpeechError } from './errors.ts'
import type { Key } from './locales.ts'
import { isInstalled, languages, namesIn } from './names.ts'
import { Recording } from './recording.ts'
import type { LocaleState, SpeechStore } from './store.ts'
import type { Transcriber } from './transcriber.ts'
import { Waveform } from './Waveform.tsx'
import css from './SpeechInput.module.css'

type SessionId = PropsRuntime<'conversation.input.activity'>['sessionId']

export interface SpeechInputInjected {
  readonly store: SpeechStore
  readonly locale: LocaleState
  readonly transcriber: Transcriber
  readonly t: (key: Key, params?: Record<string, string | number>) => string
  /** Attaches a file to the message. False if the message box refuses it now. */
  readonly attach: (session: SessionId, file: File) => boolean
  readonly focusInput: (session: SessionId) => void
  /** Says that files for this session can be handed over, until the returned function is called. */
  readonly receive: (session: SessionId, take: (file: File) => void) => () => void
}

/** A longer text would hide the rest of the message, so it is attached as a file. */
export const MAX_INSERTED = 4_000

type View =
  | { readonly phase: 'idle' }
  /** The language has no model yet. The file waits for it. */
  | { readonly phase: 'model'; readonly file?: File }
  | { readonly phase: 'asking' }
  | { readonly phase: 'recording'; readonly recording: Recording }
  | { readonly phase: 'working'; readonly file?: string; readonly done?: number }
  | { readonly phase: 'message'; readonly text: string; readonly pending?: string }

/** One recording or file, from the click until its text is there. */
interface Job { readonly abort: AbortController; readonly span: TokenSpan; recording?: Recording; timer?: ReturnType<typeof setTimeout> }

/** So that the next sentence, or what the user types, does not stick to this one. Chinese and Japanese have no spaces. */
export function withSpace(text: string): string {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}。！？、，…]$/u.test(text) ? text : `${text} `
}

export function SpeechInput({ sessionId, inputActions, locked, onActiveChange, store, locale, transcriber, attach, focusInput, receive, t }: PropsRuntime<'conversation.input.activity'> & SpeechInputInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const active = useSyncExternalStore(useCallback(listener => locale.subscribe(listener), [locale]), () => locale.getSnapshot().active)
  const nameOf = useMemo(() => namesIn(active), [active])
  const [view, setView] = useState<View>({ phase: 'idle' })
  /** What was chosen here counts even if the settings cannot be written. */
  const [spoken, setSpoken] = useState<string>()
  const language = spoken ?? snapshot.language
  const latest = useRef(language)
  latest.current = language
  const job = useRef<Job>(undefined)
  const row = useRef<HTMLDivElement>(null)
  const open = view.phase !== 'idle'

  useEffect(() => { if (store.getSnapshot().state === undefined) void store.refresh() }, [store])
  useLayoutEffect(() => {
    onActiveChange(open)
    return () => { onActiveChange(false) }
  }, [open, onActiveChange])

  /** Ends what is going on, and lets go of the microphone. */
  const release = useCallback((): void => {
    const current = job.current
    job.current = undefined
    clearTimeout(current?.timer)
    current?.abort.abort(new DOMException('Cancelled.', 'AbortError'))
    current?.recording?.dispose()
  }, [])
  const close = useCallback((): void => {
    release()
    setView({ phase: 'idle' })
  }, [release])
  // Also when another session is opened: nobody would see that the microphone is still on.
  useEffect(() => {
    setView({ phase: 'idle' })
    return release
  }, [release, sessionId])

  const explain = useCallback((error: unknown): string => {
    if (!(error instanceof SpeechError)) return t('failed', { reason: error instanceof Error ? error.message : String(error) })
    return t(`err.${error.kind}`, { size: megabytes(MAX_FILE_BYTES), minutes: MAX_FILE_SECONDS / 60 })
  }, [t])

  /** Runs one job. Whatever it says after it was cancelled is dropped. */
  const run = useCallback(async (current: Job, work: () => Promise<View>): Promise<void> => {
    let next: View
    try {
      next = await work()
    } catch (error) {
      current.recording?.dispose()
      // It was damaged, or removed in another window.
      if (error instanceof SpeechError && error.kind === 'modelMissing') void store.refresh()
      next = { phase: 'message', text: explain(error) }
    }
    if (job.current !== current) return
    if (next.phase !== 'recording') job.current = undefined
    setView(next)
  }, [explain, store])

  const recognize = useCallback(async (current: Job, samples: Float32Array<ArrayBuffer>, file?: string): Promise<View> => {
    const { signal } = current.abort
    const text = await transcriber.transcribe(samples, latest.current, {
      signal, onProgress: (done) => { if (job.current === current) setView({ phase: 'working', done, ...file !== undefined && { file } }) },
    })
    signal.throwIfAborted()
    if (text === '') throw new SpeechError('empty')
    if (text.length > MAX_INSERTED) {
      const name = `${file?.replace(/\.[^.]*$/u, '') || 'speech'}.txt`
      if (attach(sessionId, new File([text], name, { type: 'text/plain' }))) return { phase: 'idle' }
    } else if (inputActions.insertText(withSpace(text), current.span)) return { phase: 'idle' }
    return { phase: 'message', text: t('changed'), pending: text }
  }, [attach, inputActions, sessionId, t, transcriber])

  const begin = useCallback((): Job => {
    release()
    return job.current = { abort: new AbortController(), span: inputActions.captureInsertion() }
  }, [inputActions, release])

  /** Whether the spoken language can be recognized. If not, the row offers its model. */
  const ready = useCallback(async (current: Job, file?: File): Promise<View | undefined> => {
    if (store.getSnapshot().state === undefined) await store.refresh()
    const now = store.getSnapshot()
    if (now.state === undefined) throw new Error(t('loadError'))
    current.abort.signal.throwIfAborted()
    return isInstalled(now, latest.current) ? undefined : { phase: 'model', ...file !== undefined && { file } }
  }, [store, t])

  const finish = useCallback((): void => {
    const current = job.current
    const recording = current?.recording
    if (current === undefined || recording === undefined) return
    delete current.recording
    clearTimeout(current.timer)
    setView({ phase: 'working' })
    void run(current, async () => recognize(current, await recording.stop()))
  }, [recognize, run])

  const record = useCallback((): void => {
    if (locked) return
    const current = begin()
    void run(current, async () => {
      const missing = await ready(current)
      if (missing !== undefined) return missing
      const recording = current.recording = new Recording()
      setView({ phase: 'asking' })
      await recording.start((error) => {
        if (job.current !== current || current.recording === undefined) return
        release()
        setView({ phase: 'message', text: explain(error) })
      })
      if (job.current === current) current.timer = setTimeout(finish, MAX_RECORDING_SECONDS * 1000)
      return { phase: 'recording', recording }
    })
  }, [begin, explain, finish, locked, ready, release, run])

  const readFile = useCallback((file: File): void => {
    const current = begin()
    setView({ phase: 'working', file: file.name })
    void run(current, async () => await ready(current, file) ?? recognize(current, await readMedia(file, current.abort.signal), file.name))
  }, [begin, ready, recognize, run])
  useEffect(() => receive(sessionId, readFile), [receive, readFile, sessionId])

  const waiting = view.phase === 'model' ? view : undefined
  const installed = isInstalled(snapshot, language)
  useEffect(() => {
    if (waiting === undefined || !installed) return
    if (waiting.file === undefined) close()
    else readFile(waiting.file)
  }, [close, installed, readFile, waiting])

  // Anywhere on the page, because a recording must be easy to stop. Then it comes before everything else that Escape does.
  const busy = view.phase === 'asking' || view.phase === 'recording' || view.phase === 'working'
  useEffect(() => {
    if (!open) return
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    document.addEventListener('keydown', escape, busy)
    return () => { document.removeEventListener('keydown', escape, busy) }
  }, [busy, close, open])

  // The button that had the keyboard may be gone. Then the next one gets it, and at the end the message box. Whoever is
  // typing meanwhile keeps it.
  const before = useRef(view.phase)
  useEffect(() => {
    if (before.current === view.phase) return
    before.current = view.phase
    const { activeElement } = document
    if (activeElement !== null && activeElement !== document.body) return
    if (view.phase === 'idle') focusInput(sessionId)
    else (row.current?.querySelector<HTMLElement>('[data-next] button') ?? row.current?.querySelector('button'))?.focus()
  }, [focusInput, sessionId, view.phase])

  if (snapshot.refused) return null
  // The message box keeps the caret, where the text will go.
  const keepFocus = (event: ReactMouseEvent): void => { event.preventDefault() }
  const named = (label: string, button: ReactElement<object>): ReactNode => <Tooltip label={label} side="top" portal>{button}</Tooltip>
  /** For screen readers, which only read what changes in an element that was there before. So it is also there while nothing happens. */
  const status = (text: string): ReactNode => <span key="status" className={css.status} role="status">{text}</span>
  if (!open) {
    return (
      <>
        {named(t('record'), (
          <span className={css.anchor}>
            <Button className={css.trigger} size="sm" disabled={locked} aria-label={t('record')} onMouseDown={keepFocus} onClick={record}><IconMicrophoneOutlineRegular size={18} /></Button>
          </span>
        ))}
        {status('')}
      </>
    )
  }

  const choose = (tag: string): void => {
    setSpoken(tag)
    store.choose(tag).catch(() => {})
  }
  const languageMenu = named(t('language'), (
    <select className={css.language} aria-label={t('language')} value={language} onChange={(event) => { choose(event.currentTarget.value) }}>
      {languages(nameOf, active).filter(tag => tag === language || isInstalled(snapshot, tag)).map(tag => <option key={tag} value={tag}>{nameOf(tag)}</option>)}
    </select>
  ))
  /** What the row says, in words. */
  const said = (): string => {
    switch (view.phase) {
      case 'working': return view.file === undefined ? t('working') : t('workingFile', { name: view.file })
      case 'model': {
        const { received, error } = store.modelFor(language) ?? {}
        if (received !== undefined) return t('downloading', { language: nameOf(language) })
        return error === undefined ? t('needed', { language: nameOf(language), size: megabytes(MODELS[modelOf(language)!]!.bytes), host: snapshot.state?.host ?? '' }) : t('downloadFailed', { reason: error })
      }
      case 'message': return view.text
      default: return t(view.phase)
    }
  }
  const message = (text: string, ongoing = false): ReactNode => (
    <span className={css.message} title={text}>{ongoing && <StateDot state="ongoing" />}<span className={css.text}>{text}</span></span>
  )

  const body = (): ReactNode => {
    switch (view.phase) {
      case 'asking': return message(said(), true)
      case 'recording': return (
        <>
          <Waveform level={levelOf(view.recording)} label={t('recording')} />
          {languageMenu}
          {named(t('stop'), <span data-next className={css.anchor}><Button type="button" className={css.round} size="sm" aria-label={t('stop')} onClick={finish}><IconStopFillRegular size={14} /></Button></span>)}
        </>
      )
      case 'working': return (
        <>
          {message(said(), true)}
          {view.done !== undefined && <progress className={css.progress} value={view.done} aria-label={t('working')} />}
        </>
      )
      case 'model': {
        const id = modelOf(language)!
        const { received } = store.modelFor(language) ?? {}
        if (received !== undefined) {
          return (
            <>
              {message(said(), true)}
              <progress className={css.progress} value={received} max={MODELS[id]!.bytes} aria-label={t('downloading', { language: nameOf(language) })} />
            </>
          )
        }
        return (
          <>
            {message(said())}
            {languageMenu}
            <span data-next className={css.anchor}><Button type="button" size="sm" onClick={() => { void store.download(id) }}>{t('download')}</Button></span>
          </>
        )
      }
      case 'message': return (
        <>
          {message(said())}
          {view.pending === undefined
            ? named(t('record'), <span data-next className={css.anchor}><Button type="button" className={css.round} size="sm" disabled={locked} aria-label={t('record')} onMouseDown={keepFocus} onClick={record}><IconMicrophoneOutlineRegular size={18} /></Button></span>)
            : <span data-next className={css.anchor}><Button type="button" size="sm" onClick={() => { insert(view.pending!) }}>{t('insert')}</Button></span>}
        </>
      )
      default: return null
    }
  }
  const insert = (text: string): void => {
    const attached = text.length > MAX_INSERTED && attach(sessionId, new File([text], 'speech.txt', { type: 'text/plain' }))
    const done = attached || inputActions.insertText(withSpace(text), inputActions.captureInsertion())
    if (done) setView({ phase: 'idle' })
  }
  /** Closing the row during a download does not stop it. This does. */
  const cancel = (): void => {
    if (view.phase === 'model' && store.modelFor(language)?.received !== undefined) void store.cancel(modelOf(language)!)
    close()
  }
  const closeLabel = t(view.phase === 'message' && view.pending !== undefined ? 'discard' : 'cancel')
  return (
    <>
      <div ref={row} className={css.row} data-speech={view.phase}>
        {named(closeLabel, <span className={css.anchor}><Button type="button" className={css.round} size="sm" aria-label={closeLabel} onClick={cancel}><IconCloseOutlineRegular size={14} /></Button></span>)}
        {body()}
      </div>
      {status(said())}
    </>
  )
}

/** One function for each recording, because the picture starts again with a new one. */
const levels = new WeakMap<Recording, () => number>()
function levelOf(recording: Recording): () => number {
  let level = levels.get(recording)
  if (level === undefined) levels.set(recording, level = () => recording.level())
  return level
}
