/**
 * One sign-in attempt the page is watching.
 *
 * The page cannot reach the harness authorization seam directly, so the plugin's
 * routes do: they start the attempt with a relay interaction, and the page reads
 * its notices, answers its prompts, and cancels it over the same routes. The seam
 * checks that the grant was stored, so this file only carries words between the
 * page and the flow.
 */

import { AuthorizationDeclinedError, type AuthorizationNotice, type AuthorizationPrompt } from '@deepseek-ai/dsh-authorization'
import type { AttemptView, FlowMethod } from './types.ts'

/** What one attempt holds while it runs. */
interface Attempt {
  readonly id: string
  readonly key: string
  readonly label: string
  readonly methods: readonly FlowMethod[]
  readonly notices: { message: string; url?: string; code?: string }[]
  pending:
    | {
        readonly view: NonNullable<AttemptView['prompt']>
        answer(value: string): void
        decline(): void
      }
    | undefined
  outcome: AttemptView['outcome']
  error: string | undefined
  readonly controller: AbortController
}

/** More notices than any flow produces; the cap only bounds a runaway flow. */
const NOTICE_CAP = 100

export interface AttemptRecord {
  readonly id: string
  /** Aborted when the user withdraws the attempt. */
  readonly signal: AbortSignal
  view(): AttemptView
  answer(value: string): boolean
  decline(): boolean
  cancel(): void
  finish(outcome: 'authorized' | 'cancelled' | 'failed', error?: string): void
}

/** A sign-in page is a website. Anything else in a link, such as a script, is not shown as one. */
const isWebPage = (url: string): boolean => URL.canParse(url) && /^https?:$/u.test(new URL(url).protocol)

export class AttemptBook {
  private readonly attempts = new Map<string, Attempt>()
  private sequence = 0

  /** Register a fresh attempt and return the record its routes serve. */
  begin(params: { key: string; label: string; methods: readonly FlowMethod[] }): AttemptRecord {
    const attempt: Attempt = {
      id: `oa-${Date.now().toString(36)}-${this.sequence++}`,
      ...params,
      notices: [],
      pending: undefined,
      outcome: 'running',
      error: undefined,
      controller: new AbortController(),
    }
    this.attempts.set(attempt.id, attempt)
    return this.recordOf(attempt)
  }

  attempt(id: string): AttemptView | undefined {
    return this.record(id)?.view()
  }

  /** The live record of one attempt, for answering and cancelling. */
  record(id: string): AttemptRecord | undefined {
    const attempt = this.attempts.get(id)
    return attempt === undefined ? undefined : this.recordOf(attempt)
  }

  private recordOf(attempt: Attempt): AttemptRecord {
    return {
      id: attempt.id,
      signal: attempt.controller.signal,
      view: () => this.viewOf(attempt),
      answer: (value) => {
        if (attempt.pending === undefined || attempt.outcome !== 'running') return false
        attempt.pending.answer(value)
        return true
      },
      decline: () => {
        if (attempt.pending === undefined || attempt.outcome !== 'running') return false
        attempt.pending.decline()
        return true
      },
      cancel: () => attempt.controller.abort(),
      finish: (outcome, error) => this.finishAttempt(attempt, outcome, error),
    }
  }

  private finishAttempt(attempt: Attempt, outcome: 'authorized' | 'cancelled' | 'failed', error?: string): void {
    if (attempt.outcome !== 'running') return
    if (outcome === 'failed' && attempt.controller.signal.aborted) outcome = 'cancelled'
    attempt.outcome = outcome
    attempt.error = outcome === 'failed' ? error : undefined
    attempt.pending?.decline()
    // The page polls until it sees an outcome; after that the record is dead
    // weight. A minute covers a slow reader, then the memory goes.
    setTimeout(() => { this.attempts.delete(attempt.id) }, 60_000).unref?.()
  }

  private viewOf(attempt: Attempt): AttemptView {
    return {
      id: attempt.id,
      key: attempt.key,
      label: attempt.label,
      methods: attempt.methods,
      notices: attempt.notices.map(notice => ({ ...notice })),
      prompt: attempt.pending?.view,
      outcome: attempt.outcome,
      ...(attempt.error === undefined ? {} : { error: attempt.error }),
    }
  }

  /**
   * The relay interaction the authorization seam gets: notices land in the
   * attempt's log, and a prompt waits for the page until it answers, declines,
   * or the attempt is withdrawn.
   */
  interaction(id: string): {
    notify(notice: AuthorizationNotice): void
    prompt(prompt: AuthorizationPrompt): Promise<string>
  } {
    const attempt = this.attempts.get(id)
    if (attempt === undefined) throw new Error(`attempt "${id}" is gone`)
    return {
      notify: ({ message, url, code }) => {
        if (attempt.outcome !== 'running') return
        if (attempt.notices.length >= NOTICE_CAP) attempt.notices.shift()
        attempt.notices.push({
          message,
          ...(url !== undefined && isWebPage(url) ? { url } : {}),
          ...(code !== undefined ? { code } : {}),
        })
      },
      prompt: (prompt) => new Promise<string>((resolve, reject) => {
        const attemptGone = attempt.controller.signal
        if (attempt.outcome !== 'running' || attemptGone.aborted || prompt.signal?.aborted === true) {
          reject(new Error('The attempt is over.'))
          return
        }
        const cleanUp = (): void => {
          attempt.pending = undefined
          prompt.signal?.removeEventListener('abort', onPromptGone)
          attemptGone.removeEventListener('abort', onAttemptGone)
        }
        const fail = (reason: Error): void => {
          cleanUp()
          reject(reason)
        }
        const onPromptGone = (): void => fail(new Error('The question was withdrawn.'))
        const onAttemptGone = (): void => fail(new Error('The attempt was cancelled.'))
        prompt.signal?.addEventListener('abort', onPromptGone, { once: true })
        attemptGone.addEventListener('abort', onAttemptGone, { once: true })
        attempt.pending = {
          view: {
            kind: prompt.kind,
            message: prompt.message,
            ...(!('options' in prompt) && prompt.placeholder !== undefined ? { placeholder: prompt.placeholder } : {}),
            ...('options' in prompt && prompt.options !== undefined
              ? { options: prompt.options.map(option => ({ id: option.id, label: option.label })) }
              : {}),
          },
          answer: (value) => {
            cleanUp()
            resolve(value)
          },
          // The seam counts only this error as the user's own no. Any other would read as a failure.
          decline: () => fail(new AuthorizationDeclinedError('You declined the question.')),
        }
      }),
    }
  }
}
