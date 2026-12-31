/**
 * The plumbing every hand-written sign-in flow shares: PKCE, the one-shot
 * loopback listener for providers whose redirect is a fixed local port, the
 * polling loop for device-style grants, and a fetch that always times out.
 *
 * Flows only ever talk to their own provider's hosts from here, and only while
 * an attempt or a renewal is running. Nothing in this file runs at startup.
 */

import { createHash, randomBytes } from 'node:crypto'

/** Milliseconds one network call in a flow may take. */
const FETCH_TIMEOUT_MS = 15_000

/** A PKCE pair as RFC 7636 spells it: verifier plain, challenge as its SHA-256 in base64url. */
export interface PkcePair {
  readonly verifier: string
  readonly challenge: string
}

const BASE64URL = (bytes: Buffer): string => bytes.toString('base64url')

/** A fresh verifier and its S256 challenge. `bytes` defaults to 32, the RFC's minimum. */
export function pkcePair(bytes = 32): PkcePair {
  const verifier = BASE64URL(randomBytes(bytes))
  return { verifier, challenge: BASE64URL(createHash('sha256').update(verifier).digest()) }
}

/** An unguessable state value for one attempt. */
export function randomState(): string {
  return BASE64URL(randomBytes(16))
}

/** A fetch that always stops: on its own timeout, or with the attempt's signal. */
export async function flowFetch(url: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<Response> {
  const signals = [AbortSignal.timeout(FETCH_TIMEOUT_MS), ...(init.signal !== undefined ? [init.signal] : [])]
  return await fetch(url, { ...init, signal: signals.length === 1 ? signals[0] : AbortSignal.any(signals) })
}

/** One JSON call. A failure names the endpoint's own reason, never its raw text, which can repeat a token. */
export async function flowJson<T>(url: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<T> {
  const response = await flowFetch(url, {
    ...init,
    headers: { accept: 'application/json', ...init.headers },
  })
  const body = await response.json().catch(() => undefined) as unknown
  const host = new URL(url).host
  if (!response.ok) {
    const reason = oauthErrorMessage(typeof body === 'object' && body !== null ? body as Record<string, unknown> : undefined, '')
    throw new Error(`${host} answered ${response.status}${reason === '' ? '' : `: ${reason.slice(0, 300)}`}`)
  }
  if (body === undefined) throw new Error(`${host} answered with something that is not JSON`)
  return body as T
}

/** One URL-encoded form POST, the shape every OAuth token endpoint speaks. */
export async function postForm<T>(url: string, body: Record<string, string>, init: RequestInit & { signal?: AbortSignal } = {}): Promise<T> {
  return await flowJson<T>(url, {
    ...init,
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...init.headers },
    body: new URLSearchParams(body).toString(),
  })
}

const PAGE = (title: string, text: string): Response => new Response(
  `<!doctype html><meta charset="utf-8"><title>${title}</title>`
  + '<body style="font:16px system-ui;text-align:center;padding-top:4rem">'
  + `<p><strong>${title}</strong></p><p>${text}</p>`,
  { headers: { 'content-type': 'text/html; charset=utf-8' } },
)

/**
 * Listen on `127.0.0.1` for the provider's redirect, and hand back its query.
 * Providers pin the port when they registered the redirect with it. Any program or
 * website can call this address, so only a callback with this attempt's `state`
 * counts, and any other leaves the sign-in waiting. The listener stops when that
 * callback arrives, when the attempt is cancelled, or after five minutes.
 */
export function listenOnce(port: number, state: string, signal: AbortSignal): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('The attempt was cancelled.'))
      return
    }
    let server: Bun.Server<undefined>
    try {
      server = Bun.serve({
        port,
        hostname: '127.0.0.1',
        idleTimeout: 30,
        fetch: (request) => {
          const { pathname, searchParams: query } = new URL(request.url)
          if (pathname !== '/callback' || query.get('state') !== state) return new Response('Not found\n', { status: 404 })
          const error = query.get('error')
          if (error !== null) {
            finish(() => reject(new Error(`The provider refused the sign-in: ${query.get('error_description') ?? error}`)))
            return PAGE('Not signed in', 'The provider refused the sign-in. You can close this page and go back to bundsh.')
          }
          finish(() => resolve(query))
          // The code still has to be exchanged, so this page cannot say that it worked.
          return PAGE('Almost done', 'You can close this page. bundsh finishes the sign-in and shows the result.')
        },
      })
    } catch {
      reject(new Error(`Port ${port} on this computer is in use, and the provider only sends you back to that one. Close the program that uses it and try again.`))
      return
    }
    const finish = (run: () => void): void => {
      signal.removeEventListener('abort', cancel)
      clearTimeout(timer)
      // A graceful stop: the page above still has to reach the browser.
      void server.stop()
      run()
    }
    const cancel = (): void => finish(() => reject(new Error('The attempt was cancelled.')))
    const timer = setTimeout(() => finish(() => reject(new Error('No sign-in came back within five minutes.'))), 300_000)
    timer.unref?.()
    signal.addEventListener('abort', cancel, { once: true })
  })
}

/** The provider's final no. Anything else that goes wrong while polling is only a "not yet". */
export class SignInRefused extends Error {}

/** A wait that ends early when the attempt is cancelled. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const done = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}

/**
 * Run one poll step until it answers with a value, the attempt is cancelled, or
 * the deadline passes. `step` returning undefined means "not yet", and so does an
 * error that is no {@link SignInRefused}: a lost connection must not end a sign-in
 * that the user is just approving.
 */
export async function pollUntil<T>(
  step: () => Promise<T | undefined>,
  options: { signal: AbortSignal; intervalMs: number; timeoutMs: number },
): Promise<T> {
  const deadline = Date.now() + options.timeoutMs
  let trouble = ''
  for (;;) {
    if (options.signal.aborted) throw new Error('The attempt was cancelled.')
    try {
      const found = await step()
      if (found !== undefined) return found
      trouble = ''
    } catch (error) {
      if (error instanceof SignInRefused) throw error
      trouble = ` The last try failed: ${error instanceof Error ? error.message : String(error)}`
    }
    if (Date.now() >= deadline) throw new Error(`The sign-in did not finish in time.${trouble}`)
    await pause(options.intervalMs, options.signal)
  }
}

/** Whether a status says that the server has trouble, not that it refused. */
export const isTrouble = (status: number): boolean => status === 408 || status === 429 || status >= 500

/** Read an error description out of an OAuth error body, when the endpoint sent one. */
export function oauthErrorMessage(body: Record<string, unknown> | undefined, fallback: string): string {
  const description = body?.error_description ?? body?.error ?? body?.message
  return typeof description === 'string' && description.length > 0 ? description : fallback
}

/**
 * How long a renewed token counts as good when the provider does not say. The old expiry has passed, so keeping it
 * would renew the token again for every message.
 */
export const UNKNOWN_LIFETIME_SECONDS = 300

/** Remaining lifetime in seconds of an access token, read from its JWT `exp` claim. Nothing is decided by it, so no signature is checked. */
export function jwtExpiresIn(accessToken: string, nowMs = Date.now()): number | undefined {
  const parts = accessToken.split('.')
  if (parts.length < 2 || parts[1] === '') return undefined
  try {
    const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as { exp?: unknown } | null
    const exp = Number(payload?.exp)
    if (!Number.isFinite(exp)) return undefined
    const remaining = Math.floor(exp - nowMs / 1000)
    return remaining > 0 ? remaining : undefined
  } catch {
    return undefined
  }
}
