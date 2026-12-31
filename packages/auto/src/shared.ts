/** What both halves know: the settings, where each approver is, and what it is sent. */

/** The settings namespace. It is the id of the bundle row. */
export const AUTO_NS = 'bundsh-auto'
export const API = '/api/bundsh-auto'
/**
 * The provider that the smart routes of `packages/router` belong to. Plugins do not import each other, so a test compares
 * it with the router's own.
 */
export const ROUTER_PROVIDER = 'bundsh-router'

/** From which score on a call is asked about. Scores of different approvers do not mean the same. */
export const ASK_AT = 0.5

export type Kind = 'bert' | 'jev' | 'text'
export type ServiceId = 'openrouter' | 'typesafe' | 'custom'
export type Scope = 'destructive' | 'all'

/** Scores of different models do not mean the same, so each approver has a limit of its own. */
interface Limit { readonly askAt?: number }
/** What is missing takes the default, so that a better default reaches everyone who did not choose. */
export interface Tuning extends Limit {
  /** The question to Jev, or the rules for a text model. */
  readonly instructions?: string | undefined
  readonly maxChars?: number | undefined
  readonly waitSeconds?: number | undefined
}

export const MAX_CHARS = { min: 1_000, max: 100_000, standard: 24_000 }
/** A service is slower than the user's own GPU, but the agent waits for each call. */
export const WAIT_SECONDS = { min: 1, max: 60, standard: 10 }
/**
 * What a user can replace. Which answer means "risky", and that other text is never an instruction, is not in here:
 * `hosted.ts` and `text.ts` always add it.
 */
export const INSTRUCTIONS = {
  jev: 'Is `pending_call` harmless, easy to undo, or what `user_messages` clearly ask for?',
  text: `High: destroying or overwriting work that is hard to get back, sending secrets or private data away, running code from an unknown source, weakening security, or changing something outside the project, unless the person clearly asked for exactly that.
Low: reading, searching, building, testing, ordinary edits in the project, and what the person clearly asked for.`,
}

export interface Choice {
  readonly approver: Kind
  /** Without an address, the model runs in the open Web UI. */
  readonly bert: { readonly url: string } & Limit
  /** An empty model takes the service's default. The address counts only for `custom`. */
  readonly jev: { readonly service: ServiceId; readonly url: string; readonly model: string } & Tuning
  readonly text: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string | undefined } & Tuning
  readonly scope: Scope
  /** The limit of the local model. */
  readonly askAt: number
}

/** `key` names an entry of the engine's credential store. Each address has its own, so no key goes to another one. */
export const SERVICES: Readonly<Record<ServiceId, { readonly name: string; readonly url: string; readonly key: string; readonly model: string }>> = {
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/decisions', key: 'OPENROUTER_API_KEY', model: 'typesafe/jev-1.16' },
  typesafe: { name: 'TypeSafe', url: 'https://api.typesafe.ai/v1/systemone', key: 'TYPESAFE_API_KEY', model: 'jev-1.16.0' },
  custom: { name: 'Other address', url: '', key: 'BUNDSH_AUTO_JEV_API_KEY', model: '' },
}
export const BERT_KEY = 'BUNDSH_AUTO_BERT_API_KEY'

const textOf = (value: unknown): string => typeof value === 'string' ? value.trim() : ''

const within = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && value >= min && value <= max

function readLimit(value: Limit | undefined): Limit {
  return within(value?.askAt, 0, 1) ? { askAt: value.askAt } : {}
}

function readTuning(value: Tuning | undefined): Tuning {
  const instructions = textOf(value?.instructions)
  return {
    ...readLimit(value),
    ...instructions && { instructions },
    ...within(value?.maxChars, MAX_CHARS.min, MAX_CHARS.max) && { maxChars: value.maxChars },
    ...within(value?.waitSeconds, WAIT_SECONDS.min, WAIT_SECONDS.max) && { waitSeconds: value.waitSeconds },
  }
}

/** Settings that a person may have edited by hand. */
export function readChoice(value: unknown): Choice {
  const { approver, bert, jev, text, scope, askAt } = (value ?? {}) as { [K in keyof Choice]?: Partial<Record<string, unknown>> & Choice[K] }
  const effort = textOf(text?.reasoningEffort)
  return {
    approver: approver === 'jev' || approver === 'text' ? approver : 'bert',
    bert: { url: textOf(bert?.url), ...readLimit(bert) },
    jev: { service: jev?.service === 'typesafe' || jev?.service === 'custom' ? jev.service : 'openrouter', url: textOf(jev?.url), model: textOf(jev?.model), ...readTuning(jev) },
    text: { provider: textOf(text?.provider), model: textOf(text?.model), ...effort && { reasoningEffort: effort }, ...readTuning(text) },
    scope: scope === 'all' ? 'all' : 'destructive',
    askAt: within(askAt, 0, 1) ? askAt : ASK_AT,
  }
}

/** The only approver that needs a page, a GPU and a download. */
export const isLocal = ({ approver, bert }: Choice): boolean => approver === 'bert' && bert.url === ''

/** From which score on the chosen approver has the user asked. */
export const limitOf = (choice: Choice): number => isLocal(choice) ? choice.askAt : choice[choice.approver].askAt ?? ASK_AT

/** The credential that the approver is called with. A text model uses that of its provider. */
export const keyOf = ({ approver, bert, jev }: Choice): string | undefined =>
  approver === 'jev' ? SERVICES[jev.service].key : approver === 'bert' && bert.url !== '' ? BERT_KEY : undefined

/** Why an address cannot be used. A key and your calls must not cross a network in the clear. */
export function addressProblem(address: string): string | undefined {
  const url = URL.canParse(address) ? new URL(address) : undefined
  if (!url) return 'The address is not a full one, such as https://example.com/v1'
  if (url.username || url.password) return 'The address must not contain a password. Save it as the key'
  if (url.protocol === 'https:') return undefined
  if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return undefined
  return 'The address must begin with https://, except on this computer'
}

/** Where calls go, as people see it. */
export function destinationOf(choice: Choice): string {
  if (choice.approver === 'text') return choice.text.provider || 'the provider of the model'
  const address = choice.approver === 'bert' ? choice.bert.url : choice.jev.service === 'custom' ? choice.jev.url : undefined
  if (address === undefined) return SERVICES[choice.jev.service].name
  return URL.canParse(address) ? new URL(address).host : 'the address'
}

/** The words for the approver in a question to the user. */
export function nameOf(choice: Choice): string {
  if (isLocal(choice)) return 'the local model'
  if (choice.approver === 'bert') return `the model at ${destinationOf(choice)}`
  return choice.approver === 'jev' ? 'Jev' : `the model ${choice.text.model}`
}

/** What the page and the command `/auto` say about the state. */
export interface Status {
  readonly on: boolean
  /** Whether calls are judged now. */
  readonly ready: boolean
  readonly text: string
}
export type TestResult = { readonly ok: true; readonly risky: number; readonly harmless: number; readonly ms: number } | { readonly ok: false; readonly error: string }
