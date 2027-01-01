/**
 * Enhanced plan-review panel with an execution model picker before Approve.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import { resolveCustomSelection, type ModelSelectionConfig } from '../shared.ts'
import type { ConfigStore } from './config-store.ts'
import type { LocaleKey } from './locales.ts'
import { ModelPicker, type ModelCatalogAccess } from './ModelPicker.tsx'
import { PlanMarkdown } from './PlanMarkdown.tsx'
import type { PendingQuestionLike, PlanReview } from './plan-review.ts'
import type { SessionLabelStore } from './session-label-store.ts'
import { IconEdit } from './UiGlyphs.tsx'
import css from './styles.module.css'

export interface PlanReviewPanelProps {
  pending: PendingQuestionLike<SessionId>
  review: PlanReview
  store: ConfigStore
  labels: SessionLabelStore
  access: ModelCatalogAccess
  t: (key: LocaleKey, params?: Record<string, string>) => string
}

function tooltip(description: string | undefined): { title?: string } {
  return description === undefined ? {} : { title: description }
}

export function PlanReviewPanel({
  pending, review, store, labels, access, t,
}: PlanReviewPanelProps) {
  const snap = useSyncExternalStore(
    listener => store.subscribe(listener),
    () => store.getSnapshot(),
  )
  const settingsSelection = useMemo(
    () => resolveCustomSelection(snap.value.planExecute),
    [snap.value.planExecute],
  )

  const settingsReady = snap.status === 'ready' || snap.status === 'error'
  const [panelSelection, setPanelSelection] = useState<ModelSelectionConfig | undefined>(undefined)
  const [pickerReady, setPickerReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (!settingsReady || pickerReady) return
    let cancelled = false
    void (async () => {
      // Without a saved choice, the plan is carried out by the model from before planning.
      const selection = settingsSelection
        ?? await labels.fetchPlanPrior(pending.sessionId)
        ?? access.currentSelection(pending.sessionId)
      if (cancelled) return
      setPanelSelection(selection)
      setPickerReady(true)
    })()
    return () => { cancelled = true }
  }, [settingsReady, settingsSelection, pickerReady, labels, access, pending.sessionId])

  const settle = (send: () => Promise<void>): void => {
    setBusy(true)
    setError(null)
    void send().then(() => {
      if (mountedRef.current) setBusy(false)
    }).catch((cause: unknown) => {
      if (!mountedRef.current) return
      setBusy(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  const sendAnswer = async (label: string, onAnsweredFailed?: (cause: unknown) => Promise<void>): Promise<void> => {
    const isRpc = pending.snapshot?.().channel === 'rpc'
    try {
      await pending.answer({ answers: [{ id: review.id, selected: [label] }] })
    } catch (cause) {
      if (onAnsweredFailed) await onAnsweredFailed(cause)
      throw cause
    }
    if (isRpc) {
      // Do not roll back plan execution once answer() has succeeded.
      await pending.dismiss().catch(() => {})
    }
  }

  const approve = (): void => {
    settle(async () => {
      if (panelSelection === undefined) return sendAnswer(review.approve.label)
      await labels.setPlanExecution(pending.sessionId, panelSelection)
      await sendAnswer(review.approve.label, async () => {
        await labels.setPlanExecution(pending.sessionId, null).catch(() => {})
      })
    })
  }

  const decide = (label: string): void => {
    settle(() => sendAnswer(label))
  }

  const decline = review.decline

  return (
    <div className={css.frame} data-plan-review-key={pending.key} data-model-switch-plan="">
      <section className={css.card} aria-label={review.question} aria-busy={busy}>
        <div className={css.strip}>
          <span className={css.dot} aria-hidden="true" />
          {t('planHeader')}
        </div>
        <div className={css.body} data-plan-review-scroll="">
          <PlanMarkdown text={review.plan} />
        </div>
        <div className={css.footer}>
          <div className={css.feedback} role="status">{error}</div>
          <div className={css.actions}>
            <button
              type="button"
              className={`${css.planButton} ${css.planButtonGhost}`}
              disabled={busy}
              onClick={() => { settle(() => pending.dismiss()) }}
            >
              <IconEdit />
              {t('planDiscuss')}
            </button>
            {decline !== undefined && (
              <button
                type="button"
                className={`${css.planButton} ${css.planButtonOutline}`}
                {...tooltip(decline.description)}
                disabled={busy}
                onClick={() => { decide(decline.label) }}
              >
                {t('planDecline')}
              </button>
            )}
            <div className={css.planPicker} aria-label={t('planModelLabel')}>
              {pickerReady ? (
                <ModelPicker
                  sessionId={pending.sessionId}
                  access={access}
                  value={panelSelection}
                  disabled={busy}
                  t={t}
                  placement="top"
                  onChange={setPanelSelection}
                />
              ) : null}
            </div>
            <button
              type="button"
              className={`${css.planButton} ${css.planButtonPrimary}`}
              {...tooltip(review.approve.description)}
              disabled={busy || !pickerReady}
              onClick={approve}
            >
              {t('planApprove')}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
