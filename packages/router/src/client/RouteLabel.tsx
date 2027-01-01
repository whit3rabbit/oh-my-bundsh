/** Beside the model menu, which shows the route: the model that really answers, and why. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {} from '@deepseek-ai/dsh-agent/types'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconWarningOutlineRegular, Toast, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { ROUTER_PROVIDER, STATUS_ROUTE, type RouteStatus } from '../shared.ts'
import { explain, explainCacheLost } from '../view.ts'
import { en, type Key } from './locales.ts'
import css from './RouteLabel.module.css'

export interface RouteLabelInjected {
  readonly t: (key: Key, params?: Record<string, string | number>) => string
}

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

export function RouteLabel({ sessionId, useProjection, useSession, t }: PropsRuntime<'conversation.input.right'> & Partial<RouteLabelInjected>) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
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
    const load = async (): Promise<void> => {
      const status = await ask(session)
      if (!current || status === undefined) return
      setLoaded({ session, status })
      const id = status?.cacheLost?.id
      const text = status === null ? undefined : explainCacheLost(status)
      if (seen.current?.session === session && id !== undefined && id !== seen.current.id && text !== undefined) setWarning({ id, text })
      seen.current = { session, id }
    }
    void load()
    const timer = running ? setInterval(() => { void load() }, ASK_MS) : undefined
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [session, route, running])

  const status = loaded?.session === session ? loaded.status : null
  if (route === undefined || status === null || status.route !== route) return null
  const why = explain(status)
  return (
    <span ref={rootRef} className={css.root}>
      <Tooltip label={why} side="top" delayMs={200} maxWidth={320} portal>
        <span className={css.label} tabIndex={0} aria-label={tr('answeredBy', { name: status.name, why })} data-fallback={status.failed.length > 0 ? '' : undefined}>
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
