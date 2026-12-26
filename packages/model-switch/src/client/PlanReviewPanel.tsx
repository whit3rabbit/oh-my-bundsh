/**
 * Enhanced plan-review panel with an execution model picker before Approve.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ClientRemote, SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import {
  resolveCustomSelection,
  resolvePlanExecuteSelection,
  type ModelSelectionConfig,
} from '../shared.ts'
import type { ConfigStore } from './config-store.ts'
import type { LocaleKey } from './locales.ts'
import { ModelPicker, type ModelCatalogAccess } from './ModelPicker.tsx'
import { executeWithTemporaryModel } from './plan-execution.ts'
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
  remote: ClientRemote
  access: ModelCatalogAccess
  t: (key: LocaleKey) => string
  isSessionRunning: (sessionId: SessionId) => boolean
}

function tooltip(description: string | undefined): { title?: string } {
  return description === undefined ? {} : { title: description }
}

async function selectModel(
  remote: ClientRemote,
  sessionId: SessionId,
  selection: ModelSelectionConfig,
): Promise<void> {
  const result = await remote.session.selectModel({
    sessionId,
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort === undefined
      ? {}
      : { reasoningEffort: selection.reasoningEffort }),
  })
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`)
  }
}

async function waitSessionIdle(
  sessionId: SessionId,
  isSessionRunning: (sessionId: SessionId) => boolean,
): Promise<void> {
  const sleep = (ms: number) => new Promise<void>(resolve => { window.setTimeout(resolve, ms) })
  const start = Date.now()
  while (!isSessionRunning(sessionId) && Date.now() - start < 2_000) {
    await sleep(100)
  }
  const busySince = Date.now()
  while (isSessionRunning(sessionId) && Date.now() - busySince < 10 * 60_000) {
    await sleep(250)
  }
}

export function PlanReviewPanel({
  pending, review, store, labels, remote, access, t, isSessionRunning,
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
    setPanelSelection(settingsSelection)
    setPickerReady(true)
  }, [settingsReady, settingsSelection, pickerReady])

  const settle = (send: () => Promise<void>): void => {
    setBusy(true)
    setError(null)
    void send().catch((cause: unknown) => {
      if (!mountedRef.current) return
      setBusy(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  const sendAnswer = async (label: string): Promise<void> => {
    const isRpc = pending.snapshot?.().channel === 'rpc'
    await pending.answer({ answers: [{ id: review.id, selected: [label] }] })
    if (isRpc) {
      await pending.dismiss()
    }
  }

  const approve = (): void => {
    settle(async () => {
      const prior = await labels.fetchPlanPrior(pending.sessionId)
      const live = access.currentSelection(pending.sessionId)
      const fallback = (await access.loadCatalog()).default
      const current = live ?? fallback
      const restoreTo = prior ?? current
      const effective = resolvePlanExecuteSelection(snap.value, panelSelection) ?? restoreTo

      if (effective === undefined) {
        await sendAnswer(review.approve.label)
        return
      }

      await executeWithTemporaryModel({
        current,
        restoreTo,
        selected: effective,
        setModel: selection => selectModel(remote, pending.sessionId, selection),
        waitUntilIdle: () => waitSessionIdle(pending.sessionId, isSessionRunning),
        execute: () => sendAnswer(review.approve.label),
        onRestoreError: (cause) => {
          console.warn('bundsh-model-switch: failed to restore main session model after plan execution', cause)
          if (!mountedRef.current) return
          const detail = cause instanceof Error ? cause.message : String(cause)
          setError(`${t('restoreError')}: ${detail}`)
        },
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
