import { CLIENT_MARKER_HEADER } from '../shared.ts'
import { say } from './locales.ts'

export class ApiError extends Error {
  constructor(message: string, readonly retryable = true) { super(message) }
}

export async function post<T>(route: string, body: unknown): Promise<T> {
  const response = await fetch(route, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', [CLIENT_MARKER_HEADER]: '1' }, body: JSON.stringify(body) })
  if (response.ok) return await response.json() as T
  const { error, retryable } = await response.json().catch(() => ({})) as { error?: string; retryable?: boolean }
  throw new ApiError(error ?? say('engineAnswered', { status: response.status }), retryable !== false)
}
export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
