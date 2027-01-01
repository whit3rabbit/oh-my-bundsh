/** Which languages are installed, and which one is spoken. The button and the settings page share it. */
import { HEADER, languageOf, modelOf, ROUTE, SPEECH_NS, type ModelState, type SpeechState } from '../shared.ts'

export interface SpeechRemote {
  settings: {
    mutate(ns: string, ops: ({ op: 'set'; path: string[]; value: unknown } | { op: 'unset'; path: string[] })[], revision: number | undefined):
    Promise<{ ok: true } | { ok: false; error: { message: string } }>
  }
}

export interface LocaleState { getSnapshot(): { readonly active: string }; subscribe(listener: () => void): () => void }

export interface Snapshot {
  /** Undefined until the engine half has answered. */
  readonly state: SpeechState | undefined
  /** Someone else's session: a guest has no models here. */
  readonly refused: boolean
  /** What was spoken of last went wrong. */
  readonly failed: boolean
  /** The language tag in use. */
  readonly language: string
  /** That of the page, for `language` while nothing is chosen. */
  readonly pageLanguage: string
}

const POLL_MS = 400

export class SpeechStore {
  #snapshot: Snapshot
  readonly #listeners = new Set<() => void>()
  #poll: ReturnType<typeof setTimeout> | undefined
  #closed = false
  readonly #stopLocale: () => void

  constructor(private readonly remote: SpeechRemote, private readonly locale: LocaleState) {
    const pageLanguage = languageOf(locale.getSnapshot().active)
    this.#snapshot = { state: undefined, refused: false, failed: false, language: pageLanguage, pageLanguage }
    this.#stopLocale = locale.subscribe(() => { this.#set({}) })
  }

  getSnapshot = (): Snapshot => this.#snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  modelFor(language: string): ModelState | undefined {
    return this.#snapshot.state?.models[modelOf(language) ?? '']
  }

  async refresh(): Promise<void> { await this.#ask('GET', 'state') }
  async download(id: string): Promise<void> { await this.#ask('POST', `download/${id}`) }
  async cancel(id: string): Promise<void> { await this.#ask('POST', `cancel/${id}`) }
  async remove(id: string): Promise<void> { await this.#ask('POST', `remove/${id}`) }

  /** @param language - a tag, or an empty text for that of the page. Rejects when it cannot be saved. */
  async choose(language: string): Promise<void> {
    const result = await this.remote.settings.mutate(SPEECH_NS, [language === '' ? { op: 'unset', path: ['language'] } : { op: 'set', path: ['language'], value: language }], undefined)
    if (!result.ok) throw new Error(result.error.message)
    await this.refresh()
  }

  close(): void {
    this.#closed = true
    clearTimeout(this.#poll)
    this.#stopLocale()
  }

  async #ask(method: 'GET' | 'POST', path: string): Promise<void> {
    clearTimeout(this.#poll)
    try {
      const response = await fetch(`${ROUTE}/${path}`, { method, credentials: 'same-origin', headers: { [HEADER]: '1' } })
      if (response.ok) this.#set({ state: await response.json() as SpeechState, refused: false, failed: false })
      else this.#set({ refused: response.status === 403, failed: true })
    } catch { this.#set({ failed: true }) }
    // A download goes on in the engine, so only this tells how far it is.
    const busy = Object.values(this.#snapshot.state?.models ?? {}).some(({ received }) => received !== undefined)
    if (busy && !this.#closed) {
      clearTimeout(this.#poll)
      this.#poll = setTimeout(() => { void this.refresh() }, POLL_MS)
    }
  }

  #set(change: Partial<Snapshot>): void {
    if (this.#closed) return
    const next = { ...this.#snapshot, ...change, pageLanguage: languageOf(this.locale.getSnapshot().active) }
    const chosen = next.state?.language ?? ''
    // A file can name a language that there is no model for.
    this.#snapshot = { ...next, language: modelOf(chosen) === undefined ? next.pageLanguage : chosen }
    for (const listener of this.#listeners) listener()
  }
}
