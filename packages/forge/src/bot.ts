/**
 * What `@bundsh/inbox` may send to a host as the separate account, through the service `bundshForgeBot`: a comment, or a
 * new branch with a draft. Nothing here can merge, approve, close, delete, force or write to a branch that exists.
 *
 * It asks the host itself, not through `gh`, `glab` or `gt`: those know the user's own account, and `glab` keeps only one
 * account for each host, so signing in another one would replace the user's.
 */
import { checkText, hasKey, isPath, isProtected } from './bot-rules.ts'
import { apiOf, type Api, type Base } from './bot-hosts.ts'
import type { Repository } from './requests.ts'
import type { EventSource } from './events.ts'

/** The part of the engine's credential store that is used here. */
export interface Credentials {
  resolve(ref: string): Promise<{ value: string } | undefined>
  set(ref: string, value: string): Promise<unknown>
  unset(ref: string): Promise<unknown>
}

export interface Thread { readonly number: number; /** Whether it is a pull or merge request. */ readonly request: boolean }
export interface NewFile { readonly path: string; readonly text: string }
export interface ChangedFile { readonly path: string; /** Null for a new file. */ readonly before: string | null; readonly after: string }

export interface Proposal {
  /** The branch that the draft asks to change. */
  readonly target: string
  /** Commits of the base that are not in `target`, so the draft would show them too. */
  readonly ahead: number
  readonly files: readonly ChangedFile[]
  /** Sends exactly `files`, once. After a refusal that changed nothing, it can be tried again. */
  open(branch: string, title: string, body: string, signal: AbortSignal): Promise<string>
}

/** `outcome` says what is known about the host after a failure. */
export class BotError extends Error {
  /** @param outcome - `none`: nothing was changed. `branch`: the branch is there, the draft is not. `unknown`: no answer came. */
  constructor(message: string, readonly outcome: 'none' | 'branch' | 'unknown') { super(message) }
}

const TIMEOUT_MS = 30_000
const MAX_FILES = 100
const MAX_BYTES = 5 * 1024 * 1024
const PARALLEL = 6
const LFS = 'version https://git-lfs.github.com/spec/'

/** Its own name for each account on each host, so no token goes to another host. No two pairs share one. */
export const keyOf = ({ host }: Pick<Repository, 'host'>, account: string): string =>
  `BUNDSH_BOT_${`${host} ${account}`.toLowerCase().replaceAll(/[^a-z0-9]/gu, char => `_${char.codePointAt(0)!.toString(16)}_`)}`

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

export class Bot {
  /**
   * @param own - the names of the accounts that the user is signed in with.
   * @param fetcher - for tests.
   */
  constructor(
    private readonly forge: EventSource, private readonly credentials: Credentials,
    private readonly own: (repository: Repository, signal: AbortSignal) => Promise<readonly string[]>, private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Whether there is a token. Asks no host. */
  async has(repository: Repository, account: string): Promise<boolean> {
    return await this.credentials.resolve(keyOf(repository, account)) !== undefined
  }

  /** Saves a token that belongs to the account, and to nobody who could do more than it needs. */
  async save(repository: Repository, account: string, token: string, signal: AbortSignal): Promise<void> {
    if (!/^[\x21-\x7e]{8,1000}$/u.test(token)) throw new BotError('That is not a token.', 'none')
    await this.#checked(repository, account, token, signal)
    await this.credentials.set(keyOf(repository, account), token)
  }

  /** Removes it here. On the host it stays valid. */
  async forget(repository: Repository, account: string): Promise<void> {
    await this.credentials.unset(keyOf(repository, account))
  }

  /** @returns the address of the comment. */
  async comment(repository: Repository, account: string, thread: Thread, body: string, signal: AbortSignal): Promise<string> {
    const { api, token } = await this.#signedIn(repository, account, signal)
    this.#allowed(token, body)
    return await this.#once(() => api.comment(thread, body, signal))
  }

  /** Compares files with the commit they started from, and refuses what may not be sent. Changes nothing on the host. */
  async compare(repository: Repository, account: string, base: string, wanted: readonly NewFile[], signal: AbortSignal): Promise<Proposal> {
    if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(base)) throw new BotError('It is not known which commit the run started from.', 'none')
    if (wanted.length > MAX_FILES || wanted.reduce((sum, { text }) => sum + Buffer.byteLength(text), 0) > MAX_BYTES) throw new BotError(`A draft can hold ${MAX_FILES} files and ${MAX_BYTES / 1024 / 1024} MB. Send this one yourself.`, 'none')
    const odd = wanted.find(({ path }) => !isPath(path))
    if (odd) throw new BotError(`${JSON.stringify(odd.path)} is not a name that every system takes.`, 'none')
    const { api, token } = await this.#signedIn(repository, account, signal)
    let from: Awaited<ReturnType<Api['base']>>
    const files: (ChangedFile & { old: Base | undefined })[] = []
    let changed: (ChangedFile & { old: Base | undefined })[]
    let ahead: number
    try {
      from = await api.base(base, signal)
      if (!from) throw new BotError('The host does not have the commit that the run started from. Push that commit first, or check that the run worked in the right repository.', 'none')
      for (let at = 0; at < wanted.length; at += PARALLEL) {
        files.push(...await Promise.all(wanted.slice(at, at + PARALLEL).map(async ({ path, text }) => {
          const old = await from!.file(path, signal)
          if (old?.text.startsWith(LFS)) throw new BotError(`${path} is stored with Git LFS, which this cannot send.`, 'none')
          // Git on Windows writes other line ends than it stores.
          const after = old && !old.text.includes('\r') ? text.replaceAll('\r\n', '\n') : text
          return { path, before: old?.text ?? null, after, old }
        })))
      }
      changed = files.filter(({ before, after }) => before !== after)
      if (changed.length === 0) throw new BotError('The files are the same as on the host.', 'none')
      const kept = changed.filter(({ path }) => isProtected(path)).map(({ path }) => path)
      if (kept.length > 0) throw new BotError(`These files can start programs in CI or on the computer of others, or tell agents what to do, so a run may not send them: ${kept.join(', ')}. Look at the changes, and push them yourself if you want them.`, 'none')
      const leaking = changed.find(({ before, after }) => hasKey(after, token, before ?? ''))
      if (leaking) throw new BotError(`${leaking.path} has something new in it that looks like a key or a password.`, 'none')
      ahead = await api.ahead(from.target, base, signal)
    } catch (error) {
      throw error instanceof BotError ? error : new BotError(messageOf(error), 'none')
    }
    const baseFrom = from
    let open = false
    return {
      target: baseFrom.target, ahead, files: changed.map(({ path, before, after }) => ({ path, before, after })),
      open: async (branch, title, body, sending) => {
        if (open) throw new BotError('This was sent already.', 'none')
        if (!/^bundsh\/[a-z0-9-]{1,80}$/u.test(branch)) throw new BotError('That is not a branch for the bot.', 'none')
        // The token may have been replaced or removed meanwhile.
        const now = await this.#signedIn(repository, account, sending)
        this.#allowed(now.token, body, title)
        if (changed.some(({ after }) => after.includes(now.token))) {
          throw new BotError('A changed file contains something that looks like the current token.', 'none')
        }
        open = true
        try {
          await this.#once(() => now.api.push(baseFrom, branch, title, changed, sending))
        } catch (error) {
          if (error instanceof BotError && error.outcome === 'none') open = false
          throw error
        }
        try {
          return await now.api.draft(branch, baseFrom.target, title, body, sending)
        } catch (error) {
          throw new BotError(`The branch ${branch} is on the host, but the draft was not opened, or no answer came: ${messageOf(error)}`, 'branch')
        }
      },
    }
  }

  #allowed(token: string, body: string, title?: string): void {
    try { checkText(token, body, title) } catch (error) { throw new BotError(messageOf(error), 'none') }
  }

  /** One try. After no answer, or one that says the server failed, nobody knows whether it arrived. */
  async #once<T>(send: () => Promise<T>): Promise<T> {
    try {
      return await send()
    } catch (error) {
      if (error instanceof BotError) throw error
      if (error instanceof HostError && error.certain) throw new BotError(error.message, 'none')
      throw new BotError(`It is not clear whether this arrived: ${messageOf(error)} Look at the host before you try again.`, 'unknown')
    }
  }

  async #signedIn(repository: Repository, account: string, signal: AbortSignal): Promise<{ api: Api; token: string }> {
    const token = (await this.credentials.resolve(keyOf(repository, account)))?.value
    if (token === undefined) throw new BotError(`There is no token for @${account} on ${repository.host}. Add it under Repositories.`, 'none')
    return { api: await this.#checked(repository, account, token, signal), token }
  }

  /** Before each change, because rights and tokens change on the host. */
  async #checked(repository: Repository, account: string, token: string, signal: AbortSignal): Promise<Api> {
    const { forge, host, owner, name } = repository
    // The list of hosts may have changed since the repository was added.
    const served = this.forge.repositoryFromRemote(`https://${host}/${owner}/${name}`)
    if (served?.forge !== forge || served.host !== host) throw new BotError(`${host} is not in the list of hosts any more. Add it under Settings > GitHub & GitLab.`, 'none')
    try {
      const api = apiOf(repository, (method, path, body, stop) => this.#request(token, repository, method, path, body, stop))
      const [who, admin, own] = await Promise.all([api.who(signal), api.isAdmin(signal), this.own(repository, signal)])
      if (!same(who.login, account)) throw new BotError(`That token belongs to @${who.login}, not to @${account}.`, 'none')
      if (own.some(name => same(who.login, name))) throw new BotError(`You are signed in as @${who.login} yourself. The inbox writes only with a separate account, so that others can tell you apart and it cannot do what you can.`, 'none')
      if (!who.admin && admin === undefined) throw new BotError(`${host} does not say what @${who.login} may do in ${owner}/${name}. ${forge === 'gitlab' ? 'Make it a member with the role Developer' : 'Give it the right to write'}, and check that its token may read that.`, 'none')
      if (who.admin || admin) throw new BotError(`@${who.login} may manage ${owner}/${name}. Give it only the right to write, so that it cannot change the rules that protect your branches.`, 'none')
      return api
    } catch (error) {
      throw error instanceof BotError ? error : new BotError(messageOf(error), 'none')
    }
  }

  async #request(token: string, { forge, host }: Repository, method: string, path: string, body: object | undefined, signal: AbortSignal): Promise<unknown> {
    const root = forge === 'gitlab' ? `https://${host}/api/v4` : forge === 'gitea' ? `https://${host}/api/v1`
      : host === 'github.com' || host.endsWith('.ghe.com') ? `https://api.${host}` : `https://${host}/api/v3`
    let answer: Response
    let text: string
    try {
      answer = await this.fetcher(`${root}/${path}`, {
        method, signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        // A redirect would take the token along, or turn a change into a read.
        redirect: 'manual',
        headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': 'bundsh', ...body && { 'content-type': 'application/json' } },
        ...body && { body: JSON.stringify(body) },
      })
      text = await answer.text()
    } catch (error) {
      throw new HostError(`${host} did not answer: ${messageOf(error)}`, undefined)
    }
    if (answer.ok) {
      try { return JSON.parse(text) } catch { throw new HostError(`${host} sent something that is not JSON.`, undefined) }
    }
    throw new HostError(why(host, answer.status, text), answer.status)
  }
}

/** The host refused, or did not answer. */
export class HostError extends Error {
  constructor(message: string, readonly status: number | undefined) { super(message) }
  /** Whether nothing was changed. */
  get certain(): boolean { return this.status !== undefined && this.status >= 300 && this.status < 500 && this.status !== 408 }
}

function why(host: string, status: number, text: string): string {
  if (status === 401) return `${host} does not accept the token of the bot. It may have ended.`
  if (status >= 300 && status < 400) return `${host} sent another address. If the repository was renamed or moved, add it again.`
  let said = ''
  try {
    const { message, error, errors } = JSON.parse(text) as Record<string, unknown>
    said = [message ?? error, ...Array.isArray(errors) ? errors.map(entry => typeof entry === 'string' ? entry : (Object(entry) as { message?: unknown }).message) : []].filter(Boolean).map(entry => typeof entry === 'string' ? entry : JSON.stringify(entry)).join(' ')
  } catch { /* A page of a proxy, which helps nobody. */ }
  const hint = status === 403 || status === 404 ? ' The bot may lack the right for this, or its token the scope.' : ''
  return `${host} refused with ${status}${said && `: ${said.replaceAll(/\s+/gu, ' ').slice(0, 300)}`}.${hint}`
}
