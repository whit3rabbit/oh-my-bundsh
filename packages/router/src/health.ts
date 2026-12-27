/** Remembers which models failed a moment ago. In memory only: after a restart each gets a new chance. */
import { keyOf, type Target } from './shared.ts'

const SECOND = 1_000
const MINUTE = 60 * SECOND

/** A key or an empty account stops every model of the provider. */
const WHOLE_PROVIDER = new Set(['AUTH', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', 'NO_ADAPTER', 'ACCOUNT_QUOTA', 'ACCOUNT_SIGN_IN_REQUIRED', 'ACCOUNT_TOKEN_INVALID'])
const ONE_MODEL = new Set(['QUOTA', 'RATE_LIMIT', 'UNKNOWN_MODEL', 'MODEL_UNSUPPORTED', 'HTTP_404', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'STREAM_CLOSED', 'EMPTY_RESPONSE'])
const BRIEF = new Set(['SERVER', 'TIMEOUT', 'TRANSPORT', 'STREAM_CLOSED', 'EMPTY_RESPONSE'])

/** What the user reads. The codes are the engine's. */
const WORDS: Readonly<Record<string, string>> = {
  AUTH: 'key refused', MISSING_CREDENTIAL: 'no key', INVALID_CREDENTIAL: 'key cannot be used', NO_ADAPTER: 'provider is not set up',
  ACCOUNT_QUOTA: 'quota used up', QUOTA: 'quota used up', RATE_LIMIT: 'rate limit', ACCOUNT_SIGN_IN_REQUIRED: 'not signed in', ACCOUNT_TOKEN_INVALID: 'not signed in',
  UNKNOWN_MODEL: 'model not found', MODEL_UNSUPPORTED: 'model not found', HTTP_404: 'model not found',
  SERVER: 'server error', TIMEOUT: 'timeout', TRANSPORT: 'cannot be reached', STREAM_CLOSED: 'connection lost', EMPTY_RESPONSE: 'empty answer',
  CONTEXT_WINDOW_EXCEEDED: 'conversation too long',
}
export const reasonOf = (code: string): string => WORDS[code] ?? code

/**
 * Whether another model may answer instead. Not after a refusal: asking around until one agrees is not for a plugin to
 * decide. Not after a request that is wrong in itself either, since each model would refuse it.
 */
export const canFallBack = (code: string): boolean => WHOLE_PROVIDER.has(code) || ONE_MODEL.has(code)

export class Health {
  private readonly until = new Map<string, number>()
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  failed(target: Target, failure: { readonly code: string; readonly providerRetryAfterMs?: number }): void {
    const { code, providerRetryAfterMs } = failure
    if (!canFallBack(code)) return
    const wait = providerRetryAfterMs !== undefined ? Math.min(providerRetryAfterMs, 60 * MINUTE)
      : BRIEF.has(code) ? 30 * SECOND
        : code === 'RATE_LIMIT' ? MINUTE
          : 10 * MINUTE
    this.until.set(WHOLE_PROVIDER.has(code) ? target.provider : keyOf(target), this.now() + wait)
  }

  worked(target: Target): void {
    this.until.delete(target.provider)
    this.until.delete(keyOf(target))
  }

  cooling(target: Target): boolean {
    return [target.provider, keyOf(target)].some(key => (this.until.get(key) ?? 0) > this.now())
  }
}
