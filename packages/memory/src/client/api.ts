/** Talks to the plugin's routes, and keeps what the rows below the answers of one session share. */
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, NOTES_ROUTE, SESSION_ROUTE, type Change, type Note, type Overview, type SessionNotes } from '../shared.ts'

/** While the background pass works, which takes up to a minute. */
const WORKING_MS = 3_000

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

async function answer<T>(response: Response): Promise<T> {
  if (response.ok) return await response.json() as T
  const { error } = await response.json().catch(() => ({})) as { error?: string }
  throw new ApiError(error ?? `HTTP ${response.status}`, response.status)
}

export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Both the page and the chat can be open, and show the same note. */
const listeners = new Set<() => void>()
export function onChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export async function send(change: Change): Promise<void> {
  try {
    await answer(await fetch(CHANGE_ROUTE, {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', [CLIENT_MARKER_HEADER]: '1' }, body: JSON.stringify(change),
    }))
  } finally {
    // Also after a refusal: it often means that the note is not as it was shown.
    for (const listener of listeners) listener()
  }
}

export const read = async (key: string): Promise<Overview> => answer(await fetch(`${NOTES_ROUTE}?key=${encodeURIComponent(key)}`, { credentials: 'same-origin' }))

/** The notes that one session saved. One request serves all of its rows. */
export class Saved {
  private notes: readonly Note[] = []
  private readonly rows = new Set<() => void>()
  private readonly openedAt = new Date().toISOString()
  private timer: ReturnType<typeof setTimeout> | undefined
  private stop: (() => void) | undefined
  /** When the background pass is due or working. */
  private waiting = false

  constructor(private readonly session: string) {}

  readonly current = (): readonly Note[] => this.notes

  /** Whether it was saved while the user was here, so that it is news. */
  isNew(note: Note): boolean { return note.updated > this.openedAt }

  /** Each row calls this when its turn ended. */
  readonly subscribe = (row: () => void): (() => void) => {
    this.rows.add(row)
    if (this.rows.size === 1) {
      const seen = (): void => { if (this.waiting && document.visibilityState !== 'hidden') this.soon(0) }
      document.addEventListener('visibilitychange', seen)
      const stop = onChanged(() => { this.soon(0) })
      this.stop = () => {
        document.removeEventListener('visibilitychange', seen)
        stop()
        clearTimeout(this.timer)
      }
    }
    // All rows of a session that was just opened come at once.
    this.soon(20)
    return () => {
      this.rows.delete(row)
      if (this.rows.size === 0) {
        this.stop?.()
        sessions.delete(this.session)
      }
    }
  }

  private soon(ms: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.load() }, ms)
  }

  private async load(): Promise<void> {
    try {
      const { notes, due } = await answer<SessionNotes>(await fetch(`${SESSION_ROUTE}?session=${encodeURIComponent(this.session)}`, { credentials: 'same-origin' }))
      if (this.rows.size === 0) return
      this.waiting = due !== undefined
      // A hidden page asks again when it is shown.
      if (due !== undefined && document.visibilityState !== 'hidden') this.soon(due + WORKING_MS)
      if (JSON.stringify(notes) === JSON.stringify(this.notes)) return
      this.notes = notes
      for (const row of this.rows) row()
    } catch { /* The next turn asks again. */ }
  }
}

const sessions = new Map<string, Saved>()
export function savedOf(session: string): Saved {
  let saved = sessions.get(session)
  if (!saved) sessions.set(session, saved = new Saved(session))
  return saved
}
