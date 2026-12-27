/** Requests to the plugin's half in the engine. */
import type { Compiled } from '../palette.ts'
import type { Preview, State, ThemeCard } from '../library.ts'

export interface ThemeFile { name: string; text: string }

async function request<T>(path: string, body?: unknown): Promise<T> {
  // The page may be served below a path, by a proxy.
  const base = window.location.pathname.replace(/\/[^/]*$/u, '/')
  const response = await fetch(new URL(`api/bundsh-themes/${path}`, `${window.location.origin}${base}`).toString(), {
    credentials: 'same-origin',
    ...body !== undefined && { method: 'POST', headers: { 'content-type': 'application/json', 'x-bundsh-themes': '1' }, body: JSON.stringify(body) },
  })
  const answer = await response.json().catch(() => undefined) as { ok: boolean; data: T; error?: string } | undefined
  if (!response.ok || !answer?.ok) throw new Error(answer?.error ?? `The request failed (${response.status}).`)
  return answer.data
}

export const api = {
  state: () => request<State>('state'),
  select: (id: string | null) => request<{ active: Compiled | null }>('select', { id }),
  inspect: (files: ThemeFile[]) => request<Preview>('inspect', { files }),
  save: (files: ThemeFile[]) => request<ThemeCard>('import', { files }),
  remove: (id: string) => request<unknown>('delete', { id }),
  export: (id: string, format: string) => request<{ name: string; text: string }>('export', { id, format }),
}
