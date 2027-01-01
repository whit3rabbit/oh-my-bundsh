/** Files that the agent wants to read. The page decodes and recognizes them, and sends back the text. */
import { HEADER, ROUTE, type Answer } from '../shared.ts'
import { readMedia } from './audio.ts'
import { SpeechError } from './errors.ts'
import type { SpeechStore } from './store.ts'
import type { Transcriber } from './transcriber.ts'

const RETRY_MS = 5_000

/** @returns a function that stops it. */
export function serveJobs(load: (path: string, signal: AbortSignal) => Promise<ArrayBuffer>, store: SpeechStore, transcriber: Transcriber): () => void {
  const closing = new AbortController()
  const running = new Map<string, AbortController>()
  let events: EventSource | undefined
  let retry: ReturnType<typeof setTimeout> | undefined

  async function work(id: string, language: string | undefined): Promise<void> {
    const job = new AbortController()
    running.set(id, job)
    let answer: Answer
    try {
      // Another window may have changed it a moment ago.
      if (language === undefined) await store.refresh()
      const samples = await readMedia(new Blob([await load(`job/${id}`, job.signal)]), job.signal)
      const text = await transcriber.transcribe(samples, language ?? store.getSnapshot().language, { signal: job.signal })
      answer = text === '' ? { error: 'empty' } : { text }
    } catch (error) {
      answer = { error: error instanceof SpeechError ? error.kind : error instanceof Error ? error.message : String(error) }
    } finally { running.delete(id) }
    if (job.signal.aborted) return
    await fetch(`${ROUTE}/answer/${id}`, { method: 'POST', credentials: 'same-origin', headers: { [HEADER]: '1' }, body: JSON.stringify(answer) }).catch(() => {})
  }

  function connect(): void {
    if (closing.signal.aborted) return
    events = new EventSource(`${ROUTE}/jobs`)
    events.addEventListener('job', ({ data }) => {
      const { id, language } = JSON.parse(data as string) as { id: string; language?: string }
      void work(id, language)
    })
    events.addEventListener('cancel', ({ data }) => { running.get((JSON.parse(data as string) as { id: string }).id)?.abort() })
    events.onerror = () => {
      // It connects again by itself, unless the server refused. A guest of a shared session stays refused.
      if (events?.readyState !== EventSource.CLOSED) return
      void store.refresh().then(() => { if (!closing.signal.aborted && !store.getSnapshot().refused) retry = setTimeout(connect, RETRY_MS) })
    }
  }

  // A browser opens only six connections to one address, for all its tabs together. So one tab is enough, and the next
  // one takes over when it is closed. Pages over plain HTTP from another computer have no locks.
  const held = new Promise<void>((resolve) => { closing.signal.addEventListener('abort', () => { resolve() }) })
  const locks = (navigator as Partial<Navigator>).locks
  if (locks === undefined) connect()
  else locks.request('bundsh-speech', { signal: closing.signal }, () => { connect(); return held }).catch(() => {})
  return () => {
    closing.abort()
    clearTimeout(retry)
    events?.close()
    for (const job of running.values()) job.abort()
  }
}
