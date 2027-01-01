import { say } from './locales.ts'

/** Asks the engine half. Throws with its words. */
export async function ask<T>(route: string, body?: object): Promise<T> {
  const response = await fetch(route, body === undefined
    ? { credentials: 'same-origin' }
    : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const answer = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(answer.error ?? say('engineAnswered', { status: response.status }))
  return answer
}

export const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)
