/** What both halves know: the settings, where each approver is, and what it is sent. */

/** The settings namespace. It is the id of the bundle row. */
export const AUTO_NS = 'bundsh-auto'
export const API = '/api/bundsh-auto'

/** From which score on a call is asked about. Scores of different approvers do not mean the same. */
export const ASK_AT = 0.5

export type Kind = 'bert' | 'jev' | 'text'
export type ServiceId = 'openrouter' | 'typesafe' | 'custom'
export type Scope = 'destructive' | 'all'

export interface Choice {
  readonly approver: Kind
  /** Without an address, the model runs in the open Web UI. */
  readonly bert: { readonly url: string }
  /** An empty model takes the service's default. The address counts only for `custom`. */
  readonly jev: { readonly service: ServiceId; readonly url: string; readonly model: string }
  readonly text: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string }
  readonly scope: Scope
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

/** Settings that a person may have edited by hand. */
export function readChoice(value: unknown): Choice {
  const { approver, bert, jev, text, scope, askAt } = (value ?? {}) as { [K in keyof Choice]?: Partial<Record<string, unknown>> & Choice[K] }
  const effort = textOf(text?.reasoningEffort)
  return {
    approver: approver === 'jev' || approver === 'text' ? approver : 'bert',
    bert: { url: textOf(bert?.url) },
    jev: { service: jev?.service === 'typesafe' || jev?.service === 'custom' ? jev.service : 'openrouter', url: textOf(jev?.url), model: textOf(jev?.model) },
    text: { provider: textOf(text?.provider), model: textOf(text?.model), ...effort && { reasoningEffort: effort } },
    scope: scope === 'all' ? 'all' : 'destructive',
    askAt: typeof askAt === 'number' && askAt >= 0 && askAt <= 1 ? askAt : ASK_AT,
  }
}

/** The only approver that needs a page, a GPU and a download. */
export const isLocal = ({ approver, bert }: Choice): boolean => approver === 'bert' && bert.url === ''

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
