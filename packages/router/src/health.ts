/** Remembers which models failed a moment ago. In memory only: after a restart each gets a new chance. */
import type { LlmFailure } from '@deepseek-ai/dsh-llm'
import { keyOf, type Target } from './shared.ts'

const SECOND = 1_000
const MINUTE = 60 * SECOND

/**
 * A key or an empty account stops every model of the provider. QUOTA is not here: the engine also uses it for limits of
 * one model, such as those of Gemini, and does not say which kind it was.
 */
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

/**
 * What providers write when a 403 is about the message and not about the key. Whole phrases only: a refused key can speak
 * of a flagged account or a content policy too. Without repeated parts that overlap, because an error can be long.
 */
const REFUSED_CONTENT = new RegExp([
  // OpenRouter: moderation, the types of its errors, and a guardrail of the user.
  String.raw`\brequires moderation\b`, String.raw`\binput was flagged\b`, String.raw`\bflagged_input\b`,
  String.raw`\bcontent_policy_violation\b`, String.raw`\berror_type\W{1,8}refusal\b`, String.raw`\bprompt injection patterns detected\b`,
  // OpenAI
  String.raw`\bmisalignment_policy_violation\b`,
  // xAI
  String.raw`\bcontent violates usage guidelines\b`, String.raw`\bi can['’]t help with that request\b`,
].join('|'), 'i')

type Failure = Pick<LlmFailure, 'code' | 'status' | 'message'>

/** The code that says what happened. The engine has none for some statuses, and calls every 403 a refused key. */
function codeOf({ code, status, message }: Failure): string {
  if (code === 'PI_AI_ERROR' || code === `HTTP_${status}`) {
    if (status === 404 || status === 410) return 'UNKNOWN_MODEL'
    if (status === 402) return 'QUOTA'
  }
  // An error inside a stream that began well comes without a status.
  if (code === 'AUTH' && (status === 403 || status === undefined) && REFUSED_CONTENT.test(message)) return 'CONTENT_REFUSED'
  return code
}

export function reasonOf(failure: Failure): string {
  const code = codeOf(failure)
  return WORDS[code] ?? code
}

/**
 * Whether another model may answer instead. Not after a refusal: asking around until one agrees is not for a plugin to
 * decide. Not after a request that is wrong in itself either, since each model would refuse it.
 */
export function canFallBack(failure: Failure): boolean {
  const code = codeOf(failure)
  return WHOLE_PROVIDER.has(code) || ONE_MODEL.has(code)
}

export class Health {
  private readonly until = new Map<string, number>()
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  failed(target: Target, failure: Failure & Pick<LlmFailure, 'providerRetryAfterMs'>): void {
    if (!canFallBack(failure)) return
    const { providerRetryAfterMs } = failure
    const code = codeOf(failure)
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
