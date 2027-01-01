/** Settings > System prompt. A half-written prompt must not reach a session, so only Save and Reset write. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DEFAULT_ROUTE, SYSTEM_PROMPT_NS } from '../shared.ts'
import css from './PromptPage.module.css'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
type Op = { op: 'set'; path: string[]; value: unknown } | { op: 'unset'; path: string[] }
interface View { readonly ns: string; readonly value: unknown; readonly revision: number }

export interface PromptRemote {
  settings: {
    describe(): Promise<Result<{ writable: boolean; namespaces: readonly View[] }>>
    mutate(ns: string, ops: Op[], revision: number | undefined): Promise<Result<View>>
  }
}

export interface PromptPageInjected {
  readonly remote: PromptRemote
  readonly onChanged: (listener: () => void) => () => void
}

const DATE = '{{date}}'

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

/** The user's text, or nothing while the default is in use. */
function textIn(value: unknown): string | undefined {
  const text = (value as { text?: unknown } | null | undefined)?.text
  return typeof text === 'string' ? text : undefined
}

async function loadDefault(): Promise<string> {
  const response = await fetch(DEFAULT_ROUTE, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`The default text could not be loaded (${response.status})`)
  return (await response.json() as { text: string }).text
}

export function PromptPage({ remote, onChanged }: PropsRuntime<'settings.section'> & Partial<PromptPageInjected>) {
  /** What the engine uses. `custom` is not set while that is the default. */
  const [saved, setSaved] = useState<{ readonly standard: string; readonly custom: string | undefined } | null>(null)
  /** What the user has typed since. Not set without a change, so that the field follows what is saved elsewhere. */
  const [draft, setDraft] = useState<string | undefined>(undefined)
  const [writable, setWritable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetting, setResetting] = useState(false)
  const revision = useRef<number | undefined>(undefined)
  const loadSeq = useRef(0)
  const field = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    const seq = ++loadSeq.current
    try {
      const [described, standard] = await Promise.all([remote.settings.describe(), loadDefault()])
      if (seq !== loadSeq.current) return
      const settings = valueOf(described)
      const view = settings.namespaces.find(({ ns }) => ns === SYSTEM_PROMPT_NS)
      if (view === undefined) throw new Error('The engine has no settings for this plugin')
      revision.current = view.revision
      setWritable(settings.writable)
      setSaved({ standard, custom: textIn(view.value) })
    } catch (cause) {
      if (seq === loadSeq.current) setError(messageOf(cause))
    }
  }, [remote])

  useEffect(() => {
    if (onChanged === undefined) return
    void load()
    return onChanged(() => { void load() })
  }, [onChanged, load])

  if (remote === undefined) return null

  const write = async (standard: string, text: string | undefined): Promise<void> => {
    const seq = ++loadSeq.current
    setBusy(true)
    setError(null)
    try {
      const op: Op = text === undefined ? { op: 'unset', path: ['text'] } : { op: 'set', path: ['text'], value: text }
      const view = valueOf(await remote.settings.mutate(SYSTEM_PROMPT_NS, [op], revision.current))
      if (seq !== loadSeq.current) return
      revision.current = view.revision
      setSaved({ standard, custom: textIn(view.value) })
      setDraft(undefined)
    } catch (cause) {
      // Someone else may have changed the settings. The draft stays, so that Save can be pressed again.
      await load()
      setError(`Not saved: ${messageOf(cause)}`)
    } finally {
      setBusy(false)
    }
  }

  const editor = ({ standard, custom }: NonNullable<typeof saved>) => {
    const current = custom ?? standard
    const text = draft ?? current
    const locked = busy || !writable
    const changed = text !== current

    const insertDate = (): void => {
      const area = field.current
      if (area === null) return
      // Written into the field first, or React would move the cursor to the end.
      area.setRangeText(DATE, area.selectionStart, area.selectionEnd, 'end')
      area.focus()
      setDraft(area.value)
    }

    return (
      <>
        <div className={css.head}>
          <label className={css.label} htmlFor="bundsh-system-prompt-text">Opening text</label>
          <span className={css.state} role="status">{changed ? 'Not saved' : custom === undefined ? 'Default' : 'Customized'}</span>
        </div>
        <textarea
          ref={field}
          id="bundsh-system-prompt-text"
          className={css.text}
          rows={14}
          spellCheck={false}
          readOnly={locked}
          value={text}
          onChange={(event) => { setDraft(event.currentTarget.value) }}
        />
        {text.trim() === '' && <p className={css.hint}>Without a text, the system prompt starts with the instructions of the tools.</p>}
        <div className={css.actions}>
          {/* The default is not stored, so that a newer engine can bring a better one. */}
          <Button variant="primary" size="sm" disabled={locked || !changed} onClick={() => { void write(standard, text.trim() === standard.trim() ? undefined : text) }}>Save</Button>
          <Button variant="outline" size="sm" disabled={locked} onClick={insertDate}>Insert date</Button>
          {changed && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft(undefined) }}>Undo changes</Button>}
          {resetting
            ? (
              <>
                {/* First, so that a double click on Reset deletes nothing. */}
                <Button variant="ghost" size="sm" onClick={() => { setResetting(false) }}>Keep it</Button>
                <Button variant="outline" size="sm" disabled={locked} onClick={() => { setResetting(false); void write(standard, undefined) }}>Delete my text</Button>
              </>
            )
            : <Button variant="ghost" size="sm" disabled={locked || custom === undefined} onClick={() => { setResetting(true) }}>Reset to default</Button>}
        </div>
        <p className={css.hint}>
          <code>{'{{date}}'}</code> becomes today&apos;s date, and <code>{'{{model}}'}</code> the model in use. Every mode except Minimal already tells the model the date with your messages.
        </p>
        {custom !== undefined && (
          <details className={css.standard}>
            <summary>Show the default</summary>
            <pre>{standard}</pre>
          </details>
        )}
      </>
    )
  }

  return (
    <div className={css.section}>
      <h2 className={css.title}>System prompt</h2>
      <p className={css.intro}>
        The system prompt starts with this text, in all projects and for child agents too. Tools, plan mode, MCP servers and the chosen mode add their own instructions after it.
        Chat and Minimal mode do not use it, because each has a complete prompt of its own.
      </p>
      <p className={css.intro}>A change counts from the next message. An open session still holds the old text as well, so start a new one for the full effect.</p>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}
      {saved !== null && editor(saved)}
    </div>
  )
}
