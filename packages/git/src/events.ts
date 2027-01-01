/**
 * What happened lately in a repository: issues, requests, and comments on them. For `@bundsh/inbox`, through the service
 * `bundshForgeEvents`. Nothing here can change something on a host: every call is a GET.
 */
import type { Repository } from './requests.ts'
import { fields, list, text, time, web } from './gitea/read.ts'
import { failureOf, gtRunner, type GitAuthLookup } from './gitea/gt.ts'
import { runner, type Ran, type Run, type TrustedPath } from './forge-run.ts'
import { clip, reveal } from './text.ts'

type Fields = Readonly<Record<string, unknown>>

export interface Person { readonly id: string; readonly login: string; readonly bot: boolean }

export interface ForgeEvent {
  /** Stays the same when the text is edited. */
  readonly id: string
  /** `subject` is an issue or a request itself. */
  readonly kind: 'subject' | 'comment'
  readonly number: number
  /** Whether it is about a pull or merge request, not an issue. */
  readonly request: boolean
  /** Empty when the host did not send it. */
  readonly title: string
  readonly open: boolean
  readonly url: string
  readonly author: Person | null
  /** Logins. Only of a subject. */
  readonly assignees: readonly string[]
  /** Written by strangers, with hidden characters shown as their number. */
  readonly body: string
  readonly at: string
  /** Null when the host does not say. */
  readonly edited: boolean | null
}

export interface Events {
  readonly events: readonly ForgeEvent[]
  /** Whether there was more than is read at once. */
  readonly truncated: boolean
}

export interface EventReader {
  /** @returns undefined for an address on a host that no provider serves. */
  repository(address: string): Repository | undefined
  /** @throws with a message for the user. */
  recent(repository: Repository, since: Date, signal: AbortSignal): Promise<Events>
}
/** For this plugin only. */
export interface OwnAccount {
  /** The accounts that the user is signed in with: that of a token from Settings > Git, and that of `gh`, `glab` or `gt`. */
  own(repository: Repository, signal: AbortSignal): Promise<readonly string[]>
}

/** The part of the engine's forge service that this needs. */
export interface EventSource { repositoryFromRemote(url: string): Repository | undefined }

const PAGES = 3
const MAX_BODY = 20_000
const MAX_TITLE = 300

const TOOLS = {
  github: { name: 'gh', redirecting: /^GH_(?!CONFIG_DIR$)/iu, env: { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', GH_TELEMETRY: 'false', GH_PAGER: '' } },
  gitlab: {
    name: 'glab', redirecting: /^(?:GITLAB_|GL_HOST$|GLAB_(?!CONFIG_DIR$)|GIT_REMOTE_|REMOTE_)/iu,
    env: { GLAB_NO_PROMPT: '1', GLAB_CHECK_UPDATE: 'false', GLAB_SEND_TELEMETRY: 'false', GLAB_PAGER: 'cat', GLAB_COLOR: 'never' },
  },
} as const

/** `gh` and `glab` write a sentence, with the status in it. */
function said({ code, stderr }: Ran, tool: string, host: string): string {
  const message = stderr.trim().split('\n').at(-1)?.slice(0, 500) || `${tool} ended with status ${code}`
  const status = /\bHTTP (\d{3})\b/u.exec(stderr)?.[1] ?? /\b(40[134]|429)\b/u.exec(stderr)?.[1]
  if (status === '401' || /\bauth login\b/u.test(stderr)) return signIn(tool, host)
  if (status === '404') return 'The host knows no such repository, or your sign-in may not see it.'
  return message
}
const signIn = (tool: string, host: string): string => `You are not signed in. Run \`${tool} auth login ${tool === 'gt' ? '--host' : '--hostname'} ${host}\` in a terminal.`

type Get = (path: string) => Promise<unknown>
class SignedOutError extends Error {}

function person(value: unknown): Person | null {
  const { id, login, username, type, bot } = fields(value)
  const name = text(login) ?? text(username)
  return name === null || (typeof id !== 'number' && typeof id !== 'string') ? null : { id: String(id), login: name, bot: type === 'Bot' || bot === true }
}

const whole = (value: unknown): number | undefined => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
const clean = (value: unknown, max: number): string => clip(reveal(text(value) ?? ''), max)

interface Raw { id: unknown; prefix: string; number: unknown; request: boolean; title?: unknown; open?: boolean; url: unknown; author: unknown; assignees?: unknown; body: unknown; at: unknown; changed?: unknown }

/** An entry that lacks what the inbox needs is left out. */
function event(raw: Raw): ForgeEvent[] {
  const [id, number, url, at] = [whole(raw.id), whole(raw.number), web(raw.url), time(raw.at)]
  if (id === undefined || number === undefined || url === null || at === null) return []
  const changed = time(raw.changed)
  return [{
    id: `${raw.prefix}:${id}`, kind: raw.prefix === 'subject' || raw.prefix === 'request' ? 'subject' : 'comment', number, request: raw.request,
    title: clean(raw.title, MAX_TITLE), open: raw.open ?? true, url, author: person(raw.author), assignees: list(raw.assignees).flatMap(entry => person(entry)?.login ?? []),
    body: clean(raw.body, MAX_BODY), at: new Date(at).toISOString(),
    // Hosts save a new comment in two steps, which can take a second.
    edited: changed === null ? null : Date.parse(changed) - Date.parse(at) > 2_000,
  }]
}

const numberIn = (address: unknown): number | undefined => whole(Number(/\/(?:issues|pulls?)\/(\d+)(?:$|[#?])/u.exec(text(address) ?? '')?.[1]))

/** The pages of a list, until one is not full. */
async function pages(get: Get, path: string, size: number, max = PAGES): Promise<{ entries: Fields[]; truncated: boolean }> {
  const entries: Fields[] = []
  for (let page = 1; page <= max; page++) {
    const answer = await get(`${path}&page=${page}`)
    if (!Array.isArray(answer)) throw new Error('The host sent an unexpected answer.')
    entries.push(...list(answer))
    if (answer.length < size) return { entries, truncated: false }
  }
  return { entries, truncated: true }
}

const NAME = /^(?!\.{1,2}$)[\w.-]+$/u

function names({ owner, name }: Repository): string {
  const path = `${owner}/${name}`
  if (!path.split('/').every(part => NAME.test(part))) throw new Error('That is not the name of a repository.')
  return path
}

async function github(get: Get, repository: Repository, since: string): Promise<Events> {
  const root = `repos/${names(repository)}`
  const query = `sort=updated&direction=desc&since=${since}&per_page=100`
  const [subjects, comments, lines] = await Promise.all([
    pages(get, `${root}/issues?state=all&${query}`, 100), pages(get, `${root}/issues/comments?${query}`, 100), pages(get, `${root}/pulls/comments?${query}`, 100),
  ])
  return joined([
    ...subjects.entries.flatMap(it => event({ id: it.number, prefix: 'subject', number: it.number, request: it.pull_request != null, title: it.title, open: it.state === 'open', url: it.html_url, author: it.user, assignees: it.assignees, body: it.body, at: it.created_at })),
    ...comments.entries.flatMap(it => event({ id: it.id, prefix: 'comment', number: numberIn(it.issue_url), request: (text(it.html_url) ?? '').includes('/pull/'), url: it.html_url, author: it.user, body: it.body, at: it.created_at, changed: it.updated_at })),
    ...lines.entries.flatMap(it => event({ id: it.id, prefix: 'line', number: numberIn(it.pull_request_url), request: true, url: it.html_url, author: it.user, body: it.body, at: it.created_at, changed: it.updated_at })),
  ], subjects.truncated || comments.truncated || lines.truncated)
}

async function gitea(get: Get, repository: Repository, since: string): Promise<Events> {
  const root = `repos/${names(repository)}`
  const [subjects, comments] = await Promise.all([
    pages(get, `${root}/issues?state=all&since=${since}&limit=50`, 50, PAGES * 2),
    // The oldest come first and no server can turn that around, so more pages are read to reach the newest.
    pages(get, `${root}/issues/comments?since=${since}&limit=50`, 50, 10),
  ])
  return joined([
    ...subjects.entries.flatMap(it => event({ id: it.number, prefix: 'subject', number: it.number, request: typeof it.pull_request === 'object' && it.pull_request !== null, title: it.title, open: it.state === 'open', url: it.html_url, author: it.user, assignees: it.assignees, body: it.body, at: it.created_at })),
    ...comments.entries.flatMap((it) => {
      const pr = text(it.pull_request_url)
      return event({ id: it.id, prefix: 'comment', number: numberIn(pr ?? it.issue_url), request: pr !== null || (text(it.html_url) ?? '').includes('/pulls/'), url: it.html_url, author: it.user, body: it.body, at: it.created_at, changed: it.updated_at })
    }),
  ], subjects.truncated || comments.truncated)
}

async function gitlab(get: Get, repository: Repository, since: string): Promise<Events> {
  const root = `projects/${encodeURIComponent(names(repository))}`
  const query = `scope=all&order_by=updated_at&sort=desc&updated_after=${since}&per_page=100`
  // It takes a day, not a time, and leaves that day out.
  const before = new Date(Date.parse(since) - 24 * 60 * 60_000).toISOString().slice(0, 10)
  const [issues, requests, notes] = await Promise.all([
    pages(get, `${root}/issues?${query}`, 100), pages(get, `${root}/merge_requests?${query}`, 100), pages(get, `${root}/events?action=commented&after=${before}&per_page=100`, 100),
  ])
  const subject = (prefix: string) => (it: Fields): ForgeEvent[] =>
    event({ id: it.iid, prefix, number: it.iid, request: prefix === 'request', title: it.title, open: it.state === 'opened', url: it.web_url, author: it.author, assignees: it.assignees, body: it.description, at: it.created_at })
  return joined([
    ...issues.entries.flatMap(subject('subject')),
    ...requests.entries.flatMap(subject('request')),
    ...notes.entries.flatMap((it) => {
      const note = fields(it.note)
      // Notes on commits and snippets have no number.
      if (note.system === true || (note.noteable_type !== 'Issue' && note.noteable_type !== 'MergeRequest')) return []
      const request = note.noteable_type === 'MergeRequest'
      const url = `https://${repository.host}/${repository.owner}/${repository.name}/-/${request ? 'merge_requests' : 'issues'}/${String(note.noteable_iid)}#note_${String(note.id)}`
      return event({ id: note.id, prefix: 'comment', number: note.noteable_iid, request, title: it.target_title, url, author: note.author, body: note.body, at: note.created_at, changed: note.updated_at })
    }),
  ], issues.truncated || requests.truncated || notes.truncated)
}

/** Newest first. A comment gets the title and the state of what it is on. */
function joined(events: readonly ForgeEvent[], truncated: boolean): Events {
  const key = ({ request, number }: ForgeEvent): string => `${request} ${number}`
  const subjects = new Map(events.filter(({ kind }) => kind === 'subject').map(it => [key(it), it]))
  const all = events.map((it): ForgeEvent => {
    const on = it.kind === 'comment' ? subjects.get(key(it)) : undefined
    return on === undefined ? it : { ...it, title: on.title, open: on.open }
  })
  return { events: all.sort((a, b) => b.at.localeCompare(a.at)), truncated }
}

type ForgeKind = 'github' | 'gitlab' | 'gitea'

async function fetchGet(
  family: ForgeKind,
  host: string,
  path: string,
  token: string,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<unknown> {
  const root = family === 'gitlab' ? `https://${host}/api/v4`
    : family === 'gitea' ? `https://${host}/api/v1`
      : host === 'github.com' || host.endsWith('.ghe.com') ? `https://api.${host}` : `https://${host}/api/v3`
  const header: Record<string, string> = family === 'gitlab'
    ? { 'PRIVATE-TOKEN': token }
    : family === 'gitea'
      ? { authorization: `token ${token}` }
      : { authorization: `Bearer ${token}` }
  const response = await fetcher(`${root}/${path.replace(/^\/+/u, '')}`, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    headers: { ...header, accept: 'application/json', 'user-agent': 'bundsh' },
  })
  if (response.status === 401) {
    await response.body?.cancel()
    throw new Error(`The token for ${host} was not accepted. Update it under Settings > Git.`)
  }
  if (response.status === 404) {
    await response.body?.cancel()
    throw new Error('The host knows no such repository, or your sign-in may not see it.')
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    throw new Error(`${host} redirected the request, which is refused to protect your token.`)
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`${host} answered HTTP ${response.status}.`)
  }
  const raw = await response.text()
  if (Buffer.byteLength(raw) > 8 * 1024 * 1024) {
    throw new Error(`the answer from ${host} has more than ${8 * 1024 * 1024} bytes`)
  }
  try { return JSON.parse(raw) } catch { throw new Error('The host sent something that is not JSON.') }
}

export function eventReader(
  forge: EventSource,
  trustedPath: TrustedPath,
  auth?: () => GitAuthLookup | undefined,
  fetcher: typeof fetch = fetch,
): EventReader & OwnAccount {
  const tools: Record<string, { run: Run; tool: string; read: typeof github }> = {
    github: { run: runner(TOOLS.github, trustedPath), tool: 'gh', read: github },
    gitlab: { run: runner(TOOLS.gitlab, trustedPath), tool: 'glab', read: gitlab },
    gitea: { run: gtRunner(trustedPath), tool: 'gt', read: gitea },
  }
  /** Asks as the user, with GET requests only: `get` with a token of Settings > Git if there is one, `ask` always through the program. */
  const reach = ({ forge: family, host, owner, name }: Repository, signal: AbortSignal): { get: Get; ask: Get; token: () => Promise<string | undefined>; read: typeof github } => {
    const known = Object.hasOwn(tools, family) ? tools[family] : undefined
    // The list of hosts may have changed since the repository was added.
    const served = forge.repositoryFromRemote(`https://${host}/${owner}/${name}`)
    if (known === undefined || served?.forge !== family || served.host !== host) throw new Error(`${host} is not in the list of hosts any more. Add it under Settings > Git.`)
    const { run, tool, read } = known
    const kind = family as ForgeKind
    const token = async (): Promise<string | undefined> => (await auth?.()?.tokenFor(kind, host))?.token
    let tokenPromise: Promise<string | undefined> | undefined
    const cachedTokenOnce = (): Promise<string | undefined> => (tokenPromise ??= token())
    const ask: Get = async (path) => {
      const ran = await run(tool === 'gt' ? ['--no-input', '--host', host, 'api', path] : ['api', '--hostname', host, path], signal)
      if ('message' in ran) {
        if (ran.code === 'tool-missing') throw new SignedOutError(`${tool} was not found. Install it, and sign in with it.`)
        throw new Error(ran.message)
      }
      if (ran.code !== 0) {
        const failure = tool === 'gt' ? failureOf(ran) : undefined
        const why = failure === undefined ? said(ran, tool, host)
          : failure.code === 'unauthenticated' ? signIn(tool, host) : failure.code === 'not-found' ? 'The host knows no such repository, or your sign-in may not see it.' : failure.message
        throw why === signIn(tool, host) ? new SignedOutError(why) : new Error(why)
      }
      try { return JSON.parse(ran.stdout) } catch { throw new Error('The host sent something that is not JSON.') }
    }
    const get: Get = async (path) => {
      const secret = await cachedTokenOnce()
      return secret === undefined ? ask(path) : fetchGet(kind, host, path, secret, signal, fetcher)
    }
    return { get, ask, token, read }
  }
  return {
    repository(address) {
      const wanted = address.trim().replace(/\/+$/u, '')
      const found = forge.repositoryFromRemote(/^[\w.-]+(?::\d+)?\/[^:]+$/u.test(wanted) ? `https://${wanted}` : wanted)
      return found && { forge: found.forge, host: found.host, owner: found.owner, name: found.name }
    },
    async recent(repository, since, signal) {
      const { get, read } = reach(repository, signal)
      return read(get, repository, since.toISOString().replace(/\.\d+/u, ''))
    },
    async own(repository, signal) {
      const { get, ask, token } = reach(repository, signal)
      const named = async (from: Get): Promise<string> => {
        const who = person({ id: 0, ...fields(await from('user')) })
        if (who === null) throw new Error('The host did not say who you are.')
        return who.login
      }
      if (await token() === undefined) return [await named(ask)]
      // The program can be signed in as someone else, who is the user as well. Only a program without a sign-in has nobody to name.
      const [read, program] = await Promise.all([named(get), named(ask).catch((error: unknown) => {
        if (error instanceof SignedOutError) return undefined
        throw error
      })])
      return program === undefined ? [read] : [read, program]
    },
  }
}
