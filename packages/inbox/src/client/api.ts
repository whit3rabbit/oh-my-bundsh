import { CLIENT_MARKER_HEADER } from '../shared.ts'

export async function post<T>(route: string, body: unknown): Promise<T> {
  const response = await fetch(route, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', [CLIENT_MARKER_HEADER]: '1' }, body: JSON.stringify(body) })
  if (response.ok) return await response.json() as T
  const { error } = await response.json().catch(() => ({})) as { error?: string }
  throw new Error(error ?? `The engine answered ${response.status}.`)
}
export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
