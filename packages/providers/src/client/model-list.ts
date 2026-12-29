/** Asks our own host what the list of `@bundsh/session-info` says about models: what they cost and what they can do. */

/** What is known about one model. Without a price it is unknown, not free. */
export interface About {
  /** In US dollars for a million tokens. */
  readonly price?: { readonly input: number; readonly output: number }
  /** As in `model-facts.generated.ts`. */
  readonly facts?: readonly [contextWindow: number, flags: string]
}
/** By the id of the model. Look a model up with `aboutOf()`, because an id can be `constructor`. */
export type AboutModels = Readonly<Record<string, About>>

export const NOTHING_KNOWN: AboutModels = {}
export const aboutOf = (about: AboutModels, id: string): About | undefined => Object.hasOwn(about, id) ? about[id] : undefined

const ROUTE = '/api/bundsh-providers/models'
/** Nothing here goes online, so an answer that takes longer does not come. */
const ANSWER_TIMEOUT_MS = 5_000
/** The list is a help, not what the user asked for. The host goes on with the download. */
const REFRESH_TIMEOUT_MS = 10_000

const post = (route: string, body: object, timeout: number): Promise<Response> => fetch(route, {
  method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
})

/** Never rejects: the page works without the list. */
export async function aboutModels(provider: string, baseURL: string, models: readonly string[]): Promise<AboutModels> {
  if (models.length === 0) return NOTHING_KNOWN
  try {
    const answer = await post(ROUTE, { provider, ...(baseURL ? { baseURL } : {}), models }, ANSWER_TIMEOUT_MS)
    const { models: about } = await answer.json() as { models?: AboutModels }
    return answer.ok && about ? about : NOTHING_KNOWN
  } catch {
    return NOTHING_KNOWN
  }
}

/** Fetches a newer list if this one is old. Contacts models.dev, so only for a click of the user. Never rejects. */
export async function refreshList(): Promise<void> {
  await post(`${ROUTE}/refresh`, {}, REFRESH_TIMEOUT_MS).catch(() => {})
}
