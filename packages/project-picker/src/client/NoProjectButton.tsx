/** Starts the new session in a folder that is no project, and shows when it is already there. */
import { useCallback, useMemo, useRef, useState } from 'react'
import { IconCheckOutlineRegular, Toast, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { isNoProject } from '../shared.ts'
import { en, type Key } from './locales.ts'
import css from './NoProjectButton.module.css'

export interface NoProjectInjected {
  readonly open: () => Promise<void>
  readonly t?: (key: Key, params?: Record<string, string | number>) => string
}

type Props = NoProjectInjected & Pick<PropsRuntime<'conversation.hero.options'>, 'sessionId' | 'useWorkspaces'>

export function NoProjectButton({ sessionId, useWorkspaces, open, t }: Props) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const current = useWorkspaces(({ items }) => items.find(item => item.sessionIds.includes(sessionId)))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ seq: number; text: string } | null>(null)
  const seq = useRef(0)
  const dismiss = useCallback((): void => { setFailure(null) }, [])
  const active = current !== undefined && isNoProject(current)
  const label = active ? tr('hintActive', { path: current.path }) : tr('hintIdle')
  const start = (): void => {
    if (active || busy) return
    setBusy(true)
    void open()
      .catch((error: unknown) => { setFailure({ seq: ++seq.current, text: tr('failed', { reason: error instanceof Error ? error.message : String(error) }) }) })
      .finally(() => { setBusy(false) })
  }
  return (
    <>
      <Tooltip label={label} side="bottom" portal delayMs={500}>
        <button type="button" className={css.chip} aria-pressed={active} aria-description={label} disabled={busy} onClick={start}>
          {active && <IconCheckOutlineRegular size={14} />}
          {tr('button')}
        </button>
      </Tooltip>
      {failure !== null && <Toast key={failure.seq} text={failure.text} onDone={dismiss} />}
    </>
  )
}
