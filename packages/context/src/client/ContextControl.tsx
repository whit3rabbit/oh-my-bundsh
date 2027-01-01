/** The ring beside the model picker, and the popup that says what fills the context. */
import { useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { MenuSurface, Tooltip, useDismissOnOutsidePointer } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { formatPercent, formatTokens, type Item, type RowId } from '../breakdown.ts'
import { AUTO_COMPACT_ROUTE, USAGE_ROUTE, type AutoCompactStatus, type Usage } from '../shared.ts'
import { explainAutoCompact, viewOf } from '../view.ts'
import css from './ContextControl.module.css'

const COLORS: Record<RowId, string | undefined> = {
  messages: css.messages,
  mcpTools: css.mcpTools,
  systemTools: css.systemTools,
  systemPrompt: css.systemPrompt,
  mcpInstructions: css.mcpInstructions,
  skills: css.skills,
  memory: css.memory,
}

/** Several events of one step arrive together, and one answer covers them. */
const SETTLE_MS = 250

interface Loaded {
  session: string
  /** Undefined when the engine does not have the session open, so that only its own sums are known. */
  usage: Usage | undefined
}

async function loadUsage(session: string, signal?: AbortSignal): Promise<Usage | undefined> {
  try {
    const response = await fetch(`${USAGE_ROUTE}?session=${encodeURIComponent(session)}`, { credentials: 'same-origin', ...(signal === undefined ? {} : { signal }) })
    return response.ok ? await response.json() as Usage : undefined
  } catch {
    return undefined
  }
}

/** Asks when the session, its tokens or `key` changed. Nothing is asked while no provider has reported anything. */
function useUsage(session: string, tokens: number | undefined, key: string): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const asked = useRef<string | undefined>(undefined)
  const ready = tokens !== undefined
  useEffect(() => {
    if (!ready) return
    let current = true
    const controller = new AbortController()
    const now = `${session} ${key}`
    const run = (): void => {
      if (!current || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      asked.current = now
      void loadUsage(session, controller.signal).then((usage) => {
        if (current && !controller.signal.aborted) setLoaded({ session, usage })
      })
    }
    const timer = setTimeout(run, asked.current === now ? SETTLE_MS : 0)
    const onVisibility = (): void => {
      if (document.visibilityState !== 'hidden') run()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      current = false
      controller.abort()
      clearTimeout(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [session, ready, tokens, key])
  return loaded?.session === session ? loaded : null
}

function AutoCompact({ session, status, onSaved }: { session: string; status: AutoCompactStatus; onSaved: () => void }) {
  const id = useId()
  /** Shown until the engine reports it. Disabling the field meanwhile would take the focus out of the popup, and Escape with it. */
  const [picked, setPicked] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef(0)
  const { mode, window: chosen, choices, lockedBy } = status
  const value = picked ?? (mode === 'window' ? String(chosen ?? 'auto') : mode)
  // `/autocompact 150k` may have set one that is not offered here.
  const windows = chosen === null || choices.includes(chosen) ? choices : [...choices, chosen].sort((a, b) => a - b)

  useEffect(() => {
    requestIdRef.current += 1
    setPicked(null)
    setError(null)
  }, [session, status])

  const choose = async (next: string): Promise<void> => {
    const reqId = ++requestIdRef.current
    setPicked(next)
    setError(null)
    try {
      const response = await fetch(AUTO_COMPACT_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ session, window: next === 'auto' ? null : Number(next) }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => undefined) as { error?: string } | undefined
        throw new Error(body?.error ?? `HTTP ${response.status}`)
      }
      if (reqId === requestIdRef.current) onSaved()
    } catch (cause) {
      if (reqId !== requestIdRef.current) return
      setPicked(null)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className={css.autoCompact}>
      <div className={css.line}>
        <label htmlFor={id}>Auto-compact at</label>
        <select
          id={id}
          className={css.select}
          value={value}
          disabled={lockedBy !== undefined}
          aria-describedby={`${id}-note`}
          onChange={(event) => { void choose(event.currentTarget.value) }}
        >
          <option value="auto">Auto</option>
          {windows.map(size => <option key={size} value={size} disabled={!choices.includes(size)}>{formatTokens(size)}</option>)}
          {mode === 'overflow' && <option value="overflow" disabled>On overflow only</option>}
          {mode === 'off' && <option value="off" disabled>Off</option>}
        </select>
      </div>
      <p id={`${id}-note`} className={css.note} role={error === null ? undefined : 'alert'}>
        {error ?? explainAutoCompact(status, formatTokens)}
      </p>
    </div>
  )
}

function List({ label, items, scale }: { label: string; items: readonly Item[]; scale: number }) {
  if (items.length === 0) return null
  return (
    <details className={css.list}>
      <summary>
        {label}
        <span className={css.count}>{items.length}</span>
      </summary>
      <ul>
        {items.map(({ name, tokens, deferred }) => (
          <li key={name}>
            <span className={css.name} title={name}>{name}</span>
            <span className={css.tokens}>{deferred ? 'deferred' : tokens === undefined ? '' : `~${formatTokens(tokens * scale)}`}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function ContextControl({ sessionId, useProjection, useDocumentPortal }: PropsRuntime<'conversation.input.right'>) {
  const session = String(sessionId)
  const pressure = useProjection('contextPressure')
  const breakdown = useProjection('contextBreakdown')
  const Portal = useDocumentPortal()
  const [open, setOpen] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const loaded = useUsage(session, pressure?.projectedTokens ?? pressure?.pressureTokens, String(refresh))
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const id = useId()
  useDismissOnOutsidePointer(rootRef, open, setOpen, menuRef)
  // Before the first answer the limit is unknown, and the ring would jump when it arrives.
  const view = loaded === null ? null : viewOf(pressure, breakdown, loaded.usage)
  const shown = open && view !== null

  // The keyboard goes on in the popup, which stands at the end of the page.
  useEffect(() => { if (shown) menuRef.current?.focus() }, [shown])

  if (view === null) return null
  const { usage } = loaded!
  const used = `${view.percent}%`
  const share = (tokens: number): string => formatPercent(tokens, view.limit)
  const anchor = { '--bundsh-context-anchor': `--bundsh-context-${id.replace(/[^\w-]/g, '')}` } as CSSProperties

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    setOpen(false)
    triggerRef.current?.focus()
  }
  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    // A click on plain text focuses nothing.
    if (next === null || rootRef.current?.contains(next) === true || menuRef.current?.contains(next) === true) return
    setOpen(false)
  }

  return (
    <div ref={rootRef} className={css.root} onKeyDown={onKeyDown} onBlur={onBlur}>
      <Tooltip label={`${used} of context used`} side="top" delayMs={200} disabled={open} portal>
        <button
          ref={triggerRef}
          type="button"
          className={css.trigger}
          style={anchor}
          aria-label={`${used} of context used`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            const next = !open
            setOpen(next)
            if (next) setRefresh(count => count + 1)
          }}
        >
          <svg className={css.ring} viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            {/* A length of 100, so that a dash is a percentage. Round ends keep the first percent visible as a dot. */}
            <circle cx="8" cy="8" r="6" pathLength={100} strokeDasharray={`${Math.min(view.percent, 100)} 100`} />
          </svg>
          <span aria-hidden="true">{used}</span>
        </button>
      </Tooltip>
      {open && (
        <Portal>
          <MenuSurface ref={menuRef} className={css.menu} style={anchor} role="dialog" aria-label="Context" tabIndex={-1}>
            <div className={css.head}>
              <span className={css.title}>Context</span>
              <span>{`${used} used`}</span>
              <span className={css.figures}>{`~${formatTokens(view.used)} / ${formatTokens(view.limit)}`}</span>
            </div>
            <div className={css.bar} aria-hidden="true">
              {view.rows.map(row => <span key={row.id} className={COLORS[row.id]} style={{ flexGrow: row.tokens }} />)}
              {view.free > 0 && <span className={css.free} style={{ flexGrow: view.free }} />}
              {view.buffer > 0 && <span className={css.buffer} style={{ flexGrow: view.buffer }} />}
            </div>
            {usage?.autoCompact !== undefined && (
              <AutoCompact session={session} status={usage.autoCompact} onSaved={() => { setRefresh(count => count + 1) }} />
            )}
            <dl className={css.rows}>
              {view.rows.map(row => (
                <div key={row.id}>
                  <dt><span className={`${css.swatch} ${COLORS[row.id]}`} aria-hidden="true" />{row.label}</dt>
                  <dd className={css.tokens}>{`~${formatTokens(row.tokens)}`}</dd>
                  <dd className={css.share}>{share(row.tokens)}</dd>
                </div>
              ))}
              {view.buffer > 0 && (
                <div>
                  <dt><span className={`${css.swatch} ${css.buffer}`} aria-hidden="true" />Autocompact buffer</dt>
                  <dd className={css.tokens}>{`~${formatTokens(view.buffer)}`}</dd>
                  <dd className={css.share}>{share(view.buffer)}</dd>
                </div>
              )}
              <div>
                <dt><span className={`${css.swatch} ${css.free}`} aria-hidden="true" />Free space</dt>
                <dd className={css.tokens}>{`~${formatTokens(view.free)}`}</dd>
                <dd className={css.share}>{share(view.free)}</dd>
              </div>
              {([['MCP tools (deferred)', usage?.deferred.mcpTools], ['System tools (deferred)', usage?.deferred.systemTools]] as const)
                .map(([label, tokens]) => tokens !== undefined && tokens > 0 && (
                  <div key={label} className={css.deferred}>
                    <dt><span className={css.swatch} aria-hidden="true" />{label}</dt>
                    <dd className={css.tokens}>{`~${formatTokens(tokens * view.scale)}`}</dd>
                    <dd className={css.share}><span aria-label="not in the context">-</span></dd>
                  </div>
                ))}
            </dl>
            {usage !== undefined && (
              <div className={css.lists}>
                <List label="MCP tools" items={usage.mcpTools} scale={view.scale} />
                <List label="Memory files" items={usage.memoryFiles} scale={view.scale} />
                <List label="Skills" items={usage.skills} scale={view.scale} />
              </div>
            )}
          </MenuSurface>
        </Portal>
      )}
    </div>
  )
}
