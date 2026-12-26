/**
 * Composer-chain entry claiming plan-review waits ahead of the stock panel.
 */

import { useMemo } from 'react'
import type { ClientRemote, SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import type { ComposerChainProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ConfigStore } from './config-store.ts'
import type { LocaleKey } from './locales.ts'
import type { ModelCatalogAccess } from './ModelPicker.tsx'
import { isQuestionCarrier, planReviewOf, type PendingQuestionLike } from './plan-review.ts'
import { PlanReviewPanel } from './PlanReviewPanel.tsx'
import type { SessionLabelStore } from './session-label-store.ts'

export interface PlanReviewComposerInjected {
  store: ConfigStore
  labels: SessionLabelStore
  remote: ClientRemote
  access: ModelCatalogAccess
  t: (key: LocaleKey) => string
  isSessionRunning: (sessionId: SessionId) => boolean
}

export type PlanReviewComposerProps =
  PropsRuntime<'conversation.composer'>
  & { matched: PendingQuestionLike<SessionId> }
  & PropsLocale<'bundsh-model-switch'>
  & Partial<PlanReviewComposerInjected>

/** Claim only plan-review question waits. */
export function selectPlanReview({ pendingInteraction }: ComposerChainProps): PendingQuestionLike<SessionId> | null {
  if (!isQuestionCarrier<SessionId>(pendingInteraction)) return null
  return planReviewOf(pendingInteraction.questions) !== undefined ? pendingInteraction : null
}

export function PlanReviewComposer(props: PlanReviewComposerProps) {
  const { matched, store, labels, remote, access, t, isSessionRunning } = props
  const review = useMemo(() => planReviewOf(matched.questions), [matched])
  if (
    store === undefined
    || labels === undefined
    || remote === undefined
    || access === undefined
    || t === undefined
    || isSessionRunning === undefined
    || review === undefined
  ) {
    return null
  }
  return (
    <PlanReviewPanel
      pending={matched}
      review={review}
      store={store}
      labels={labels}
      remote={remote}
      access={access}
      t={t}
      isSessionRunning={isSessionRunning}
    />
  )
}
