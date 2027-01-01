/** Requests to the plugin's half in the engine. */
import type { Choice } from '../background.ts'
import type { Active, Preview, State, ThemeCard } from '../library.ts'
import { say } from './locales.ts'

export interface ThemeFile { name: string; text: string }

/** The page may be served below a path, by a proxy. */
function address(path: string): string {
  const base = window.location.pathname.replace(/\/[^/]*$/u, '/')
  return new URL(`api/bundsh-themes/${path}`, `${window.location.origin}${base}`).toString()
}
export const pictureUrl = (id: string): string => address(`background?id=${encodeURIComponent(id)}`)

async function request<T>(path: string, body?: unknown): Promise<T> {
  const bytes = body instanceof Blob
  const response = await fetch(address(path), {
    credentials: 'same-origin',
    ...body !== undefined && { method: 'POST', headers: { 'content-type': bytes ? 'application/octet-stream' : 'application/json', 'x-bundsh-themes': '1' }, body: bytes ? body : JSON.stringify(body) },
  })
  const answer = await response.json().catch(() => undefined) as { ok: boolean; data: T; error?: string } | undefined
  if (!response.ok || !answer?.ok) throw new Error(answer?.error ?? say('requestFailed', { status: response.status }))
  return answer.data
}

/** Saves one choice after the other. The engine does not promise to write two requests in the order they came, and then the older one could stay. */
let choosing: Promise<unknown> = Promise.resolve()
function choose(choice: Choice | null): Promise<Choice> {
  const saved = choosing.then(() => request<Choice>('choose', { choice }))
  choosing = saved.catch(() => {})
  return saved
}

export const api = {
  state: () => request<State>('state'),
  select: (id: string | null) => request<Active>('select', { id }),
  /** `null` is the default. */
  choose,
  addPicture: (bytes: Blob) => request<{ id: string }>('picture', bytes),
  inspect: (files: ThemeFile[]) => request<Preview>('inspect', { files }),
  save: (files: ThemeFile[]) => request<ThemeCard>('import', { files }),
  remove: (id: string) => request<unknown>('delete', { id }),
  export: (id: string, format: string) => request<{ name: string; text: string }>('export', { id, format }),
}
