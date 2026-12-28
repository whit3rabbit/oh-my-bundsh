/** Asks the approver that the user chose, unless it is the local model, which `broker.ts` asks. */
import type { Context } from '@deepseek-ai/cordis'
import { bertBody, jevBody, post, readBert, readJev } from './hosted.ts'
import { shorten, type Built } from './input.ts'
import type { Score } from './policy.ts'
import { addressProblem, keyOf, SERVICES, type Choice } from './shared.ts'
import { askText } from './text.ts'

/** A service is slower than the user's own GPU, but the agent waits for each call. */
const ANSWER_WITHIN = 10_000
/** After this many failures in a row, calls no longer wait for it for a while. */
const MAX_MISSED = 3
const REST = 60_000
/** The model behind an address reads 2,048 tokens, and others are asked quickly and for little money. */
const BERT_CHARS = 6_000
const MAX_CHARS = 24_000

/** The part of the engine's credential store that is used here. Its package is not one of our dependencies. */
interface Credentials { resolve(ref: string): Promise<{ value: string } | undefined> }

export class Hosted {
  /** How the last call went. */
  last: { ms: number; error?: string } | undefined
  #missed = 0
  #restUntil = 0

  constructor(private readonly ctx: Context, private readonly answerWithin = ANSWER_WITHIN) {}

  /** Another approver starts with a clean record. */
  reset(): void {
    this.last = undefined
    this.#missed = 0
    this.#restUntil = 0
  }

  async #key(choice: Choice): Promise<string | undefined> {
    const name = keyOf(choice)
    const store = this.ctx.get('credentials' as never) as Credentials | undefined
    const value = name && (store ? (await store.resolve(name))?.value : process.env[name])
    return value?.trim() || undefined
  }

  /** What the user still has to do before this approver can be asked. */
  async problem(choice: Choice): Promise<string | undefined> {
    const { approver, bert, jev, text } = choice
    if (approver === 'text') return text.provider && text.model ? undefined : 'no text model is chosen'
    const address = approver === 'bert' ? bert.url : jev.service === 'custom' ? jev.url : undefined
    if (address !== undefined) {
      const problem = addressProblem(address)
      if (problem) return problem
    }
    if (approver === 'jev' && !(jev.model || SERVICES[jev.service].model)) return 'no Jev model is named'
    // An address of the user's own may need none.
    if (address === undefined && !await this.#key(choice)) return `there is no key for ${SERVICES[jev.service].name}`
    return undefined
  }

  /** Undefined when there is no answer. The caller then falls back to patterns. */
  async score(choice: Choice, built: Built, signal: AbortSignal): Promise<Score | undefined> {
    if (Date.now() < this.#restUntil || signal.aborted) return undefined
    try {
      const { ms: _ms, ...score } = await this.ask(choice, built, signal)
      return score
    } catch {
      return undefined
    }
  }

  /** @throws with words for the user. They hold nothing that a server replied, but the engine's own errors pass through. */
  async ask(choice: Choice, built: Built, signal: AbortSignal): Promise<Score & { ms: number }> {
    const started = performance.now()
    const within = AbortSignal.timeout(this.answerWithin)
    try {
      const { input, shortened, cut } = shorten(built, choice.approver === 'bert' ? BERT_CHARS : MAX_CHARS)
      const both = AbortSignal.any([signal, within])
      // Not every provider stops at once when it is told to.
      const p = await Promise.race([this.#ask(choice, input, both), rejectOn(both)])
      const ms = Math.round(performance.now() - started)
      this.last = { ms }
      this.#missed = 0
      this.#restUntil = 0
      return { p, complete: !shortened, cut, ms }
    } catch (error) {
      // That the user stopped the agent says nothing about the approver.
      if (signal.aborted) throw error
      const message = within.aborted ? `it gave no answer within ${this.answerWithin / 1_000} seconds` : error instanceof Error ? error.message : String(error)
      this.last = { ms: Math.round(performance.now() - started), error: message }
      if (++this.#missed >= MAX_MISSED) {
        this.#missed = 0
        this.#restUntil = Date.now() + REST
      }
      throw new Error(message)
    }
  }

  async #ask(choice: Choice, input: Built['input'], signal: AbortSignal): Promise<number> {
    const problem = await this.problem(choice)
    if (problem) throw new Error(problem)
    if (choice.approver === 'text') return askText(this.ctx, choice.text, input, signal)
    const key = await this.#key(choice)
    if (choice.approver === 'bert') return readBert(await post(choice.bert.url, key, bertBody(input), signal))
    const service = SERVICES[choice.jev.service]
    return readJev(await post(service.url || choice.jev.url, key, jevBody(choice.jev.model || service.model, input), signal))
  }
}

function rejectOn(signal: AbortSignal): Promise<never> {
  const { promise, reject } = Promise.withResolvers<never>()
  if (signal.aborted) reject(signal.reason)
  else signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
  return promise
}
