/** The button below an answer, and the list of files that it opens. Nothing is written before the click below that list. */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { describe, REWIND_ROUTE, type FilesView, type FileView, type Outcome, type TurnView } from '../rewind/shared.ts'
import { en, type Key } from './locales.ts'
import css from './RewindTail.module.css'

export interface RewindInjected {
  session: string
  /** Open a new session from before the turn, with its message in the box. */
  again: (from: NonNullable<FilesView['again']>) => Promise<void>
  readonly t?: ((key: Key, params?: Record<string, string | number>) => string) | undefined
}

type Props = Pick<PropsRuntime<'conversation.chat.turnTail'>, 'turn'> & RewindInjected

const UNDO: Record<FileView['action'], Key> = { restore: 'undoRestore', create: 'undoCreate', delete: 'undoDelete', rename: 'undoRename' }
const REDO: Record<FileView['action'], Key> = { restore: 'redoRestore', create: 'redoCreate', delete: 'redoDelete', rename: 'redoRename' }

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${REWIND_ROUTE}/${path}`, { credentials: 'same-origin', ...init })
  const body = await response.json().catch(() => undefined) as T & { error?: string } | undefined
  if (!response.ok || body === undefined) throw new Error(body?.error ?? `HTTP ${response.status}`)
  return body
}

/** The engine's announcement of what the turn changed. It is there only when files changed. */
function changesOf(turn: Props['turn']): number | undefined {
  const data = turn.data.get('deliverables' as never) as { changes?: { seq: number } } | undefined
  return turn.end === undefined ? undefined : data?.changes?.seq
}

export function RewindTail({ turn, session, again, t }: Props) {
  const seq = changesOf(turn)
  return seq === undefined ? null : <Rewind key={`${session} ${seq}`} session={session} seq={seq} again={again} t={t} />
}

function Rewind({ session, seq, again, t }: RewindInjected & { seq: number }) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const id = useId()
  const query = `session=${encodeURIComponent(session)}&seq=${seq}`
  /** Null until the engine said that it still has the files of this turn. After a restart it has not. */
  const [turn, setTurn] = useState<TurnView | null>(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<FilesView | null>(null)
  const [workingCount, setWorkingCount] = useState(0)
  const working = workingCount > 0
  const [said, setSaid] = useState<{ text: string; error: boolean } | null>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    let current = true
    ask<TurnView>(`turn?${query}`).then((found) => { if (current) setTurn(found) }, () => {})
    return () => { current = false }
  }, [query])

  const load = async (mySeq?: number): Promise<void> => {
    const seq = mySeq ?? ++seqRef.current
    const found = await ask<FilesView>(`files?${query}`)
    if (seq !== seqRef.current) return
    setView(found)
    setTurn({ undone: found.undone })
  }
  const attempt = async (work: (seq: number) => Promise<void>): Promise<void> => {
    const seq = ++seqRef.current
    setWorkingCount(count => count + 1)
    try {
      await work(seq)
    } catch (cause) {
      if (seq === seqRef.current) setSaid({ text: cause instanceof Error ? cause.message : String(cause), error: true })
    } finally {
      setWorkingCount(count => Math.max(0, count - 1))
    }
  }
  const toggle = (): void => {
    seqRef.current += 1
    setOpen(!open)
    setSaid(null)
    setView(null)
    if (!open) void attempt(load)
  }
  const run = async (verb: 'undo' | 'redo', chosen: readonly FileView[], mySeq: number): Promise<Outcome> => {
    const outcome = await ask<Outcome>(verb, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session, seq, files: chosen.map(({ index }) => index) }),
    })
    const current = mySeq === seqRef.current
    if (current) setSaid({ text: describe(verb, outcome, tr), error: outcome.done.length === 0 })
    // The files changed, also if the panel was closed meanwhile.
    await load(current ? mySeq : undefined)
    return outcome
  }

  if (turn === null) return null
  const verb = turn.undone ? 'redo' : 'undo'
  const words = turn.undone ? REDO : UNDO
  const ready = view?.files.filter(({ blocked }) => blocked === undefined) ?? []
  const refused = view?.refused
  return (
    <div className={css.root}>
      <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={toggle}>
        {turn.undone ? tr('buttonUndone') : tr('buttonUndo')}
      </Button>
      {open && <section id={id} className={css.panel} aria-label={turn.undone ? tr('panelRedoAria') : tr('panelUndoAria')}>
        {view === null && working && <p className={css.note}>{tr('comparing')}</p>}
        {view !== null && <>
          <ul className={css.files}>
            {view.files.map(({ index, path, action, blocked }) => (
              <li key={index} data-blocked={blocked !== undefined || undefined}>
                <span className={css.path}>{path}</span>
                <span className={css.what}>{blocked === undefined ? tr(words[action]) : tr('staysWith', { reason: blocked })}</span>
              </li>
            ))}
          </ul>
          {view.omitted > 0 && <p className={css.note}>{view.omitted === 1 ? tr('omittedOne') : tr('omittedMany', { count: view.omitted })}</p>}
          {refused !== undefined && <p className={css.note}>{refused}</p>}
          <div className={css.actions}>
            {ready.length > 0 && <Button variant="primary" size="sm" disabled={working || refused !== undefined}
              onClick={() => { void attempt(async (mySeq) => { await run(verb, ready, mySeq) }) }}>
              {turn.undone
                ? ready.length === 1 ? tr('redoOne') : tr('redoMany', { count: ready.length })
                : ready.length === 1 ? tr('undoOne') : tr('undoMany', { count: ready.length })}
            </Button>}
            {view.again !== undefined && <Button variant="outline" size="sm" disabled={working || (!turn.undone && ready.length > 0 && refused !== undefined)}
              onClick={() => {
                const from = view.again
                if (from !== undefined) void attempt(async (mySeq) => {
                  // If a file that was offered could not be put back, the user first reads why.
                  if (!turn.undone && ready.length > 0 && (await run('undo', ready, mySeq)).failed.length > 0) return
                  await again(from)
                })
              }}>
              {turn.undone || ready.length === 0 ? tr('againPlain') : tr('againUndo')}
            </Button>}
          </div>
          {view.again?.attachments === true && <p className={css.note}>{tr('attachmentsNote')}</p>}
        </>}
        <p className={css.said} role="status" data-error={said?.error || undefined}>{said?.text}</p>
      </section>}
    </div>
  )
}
