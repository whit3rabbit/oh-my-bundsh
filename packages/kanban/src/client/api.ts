/** Talks to the plugin's routes. */
import { useEffect, useState } from 'react'
import { CARD_ROUTE, CHANGE_ROUTE, CLIENT_MARKER_HEADER, STREAM_ROUTE, type CardDetail, type Change, type Snapshot } from '../shared.ts'
import { say } from './locales.ts'

const RETRY_MS = 5_000

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

async function answer<T>(response: Response): Promise<T> {
  if (response.ok) return await response.json() as T
  const { error } = await response.json().catch(() => ({})) as { error?: string }
  throw new ApiError(error ?? say('engineAnswered', { status: response.status }), response.status)
}

export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** What the page needs of an answer: the token of `mcp-on`, which is never shown again, and the revision that an `edit` or a `move` made. */
export interface Answer { token?: string; revision?: number }

export async function send(change: Change): Promise<Answer> {
  return answer(await fetch(CHANGE_ROUTE, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', [CLIENT_MARKER_HEADER]: '1' }, body: JSON.stringify(change),
  }))
}

export async function read(id: number): Promise<CardDetail> {
  return answer(await fetch(`${CARD_ROUTE}?id=${id}`, { credentials: 'same-origin' }))
}

/** The engine looks into the file for other processes while a stream is open, so a hidden page closes its own. */
function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden')
  useEffect(() => {
    const look = (): void => { setVisible(document.visibilityState !== 'hidden') }
    document.addEventListener('visibilitychange', look)
    return () => { document.removeEventListener('visibilitychange', look) }
  }, [])
  return visible
}

export interface Live { snapshot: Snapshot | undefined; connected: boolean }

export function useBoard(workspace: string | undefined): Live {
  const [live, setLive] = useState<Live & { of?: string | undefined }>({ snapshot: undefined, connected: true })
  const visible = useVisible()
  useEffect(() => {
    if (!visible) return
    let source: EventSource
    let timer: ReturnType<typeof setTimeout> | undefined
    const open = (): void => {
      source = new EventSource(`${STREAM_ROUTE}?${String(new URLSearchParams(workspace ? { workspace } : {}))}`)
      source.onmessage = ({ data }: MessageEvent<string>) => {
        try {
          setLive({ snapshot: JSON.parse(data) as Snapshot, connected: true, of: workspace })
        } catch { /* Ignore malformed stream frame. */ }
      }
      source.onerror = () => {
        setLive(before => ({ ...before, connected: false }))
        // The browser tries again after a lost connection, but not after an answer that is an error.
        if (source.readyState === EventSource.CLOSED) {
          clearTimeout(timer)
          timer = setTimeout(open, RETRY_MS)
        }
      }
    }
    open()
    return () => {
      clearTimeout(timer)
      source.close()
    }
  }, [visible, workspace])
  // Until the first answer about another workspace, no card of the last one may be shown, or clicked.
  return { connected: live.connected, snapshot: live.snapshot && live.of !== workspace ? { ...live.snapshot, cards: [] } : live.snapshot }
}
