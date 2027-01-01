/**
 * Client access to the local `/_dsh/bundsh-model-switch/session-labels` route.
 * Polling runs only while at least one subagent header badge is mounted.
 */

import { PLAN_EXECUTION_ROUTE, SESSION_LABELS_ROUTE } from '../label.ts'
import type { ModelSelectionConfig } from '../shared.ts'

export type SessionLabelMap = Readonly<Record<string, string>>
export type PlanPriorMap = Readonly<Record<string, ModelSelectionConfig>>

interface Snapshot {
  value: SessionLabelMap
  planPrior: PlanPriorMap
  error: string | null
  version: number
}

interface LabelsPayload {
  ok?: boolean
  value?: SessionLabelMap
  planPrior?: PlanPriorMap
}

export class SessionLabelStore {
  private snap: Snapshot = { value: {}, planPrior: {}, error: null, version: 0 }
  private lastKey = ''
  private refreshSeq = 0
  private readonly listeners = new Set<() => void>()
  private timer: number | undefined
  private refs = 0
  private intervalMs = 2000
  private abort: AbortController | undefined
  private onVisibility: (() => void) | undefined

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getSnapshot = (): Snapshot => this.snap

  start(intervalMs = 2000): void {
    this.intervalMs = intervalMs
    this.refs += 1
    if (this.refs > 1) return
    const schedule = (): void => {
      if (this.refs === 0 || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      if (this.timer !== undefined) window.clearTimeout(this.timer)
      this.timer = window.setTimeout(() => {
        this.timer = undefined
        void this.refresh().finally(() => { schedule() })
      }, this.intervalMs)
    }
    this.onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (this.timer !== undefined) { window.clearTimeout(this.timer); this.timer = undefined }
        this.abort?.abort()
      } else {
        void this.refresh().finally(() => { schedule() })
      }
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility)
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      void this.refresh().finally(() => { schedule() })
    }
  }

  stop(): void {
    this.refs = Math.max(0, this.refs - 1)
    if (this.refs > 0) return
    if (this.timer !== undefined) {
      window.clearTimeout(this.timer)
      this.timer = undefined
    }
    this.abort?.abort()
    this.abort = undefined
    if (this.onVisibility && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility)
      this.onVisibility = undefined
    }
  }

  async refresh(): Promise<void> {
    const seq = ++this.refreshSeq
    this.abort?.abort()
    const controller = new AbortController()
    this.abort = controller
    try {
      const response = await fetch(SESSION_LABELS_ROUTE, { credentials: 'same-origin', signal: controller.signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const body = await response.json() as LabelsPayload
      if (body.ok !== true || body.value === undefined) {
        throw new Error('invalid session-labels payload')
      }
      if (seq !== this.refreshSeq || controller.signal.aborted) return
      const planPrior = body.planPrior ?? {}
      const key = JSON.stringify([body.value, planPrior, null])
      if (key === this.lastKey) return
      this.lastKey = key
      this.snap = {
        value: body.value,
        planPrior,
        error: null,
        version: this.snap.version + 1,
      }
      this.emit()
    } catch (cause: unknown) {
      if (seq !== this.refreshSeq || controller.signal.aborted) return
      const error = cause instanceof Error ? cause.message : String(cause)
      const key = JSON.stringify([this.snap.value, this.snap.planPrior, error])
      if (key === this.lastKey) return
      this.lastKey = key
      this.snap = {
        ...this.snap,
        error,
        version: this.snap.version + 1,
      }
      this.emit()
    }
  }

  /** One-shot lookup of the pre-plan model for a session entering execution. */
  async fetchPlanPrior(sessionId: string): Promise<ModelSelectionConfig | undefined> {
    try {
      const response = await fetch(SESSION_LABELS_ROUTE, { credentials: 'same-origin' })
      if (!response.ok) return undefined
      const body = await response.json() as LabelsPayload
      if (body.ok !== true) return undefined
      return body.planPrior?.[sessionId]
    } catch {
      return undefined
    }
  }

  /** Let `selection` carry out the plan under review, or take that back with `null`. */
  async setPlanExecution(sessionId: string, selection: ModelSelectionConfig | null): Promise<void> {
    const response = await fetch(PLAN_EXECUTION_ROUTE, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, selection }),
    })
    const body = await response.json().catch(() => undefined) as { ok?: boolean; error?: string } | undefined
    if (body?.ok !== true) throw new Error(body?.error ?? `HTTP ${response.status}`)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}
