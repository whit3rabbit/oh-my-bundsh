/** One card: asks the worker what to draw, keeps what the user changed, and shows the source when there is nothing to draw. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HocShare, PropsRuntime, SlotMap } from '@deepseek-ai/dsh-client-ui-slots/client'
import { useMarkdownDelegate } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './Card.module.css'
import { MAX_SOURCE, type Reply, type Request, type State } from './evaluate.ts'
import type { Evaluator } from './evaluator.ts'
import { en, type Key } from './locales.ts'
import { Draw, webAddress } from './views.tsx'

export interface CardInjected {
  readonly sessionId: SessionId
  readonly evaluator: Evaluator
  /** Puts what the user can see of the messages into the message box. False when that is not possible now. */
  readonly draft: (messages: readonly string[]) => boolean
  /** Set by the client apply. A composition without one (the tests) reads English. */
  readonly t?: (key: Key, params?: Record<string, string | number>) => string
}

type FenceSlot = 'conversation.chat.markdown.fence'
export type CardFenceProps = Pick<PropsRuntime<FenceSlot>, 'code' | 'streaming'> & HocShare<SlotMap[FenceSlot]> & CardInjected

/** The chat removes a card that is far out of view. The block has no id, so its text finds what the user had changed. */
const remembered = new Map<string, State>()
const MAX_REMEMBERED = 200

function remember(key: string, state: State): void {
  remembered.delete(key)
  remembered.set(key, state)
  if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!)
}

export function CardFence({ code, streaming, children, sessionId, evaluator, draft, t }: CardFenceProps): ReactNode {
  const { openExternalLink } = useMarkdownDelegate()
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const key = `${sessionId}\n${code}`
  const [reply, setReply] = useState<Reply | null>(null)
  const [failed, setFailed] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [notice, setNotice] = useState('')
  /** What the user changed, ahead of the worker, so that a slider follows the pointer. */
  const [state, setState] = useState<State>(() => remembered.get(key) ?? {})
  const latest = useRef({ code, streaming, state })
  latest.current = { code, streaming, state }
  const mounted = useRef(true)
  const busy = useRef(false)
  const again = useRef(false)
  const pendingClicks = useRef<NonNullable<Request['click']>[]>([])

  const ask = async (click?: Request['click']): Promise<void> => {
    if (latest.current.code.length > MAX_SOURCE) return
    // A click must not be lost. For everything else only the newest text and input matter.
    if (busy.current) {
      if (click !== undefined) pendingClicks.current.push(click)
      else again.current = true
      return
    }
    busy.current = true
    const { code: source, streaming: more, state: changed } = latest.current
    try {
      const next = await evaluator.evaluate({ source, final: !more, state: changed, ...(click === undefined ? {} : { click }) })
      if (!mounted.current) return
      // While the reply arrives, a frame can be empty for a moment. Keep the last one that was not.
      setReply(last => next.root === null && more ? last : next)
      setFailed(false)
      if (click !== undefined) {
        latest.current.state = next.state
        setState(next.state)
        remember(`${sessionId}\n${source}`, next.state)
        for (const address of next.opens ?? []) open(address)
        if (next.says !== undefined) setNotice(draft(next.says) ? '' : tr('busyMessageBox'))
      }
    } catch (error) {
      if (!mounted.current) return
      console.warn('bundsh-genui: cannot draw a card', error)
      // An unfinished card gets another chance when it is complete.
      if (!more) setFailed(true)
    } finally {
      busy.current = false
      if (mounted.current) {
        const nextClick = pendingClicks.current.shift()
        if (nextClick !== undefined) {
          void ask(nextClick)
        } else if (again.current) {
          again.current = false
          void ask()
        }
      }
    }
  }
  const open = (address: string): void => {
    const url = webAddress(address)
    if (url === undefined) return
    if (openExternalLink === undefined) window.open(url, '_blank', 'noopener,noreferrer')
    else openExternalLink(url)
  }

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `ask` reads everything else from `latest`.
  useEffect(() => { void ask() }, [code, streaming])

  const set = (name: string, value: State[string]): void => {
    const next = { ...latest.current.state, [name]: value }
    latest.current.state = next
    setState(next)
    remember(key, next)
    void ask()
  }

  const root = reply?.root ?? null
  if (failed || code.length > MAX_SOURCE || (!streaming && reply !== null && root === null)) {
    return (
      <>
        {children}
        <Problem text={tr('notDrawn')} repair={reply?.repair} draft={draft} t={tr} />
      </>
    )
  }
  return (
    <figure className={css.card} aria-label={tr('cardLabel')}>
      <figcaption className={css.bar}>
        <span>{tr('cardLabel')}</span>
        <button type="button" className={css.source} aria-expanded={showSource} onClick={() => { setShowSource(!showSource) }}>
          {showSource ? tr('hideSource') : tr('source')}
        </button>
      </figcaption>
      <div className={css.body}>
        {root === null
          ? <span className={css.caption}>{tr('drawing')}</span>
          : <Draw root={root} card={{ state: { ...reply!.state, ...state }, waiting: streaming, set, open, click: (pointer, label) => { setNotice(''); void ask({ pointer, label }) }, t: tr }} />}
      </div>
      {notice !== '' && <p role="status" className={css.problem}>{notice}</p>}
      {!streaming && reply?.repair !== undefined && <Problem text={tr('partsMissing')} repair={reply.repair} draft={draft} t={tr} />}
      {showSource && children}
    </figure>
  )
}

function Problem({ text, repair, draft, t }: { text: string; repair: string | undefined; draft: CardInjected['draft']; t: (key: Key, params?: Record<string, string | number>) => string }): ReactNode {
  return (
    <p className={css.problem}>
      {text}
      {repair !== undefined && <button type="button" className={css.source} onClick={() => { draft([repair]) }}>{t('askRepair')}</button>}
    </p>
  )
}
