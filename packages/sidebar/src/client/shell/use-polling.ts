/**
 * The sidebar's ONE polling loop: every timed client fetch — subagent live
 * previews, side-chat transcript deltas, git status, session ops — funnels
 * here so the cancellation-safety rules are written once instead of four
 * times. The contract every poller gets:
 *
 * - While `enabled`, the task runs on the chosen cadence; the loop restarts
 *   (and the old one is torn down) whenever `enabled`, the task identity, or
 *   any option primitive changes — callers express "scope changed" through
 *   the task's `useCallback` deps, exactly like an effect's dep array.
 * - Each enabled run owns ONE AbortSignal for its whole lifetime; teardown
 *   (unmount, `enabled` flip, identity change) aborts it AND stops all
 *   scheduling. A task whose fetch settles late must check the signal
 *   before writing state: an aborted fetch is NOT guaranteed to reject
 *   (the transport may deliver the response anyway), so the signal is the
 *   only reliable staleness guard.
 * - A rejected task never breaks the loop — the scheduler swallows it and
 *   the next tick retries. Sites that surface errors (setError banners and
 *   friends) do so inside the task body; the scheduler always stays silent.
 */
import { useEffect } from 'react'

/** One poll tick. See the module doc for the signal contract. */
export type PollingTask = (signal: AbortSignal) => Promise<void>

export interface UsePollingOptions {
  /** Tick cadence in milliseconds. */
  intervalMs: number
  /**
   * Scheduling mode. `'fixed-interval'` (default) fires ticks on a plain
   * `setInterval` cadence — an in-flight task never delays the next tick,
   * overlapping tasks guard their own writes (abort controllers or
   * generation counters inside the task). `'self-scheduling'` arms the next
   * tick only after the previous task settles: at most ONE request in
   * flight, ever, so a slow host never sees request storms.
   */
  mode?: 'fixed-interval' | 'self-scheduling'
  /**
   * Run one task immediately when the poller (re)starts, before the first
   * scheduled tick.
   */
  immediate?: boolean
  /** Pause polling while `document.visibilityState === 'hidden'`. Defaults to true. */
  pauseWhenHidden?: boolean
}

export function usePolling(
  enabled: boolean,
  task: PollingTask,
  { intervalMs, mode = 'fixed-interval', immediate = false, pauseWhenHidden = true }: UsePollingOptions,
): void {
  useEffect(() => {
    if (!enabled)
      return
    let stopped = false
    let controller: AbortController | undefined
    let timer: number | undefined
    let generation = 0

    const stopLoop = (): void => {
      generation += 1
      if (timer !== undefined) {
        if (mode === 'self-scheduling')
          window.clearTimeout(timer)
        else
          window.clearInterval(timer)
        timer = undefined
      }
      controller?.abort()
      controller = undefined
    }

    const startLoop = (runNow: boolean): void => {
      stopLoop()
      if (stopped)
        return
      if (pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden')
        return
      const myGen = generation
      const activeController = new AbortController()
      controller = activeController
      if (mode === 'self-scheduling') {
        const tick = async (): Promise<void> => {
          if (stopped || myGen !== generation)
            return
          try {
            await task(activeController.signal)
          }
          catch {
            // A failed poll keeps the last view; the next tick retries.
          }
          if (!stopped && myGen === generation)
            timer = window.setTimeout(() => { void tick() }, intervalMs)
        }
        if (runNow)
          void tick()
        else timer = window.setTimeout(() => { void tick() }, intervalMs)
        return
      }
      const run = (): void => {
        if (stopped || myGen !== generation)
          return
        // A failed tick keeps the last view; the next tick retries.
        task(activeController.signal).catch(() => {})
      }
      if (runNow)
        run()
      timer = window.setInterval(run, intervalMs)
    }

    startLoop(immediate)
    const onVisibility = (): void => {
      if (!pauseWhenHidden)
        return
      if (document.visibilityState === 'hidden')
        stopLoop()
      else
        startLoop(true)
    }
    if (pauseWhenHidden && typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stopped = true
      if (pauseWhenHidden && typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onVisibility)
      stopLoop()
    }
    // Option primitives only: a churned options object must not restart the loop.
  }, [
    enabled,
    task,
    intervalMs,
    mode,
    immediate,
    pauseWhenHidden,
  ])
}
