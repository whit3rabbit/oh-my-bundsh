/** Typed HTTP client for /api/bundsh-skills-manager/* endpoints. */

const API_PREFIX = '/api/bundsh-skills-manager'
const MARKER_HEADER = 'x-bundsh-skills-manager'

function resolveUrl(path: string): string {
  const full = `${API_PREFIX}${path}`
  if (typeof window === 'undefined') return full
  const base = window.location.pathname.replace(/\/[^/]*$/u, '/')
  const trimmed = full.startsWith('/') ? full.slice(1) : full
  return new URL(trimmed, `${window.location.origin}${base}`).toString()
}

interface Envelope<T> {
  ok: boolean
  data?: T
  error?: string
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  // The browser says only "Failed to fetch" or "Load failed", which tells nobody that bundsh ended.
  const response = await fetch(resolveUrl(path), { credentials: 'same-origin', ...init }).catch(() => {
    throw new Error('bundsh is not running, or this page cannot reach it. Start it again, then choose Refresh. If that does not help, open the address that bundsh prints.')
  })
  // Also the answer while bundsh starts, before its sign-in is ready.
  if (response.status === 401) throw new Error('bundsh does not accept the sign-in of this page. If it has just started, wait a moment, then choose Refresh. Otherwise open the address that it prints.')
  const payload = (await response.json().catch(() => undefined)) as Envelope<T> | undefined
  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.error ?? `Request failed (${response.status}).`)
  }
  return payload.data as T
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'GET' })
}

export function apiPost<T>(path: string, body: unknown = {}): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [MARKER_HEADER]: '1',
    },
    body: JSON.stringify(body),
  })
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'))
    reader.readAsDataURL(file)
  })
}
