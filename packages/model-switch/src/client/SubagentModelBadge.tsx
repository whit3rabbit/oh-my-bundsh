/**
 * Header badge showing the active subagent's model, context window, and effort.
 * Polling only runs while a subagent session header is mounted.
 */

import { useEffect, useSyncExternalStore } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionLabelStore } from './session-label-store.ts'
import css from './SubagentModelBadge.module.css'

export interface SubagentModelBadgeInjected {
  labels: SessionLabelStore
}

export type SubagentModelBadgeProps =
  PropsRuntime<'conversation.session.header.actions'>
  & Partial<SubagentModelBadgeInjected>

export function SubagentModelBadge(props: SubagentModelBadgeProps) {
  const { sessionId, useSessions, labels } = props
  const origin = useSessions((state: SessionListState) => state.byId[sessionId]?.origin)
  const snap = useSyncExternalStore(
    labels ? labels.subscribe : noopSubscribe,
    labels ? labels.getSnapshot : emptySnapshot,
  )

  useEffect(() => {
    if (labels === undefined || origin !== 'subagent') return
    labels.start()
    return () => { labels.stop() }
  }, [labels, origin])

  if (labels === undefined || origin !== 'subagent') return null
  const text = snap.value[sessionId]
  if (text === undefined || text.length === 0) return null

  return (
    <span className={css.badge} title={text} data-model-switch-badge="">
      {text}
    </span>
  )
}

function noopSubscribe(): () => void {
  return () => {}
}

const EMPTY_LABELS = { value: {} as Readonly<Record<string, string>>, planPrior: {}, error: null, version: 0 }
function emptySnapshot() {
  return EMPTY_LABELS
}
