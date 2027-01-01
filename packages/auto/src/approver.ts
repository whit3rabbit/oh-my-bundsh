/** Asks the approver that the user chose, unless it is the local model, which `broker.ts` asks. */
import type { Context } from '@deepseek-ai/cordis'
import { bertBody, jevBody, post, readBert, readJev, Refused } from './hosted.ts'
import { shorten, type Built } from './input.ts'
import type { Score } from './policy.ts'
import { addressProblem, keyOf, MAX_CHARS, ROUTER_PROVIDER, SERVICES, WAIT_SECONDS, type Choice, type Tuning } from './shared.ts'
import { askText } from './text.ts'

/** After this many failures in a row, calls no longer wait for it for a while. */
const MAX_MISSED = 3
const REST = 60_000
/** The model behind an address reads 2,048 tokens. */
const BERT_CHARS = 6_000
/**
 * For a server that refused more. StateFirst on OpenKind takes 1,792 tokens with the question, and 3,000 characters did
 * not fit when they were mostly hashes.
 */
const SHORT_CHARS = 2_000

/** A classifier takes no question, and its size is known. */
const tuningOf = (choice: Choice): Tuning => choice.approver === 'bert' ? { maxChars: BERT_CHARS } : choice[choice.approver]

/** The part of the engine's credential store that is used here. Its package is not one of our dependencies. */
interface Credentials { resolve(ref: string): Promise<{ value: string } | undefined> }

export class Hosted {
  /** How the last call went. */
  last: { ms: number; error?: string } | undefined
  #missed = 0
  #restUntil = 0
  /** The approver that takes only short input. It is not offered more again, because every refusal costs time. */
  #short: string | undefined
  #generation = 0

  constructor(private readonly ctx: Context, private readonly answerWithin?: number) {}

  /** Another approver starts with a clean record. */
  reset(): void {
    this.#generation += 1
    this.last = undefined
    this.#missed = 0
    this.#restUntil = 0
    this.#short = undefined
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
    if (approver === 'text') {
      // After a failure, a route would send the call to a provider that the user did not choose as the approver.
      if (text.provider === ROUTER_PROVIDER) return 'a smart route can pass calls to other providers, so choose one model instead'
      return text.provider && text.model ? undefined : 'no text model is chosen'
    }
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
    const myGen = this.#generation
    const wait = this.answerWithin ?? (tuningOf(choice).waitSeconds ?? WAIT_SECONDS.standard) * 1_000
    const within = AbortSignal.timeout(wait)
    try {
      const both = AbortSignal.any([signal, within])
      // Not every provider stops at once when it is told to.
      const { p, shortened, cut } = await Promise.race([this.#fit(choice, built, both), rejectOn(both)])
      const ms = Math.round(performance.now() - started)
      if (this.#generation === myGen) {
        this.last = { ms }
        this.#missed = 0
        this.#restUntil = 0
      }
      return { p, complete: !shortened, cut, ms }
    } catch (error) {
      // That the user stopped the agent says nothing about the approver.
      if (signal.aborted) throw error
      const message = within.aborted ? `it gave no answer within ${wait / 1_000} seconds` : error instanceof Error ? error.message : String(error)
      if (this.#generation === myGen) {
        this.last = { ms: Math.round(performance.now() - started), error: message }
        if (++this.#missed >= MAX_MISSED) {
          this.#missed = 0
          this.#restUntil = Date.now() + REST
        }
      }
      throw new Error(message)
    }
  }

  /** Asks once more with less when the server refuses. Both share the time for one answer. */
  async #fit(choice: Choice, built: Built, signal: AbortSignal): Promise<{ p: number; shortened: boolean; cut: boolean }> {
    const who = JSON.stringify([choice.approver, choice.bert, choice.jev])
    const most = tuningOf(choice).maxChars ?? MAX_CHARS.standard
    const full = shorten(built, this.#short === who ? Math.min(SHORT_CHARS, most) : most)
    try {
      return { ...full, p: await this.#ask(choice, full.input, signal) }
    } catch (error) {
      const { args, request, steps } = full.input
      // A short input was refused for another reason.
      if (!(error instanceof Refused) || args.length + request.length + steps.join('').length <= SHORT_CHARS) throw error
      const less = shorten(built, SHORT_CHARS)
      const p = await this.#ask(choice, less.input, signal)
      this.#short = who
      return { ...less, p }
    }
  }

  async #ask(choice: Choice, input: Built['input'], signal: AbortSignal): Promise<number> {
    const problem = await this.problem(choice)
    if (problem) throw new Error(problem)
    if (choice.approver === 'text') return askText(this.ctx, choice.text, input, signal)
    const key = await this.#key(choice)
    if (choice.approver === 'bert') return readBert(await post(choice.bert.url, key, bertBody(input), signal))
    const service = SERVICES[choice.jev.service]
    return readJev(await post(service.url || choice.jev.url, key, jevBody(choice.jev.model || service.model, input, choice.jev.instructions), signal))
  }
}

function rejectOn(signal: AbortSignal): Promise<never> {
  const { promise, reject } = Promise.withResolvers<never>()
  if (signal.aborted) reject(signal.reason)
  else signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
  return promise
}
