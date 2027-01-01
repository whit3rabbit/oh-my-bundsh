/** Asks the routes of the plugin. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { MARKER_HEADER, STATE_ROUTE, type State } from '../shared.ts'

const POLL_MS = 2_000

export class RequestError extends Error {
  /** `conflict` means that the servers changed since the page read them. */
  constructor(message: string, readonly conflict: boolean) { super(message) }
}

async function answer<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new RequestError(body.error ?? `The engine answered ${response.status}.`, response.status === 409)
  return body
}

export async function post<T = object>(route: string, body: object): Promise<T> {
  return answer<T>(await fetch(route, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', [MARKER_HEADER]: '1' }, body: JSON.stringify(body),
  }))
}

export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

export interface Live { state: State | undefined; error: string | undefined; refresh(): Promise<State | undefined> }

/** The servers, read again every two seconds while someone can see them. */
export function useServers(): Live {
  const [state, setState] = useState<State>()
  const [error, setError] = useState<string>()
  // An older answer may arrive after a newer one, and would show a change as undone.
  const latest = useRef(0)
  const refresh = useCallback(async (): Promise<State | undefined> => {
    const turn = latest.current += 1
    try {
      const next = await answer<State>(await fetch(STATE_ROUTE, { credentials: 'same-origin' }))
      if (turn === latest.current) {
        setState(next)
        setError(undefined)
      }
      return next
    } catch (failure) {
      if (turn === latest.current) setError(messageOf(failure))
      return undefined
    }
  }, [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let ended = false
    let inFlight = false
    let pending = false
    let hidden = document.visibilityState === 'hidden'
    const look = async (): Promise<void> => {
      clearTimeout(timer)
      timer = undefined
      if (ended || hidden) return
      if (inFlight) {
        pending = true
        return
      }
      inFlight = true
      try {
        await refresh()
      } finally {
        inFlight = false
      }
      if (ended || hidden) return
      if (pending) {
        pending = false
        void look()
        return
      }
      timer = setTimeout(() => { void look() }, POLL_MS)
    }
    const changed = (): void => {
      hidden = document.visibilityState === 'hidden'
      clearTimeout(timer)
      timer = undefined
      if (!hidden) void look()
    }
    void look()
    document.addEventListener('visibilitychange', changed)
    return () => {
      ended = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', changed)
    }
  }, [refresh])
  return { state, error, refresh }
}
