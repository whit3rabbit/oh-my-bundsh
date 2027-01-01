/**
 * The page's half of a subscription sign-in: start attempts on our routes, poll
 * what they are doing, answer their questions, and end them. Pure transport and
 * state, no React, so tests can drive it directly.
 */

/** One attempt as the route reports it. Mirrors `AttemptView` of the server half. */
export interface AttemptState {
  readonly id: string
  readonly key: string
  readonly label: string
  readonly methods: readonly { id: string; label: string }[]
  readonly notices: readonly { message: string; url?: string; code?: string }[]
  readonly prompt:
    | {
        readonly kind: 'text' | 'secret' | 'select'
        readonly message: string
        readonly placeholder?: string
        readonly options?: readonly { id: string; label: string }[]
      }
    | undefined
  readonly outcome: 'running' | 'authorized' | 'cancelled' | 'failed'
  readonly error?: string
}

/** Who is signed in right now, per provider id. */
export type GrantStatus = Readonly<Record<string, {
  signedIn: boolean
  account?: string
  plan?: string
}>>

const jsonPost = async (route: string, body: object): Promise<Record<string, unknown>> => {
  const answer = await fetch(route, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  const data = await answer.json().catch(() => ({})) as Record<string, unknown>
  if (!answer.ok) throw new Error(typeof data.error === 'string' ? data.error : `The sign-in route answered ${String(answer.status)}.`)
  return data
}

/** Begin one attempt. Rejects with the route's message when it cannot start. */
export async function startAttempt(provider: string): Promise<string> {
  const data = await jsonPost('/api/bundsh-providers/oauth/start', { provider })
  if (typeof data.attemptId !== 'string') throw new Error('The sign-in did not start.')
  return data.attemptId
}

/** What an attempt is doing right now. Undefined once the route has forgotten it. */
export async function attemptState(id: string, signal?: AbortSignal): Promise<AttemptState | undefined> {
  const timeout = AbortSignal.timeout(5_000)
  const answer = await fetch(`/api/bundsh-providers/oauth/attempt?id=${encodeURIComponent(id)}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (answer.status === 404) return undefined
  if (!answer.ok) throw new Error(`The sign-in route answered ${String(answer.status)}.`)
  const data = await answer.json() as { attempt?: AttemptState }
  return data.attempt
}

/** Answer the open question. */
export async function answerAttempt(id: string, value: string): Promise<void> {
  await jsonPost('/api/bundsh-providers/oauth/answer', { id, value })
}

/** Withdraw one attempt. */
export async function cancelAttempt(id: string): Promise<void> {
  await jsonPost('/api/bundsh-providers/oauth/cancel', { id })
}

/** Forget one sign-in. */
export async function signOut(provider: string): Promise<void> {
  await jsonPost('/api/bundsh-providers/oauth/signout', { provider })
}

/** Store a credential the user already has. Rejects with the flow's own refusal. */
export async function importCredential(provider: string, value: string): Promise<void> {
  await jsonPost('/api/bundsh-providers/oauth/import', { provider, value })
}

/** Which grants exist. Never rejects; the page shows nothing rather than an error. */
export async function grantStatus(): Promise<GrantStatus> {
  try {
    const data = await jsonPost('/api/bundsh-providers/oauth/status', {})
    return (data.status ?? {}) as GrantStatus
  } catch {
    return {}
  }
}

/** How many polls in a row may fail before the page gives up on an attempt. */
const FAILED_POLLS = 10

/**
 * Watch one attempt until it is over or `signal` stops it. Each provider sets its own time limit, up to 15 minutes, so
 * the page has none. Undefined when the route no longer knows the attempt, such as after a restart.
 */
export async function watchAttempt(
  id: string,
  onState: (state: AttemptState) => void,
  options: { signal: AbortSignal; intervalMs?: number },
): Promise<AttemptState | undefined> {
  let failed = 0
  while (!options.signal.aborted) {
    try {
      const state = await attemptState(id, options.signal)
      failed = 0
      if (options.signal.aborted) return undefined
      if (state !== undefined) onState(state)
      if (state?.outcome !== 'running') return state
    } catch (error) {
      if (options.signal.aborted) return undefined
      if (++failed >= FAILED_POLLS) throw error
    }
    await new Promise<void>((wait) => {
      const onAbort = (): void => {
        clearTimeout(timer)
        wait()
      }
      const timer = setTimeout(() => {
        options.signal.removeEventListener('abort', onAbort)
        wait()
      }, options.intervalMs ?? 1_500)
      options.signal.addEventListener('abort', onAbort, { once: true })
    })
  }
  return undefined
}
