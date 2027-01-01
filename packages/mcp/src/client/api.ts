/** Asks the routes of the plugin. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { say } from './locales.ts'
import { FOUND_ROUTE, MARKER_HEADER, STATE_ROUTE, type AppServers, type State } from '../shared.ts'

const POLL_MS = 2_000

export class RequestError extends Error {
  /** `conflict` means that the servers changed since the page read them. */
  constructor(message: string, readonly conflict: boolean) { super(message) }
}

/** The browser says only "Failed to fetch" or "Load failed", which tells nobody that bundsh ended. */
async function ask(route: string, init: RequestInit): Promise<Response> {
  try { return await fetch(route, { credentials: 'same-origin', ...init }) } catch {
    throw new RequestError(say('notRunning'), false)
  }
}

async function answer<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string }
  // Also the answer while bundsh starts, before its sign-in is ready.
  if (response.status === 401) throw new RequestError(say('signInRefused'), false)
  if (!response.ok) throw new RequestError(body.error ?? say('engineAnswered', { status: response.status }), response.status === 409)
  return body
}

export async function post<T = object>(route: string, body: object): Promise<T> {
  return answer<T>(await ask(route, {
    method: 'POST', headers: { 'content-type': 'application/json', [MARKER_HEADER]: '1' }, body: JSON.stringify(body),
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
      const next = await answer<State>(await ask(STATE_ROUTE, {}))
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

export interface Found { apps: readonly AppServers[] | undefined; error: string | undefined; look(): Promise<void> }

/** The servers of other apps. Read once, and again when the person asks or bundsh is back, because the files belong to those apps. */
export function useFound(offline: boolean): Found {
  const [apps, setApps] = useState<readonly AppServers[]>()
  const [error, setError] = useState<string>()
  const look = useCallback(async (): Promise<void> => {
    try {
      setApps((await post<{ apps: AppServers[] }>(FOUND_ROUTE, {})).apps)
      setError(undefined)
    } catch (failure) { setError(messageOf(failure)) }
  }, [])
  useEffect(() => { if (!offline) void look() }, [look, offline])
  return { apps, error, look }
}
