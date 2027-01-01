/** Beside the model menu, which shows the route: the model that really answers, and why. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type {} from '@deepseek-ai/dsh-agent/types'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconWarningOutlineRegular, Toast, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { ROUTER_PROVIDER, STATUS_ROUTE, type RouteStatus } from '../shared.ts'
import { explain, explainCacheLost } from '../view.ts'
import css from './RouteLabel.module.css'

/** A model is chosen during the answer, and no event tells the page. */
const ASK_MS = 2_000

/** Undefined when the engine did not answer, null when nothing was routed yet. */
async function ask(session: string): Promise<RouteStatus | null | undefined> {
  try {
    const response = await fetch(`${STATUS_ROUTE}?session=${encodeURIComponent(session)}`, { credentials: 'same-origin' })
    return response.ok ? await response.json() as RouteStatus | null : undefined
  } catch {
    return undefined
  }
}

export function RouteLabel({ sessionId, useProjection, useSession }: PropsRuntime<'conversation.input.right'>) {
  const session = String(sessionId)
  const selection = useProjection('modelSelection')
  const running = useSession(snapshot => snapshot.running)
  const selected = selection?.next ?? selection?.lastUsed
  const route = selected?.provider === ROUTER_PROVIDER ? selected.model : undefined
  const [loaded, setLoaded] = useState<{ session: string; status: RouteStatus | null } | null>(null)
  const [warning, setWarning] = useState<{ id: number; text: string } | null>(null)
  /** The last switch that was there when the page looked. Only later ones are news. */
  const seen = useRef<{ session: string; id: number | undefined } | null>(null)
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const dismiss = useCallback(() => { setWarning(null) }, [])

  useEffect(() => {
    if (route === undefined) return
    let current = true
    let seq = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    const stopTimer = (): void => {
      clearTimeout(timer)
      timer = undefined
    }
    const load = async (): Promise<void> => {
      stopTimer()
      const mySeq = ++seq
      const status = await ask(session)
      if (!current || mySeq !== seq || status === undefined) return
      setLoaded({ session, status })
      const id = status?.cacheLost?.id
      const text = status === null ? undefined : explainCacheLost(status)
      if (seen.current?.session === session && id !== undefined && id !== seen.current.id && text !== undefined) setWarning({ id, text })
      seen.current = { session, id }
      if (current && running && !hidden) timer = setTimeout(() => { void load() }, ASK_MS)
    }
    const onVisibility = (): void => {
      hidden = document.visibilityState === 'hidden'
      stopTimer()
      if (!hidden) void load()
    }
    if (!hidden) void load()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      current = false
      stopTimer()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [session, route, running])

  const status = loaded?.session === session ? loaded.status : null
  if (route === undefined || status === null || status.route !== route) return null
  const why = explain(status)
  return (
    <span ref={rootRef} className={css.root}>
      <Tooltip label={why} side="top" delayMs={200} maxWidth={320} portal>
        <span className={css.label} tabIndex={0} aria-label={`Answered by ${status.name}. ${why}`} data-fallback={status.failed.length > 0 ? '' : undefined}>
          {status.name}
        </span>
      </Tooltip>
      {warning !== null && (
        <Toast
          key={warning.id}
          text={warning.text}
          icon={<IconWarningOutlineRegular />}
          anchor={rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
          onDone={dismiss}
        />
      )}
    </span>
  )
}
