/** Asks the engine again and again, but only while somebody can see the answer. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { STATE_ROUTE, type Brief, type State } from '../shared.ts'

const wordsOf = (reason: unknown): string => reason instanceof Error ? reason.message : String(reason)

async function read<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? `The engine answered ${response.status}.`)
  return body
}

/** Runs at once, then again some time after it ended, and stops while the page is hidden. */
function useRepeated(run: (signal: AbortSignal) => Promise<boolean>, ms: number): void {
  useEffect(() => {
    let stop: AbortController | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let errors = 0
    const end = (): void => {
      clearTimeout(timer)
      stop?.abort()
      stop = undefined
    }
    const look = (): void => {
      end()
      if (document.visibilityState === 'hidden') return
      const own = stop = new AbortController()
      const again = (): void => {
        void run(own.signal).then((ok) => {
          errors = ok ? 0 : Math.min(errors + 1, 5)
        }, () => {
          errors = Math.min(errors + 1, 5)
        }).finally(() => {
          if (!own.signal.aborted) {
            const delay = errors > 0 ? Math.min(ms * 2 ** errors, 30_000) : ms
            timer = setTimeout(again, delay)
          }
        })
      }
      again()
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      end()
    }
  }, [run, ms])
}

export function useBrief(): Brief {
  const [brief, setBrief] = useState<Brief>({ running: false, waiting: 0 })
  useRepeated(useCallback(async (signal) => {
    try {
      const next = await read<Brief>(await fetch(`${STATE_ROUTE}?brief=1`, { credentials: 'same-origin', signal }))
      setBrief(before => before.running === next.running && before.waiting === next.waiting ? before : next)
      return true
    } catch {
      /* The page shows errors. The icon stays as it was. */
      return false
    }
  }, []), 3_000)
  return brief
}

export interface Inspection {
  state: State | undefined
  /** The engine did not answer the last time. */
  lost: string | undefined
  busy: boolean
  /** False when it was refused. Then `error` says why. */
  send(route: string, body: object): Promise<boolean>
  error: string | undefined
}

export function useInspection(): Inspection {
  const [state, setState] = useState<State | undefined>(undefined)
  const [lost, setLost] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busyCount, setBusyCount] = useState(0)
  const busy = busyCount > 0
  const latest = useRef<State | undefined>(undefined)
  /** An answer that was on its way during a change is older than the change. */
  const sent = useRef(0)
  const take = (next: State): void => {
    latest.current = next
    setState(next)
  }
  useRepeated(useCallback(async (signal) => {
    const before = sent.current
    try {
      const response = await fetch(`${STATE_ROUTE}?since=${latest.current?.revision ?? ''}`, { credentials: 'same-origin', signal })
      if (response.status !== 204) {
        const next = await read<State>(response)
        if (sent.current === before) take(next)
      }
      setLost(undefined)
      return true
    } catch (reason) {
      if (!signal.aborted) setLost(wordsOf(reason))
      return false
    }
  }, []), 1_000)
  const send = useCallback(async (route: string, body: object): Promise<boolean> => {
    sent.current++
    setBusyCount(count => count + 1)
    setError(undefined)
    try {
      take(await read<State>(await fetch(route, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })))
      return true
    } catch (reason) {
      setError(wordsOf(reason))
      return false
    } finally {
      sent.current++
      setBusyCount(count => Math.max(0, count - 1))
    }
  }, [])
  return { state, lost, busy, send, error }
}
