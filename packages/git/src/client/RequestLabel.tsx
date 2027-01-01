/** Beside the message box: the session's pull or merge request with the state of its checks, or how to sign in. */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, MenuSurface, Tooltip, useDismissOnOutsidePointer, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { isWebPage, labelOf, type PanelState } from '../view.ts'
import { en, type Key as LocaleKey, type Translate } from './locales.ts'
import css from './RequestLabel.module.css'

type PanelStream = AsyncIterable<PanelState> & { dispose(): void }
export interface PanelRemote { forgePanel: { follow(session: unknown, signal: AbortSignal): PanelStream } }

export interface RequestLabelInjected {
  readonly follow: (signal: AbortSignal) => PanelStream
  readonly onReset: (listener: () => void) => () => void
  /** Adds to the message box and never sends. False when the box takes no text now. */
  readonly draft: (prompt: string) => boolean
  readonly openGitSettings?: () => void
  readonly t?: Translate
}

/** The host is asked while someone follows, so a page that nobody looks at stops. A short switch to another window does not. */
const HIDDEN_MS = 30_000
const RETRY_MS = 5_000
const RETRY_MAX_MS = 60_000

function usePanel(session: string, { follow, onReset }: Partial<RequestLabelInjected>, ready: boolean): PanelState | null {
  const [found, setFound] = useState<{ session: string; state: PanelState } | null>(null)
  const latest = useRef({ follow, onReset })
  latest.current = { follow, onReset }
  useEffect(() => {
    if (!ready) return
    let stop: (() => void) | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let retries = 0
    const start = (): void => {
      if (stop !== undefined) return
      const abort = new AbortController()
      const stream = latest.current.follow?.(abort.signal)
      if (stream === undefined) return
      const mine = (): void => {
        abort.abort()
        stream.dispose()
      }
      stop = mine
      void (async () => {
        for await (const state of stream) {
          if (stop === mine) {
            retries = 0
            setFound({ session, state })
          }
        }
      })().catch(() => {}).then(() => {
        // Ended by the engine, not by us.
        if (stop !== mine) return
        stop = undefined
        clearTimeout(timer)
        const delay = Math.min(RETRY_MS * 2 ** retries, RETRY_MAX_MS)
        retries = Math.min(retries + 1, 6)
        timer = setTimeout(update, delay)
      })
    }
    const end = (): void => {
      const running = stop
      stop = undefined
      running?.()
    }
    function update(): void {
      clearTimeout(timer)
      if (document.visibilityState === 'hidden') timer = setTimeout(end, HIDDEN_MS)
      else start()
    }
    const off = latest.current.onReset?.(() => { end(); update() })
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
      off?.()
      end()
    }
  }, [session, ready])
  return found?.session === session ? found.state : null
}

export function RequestLabel({ sessionId, useSession, useDocumentPortal, t, ...injected }: PropsRuntime<'conversation.input.right'> & Partial<RequestLabelInjected>) {
  const Portal = useDocumentPortal()
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: LocaleKey, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  // Before the page has the session open, the engine would read its log a second time.
  const ready = useSession(snapshot => snapshot.openState === 'open')
  const state = usePanel(String(sessionId), injected, ready)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [dismissedSession, setDismissedSession] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const id = useId()
  useDismissOnOutsidePointer(rootRef, open, setOpen, menuRef)
  const label = state === null ? null : labelOf(state, tr)
  const shown = open && label !== null
  // The keyboard goes on in the popup, which stands at the end of the page.
  useEffect(() => { if (shown) menuRef.current?.focus() }, [shown])
  if (label === null) return null
  if (label.kind === 'help' && dismissedSession === String(sessionId)) return null

  const anchor = { '--bundsh-git-anchor': `--bundsh-git-${id.replace(/[^\w-]/g, '')}` } as CSSProperties
  const summary = label.kind === 'help' ? label.text : tr('labelSummary', { noun: label.noun, text: label.text, state: label.state, checks: label.checks })
  const close = (): void => {
    setOpen(false)
    triggerRef.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    close()
  }
  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    // A click on plain text focuses nothing.
    if (next === null || rootRef.current?.contains(next) === true || menuRef.current?.contains(next) === true) return
    setOpen(false)
  }
  const copy = (command: string): void => {
    void writeClipboard(command).then((copied) => { setNote(copied ? tr('copied') : tr('notCopiedSelect')) })
  }
  const fix = (prompt: string): void => {
    if (injected.draft?.(prompt) === true) setOpen(false)
    else setNote(tr('noDraft'))
  }

  return (
    <div ref={rootRef} className={css.root} onKeyDown={onKeyDown} onBlur={onBlur}>
      <Tooltip label={summary} side="top" delayMs={200} disabled={open} portal>
        <button
          ref={triggerRef}
          type="button"
          className={css.trigger}
          style={anchor}
          aria-label={summary}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-bundsh-git={label.kind === 'help' ? 'help' : label.tone}
          onClick={() => {
            setNote('')
            setOpen(!open)
          }}
        >
          {label.kind === 'request' && <span className={css.dot} data-tone={label.tone} aria-hidden="true" />}
          <span aria-hidden="true">{label.text}</span>
        </button>
      </Tooltip>
      {open && (
        <Portal>
          <MenuSurface ref={menuRef} className={css.menu} style={anchor} role="dialog" aria-label={label.text} tabIndex={-1}>
            {label.kind === 'help'
              ? (
                <>
                  <p className={css.title}>{label.text}</p>
                  <p>{label.explanation}</p>
                  {label.command !== null && <pre className={css.command}>{label.command}</pre>}
                  <div className={css.actions}>
                    {label.command !== null && <Button variant="outline" size="sm" onClick={() => { copy(label.command!) }}>{tr('copy')}</Button>}
                    {injected.openGitSettings && <Button variant="primary" size="sm" onClick={() => { setOpen(false); injected.openGitSettings!() }}>{tr('openGitSettings')}</Button>}
                    <Button variant="ghost" size="sm" onClick={() => { setOpen(false); setDismissedSession(String(sessionId)) }}>{tr('hide')}</Button>
                  </div>
                </>
              )
              : (
                <>
                  <p className={css.title}>{label.title}</p>
                  <p>{label.line}</p>
                  <p className={css.checks}><span className={css.dot} data-tone={label.tone} aria-hidden="true" />{label.checks}</p>
                  {label.failed.length > 0 && <ul className={css.failed}>{label.failed.map((name, index) => <li key={index}>{name}</li>)}</ul>}
                  <div className={css.actions}>
                    {label.fix !== undefined && <Button variant="primary" size="sm" onClick={() => { fix(label.fix!) }}>{tr('fix')}</Button>}
                    {isWebPage(label.url) && <Button variant="outline" size="sm" onClick={() => { window.open(label.url, '_blank', 'noopener,noreferrer') }}>{tr('openOn', { host: label.host })}</Button>}
                  </div>
                  {label.fix !== undefined && <p className={css.hint}>{tr('fixHint')}</p>}
                </>
              )}
            <p className={css.hint} role="status">{note}</p>
          </MenuSurface>
        </Portal>
      )}
    </div>
  )
}
