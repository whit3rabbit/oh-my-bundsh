/**
 * Finds the pull or merge request that a tool call or `/review` means, and reads it through the engine's forge service,
 * which runs `gh`, `glab` and `gt`.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { fitFiles, names, reveal, splitDiff } from './text.ts'

type Session = Agent['session']

// The parts of the engine's types that we use. Its forge packages are not on npm.

export interface Repository { readonly forge: string; readonly host: string; readonly owner: string; readonly name: string }
export interface Ref { readonly repository: Repository; readonly number: number }
export interface Failure { readonly code: string; readonly message: string }

export interface Snapshot {
  readonly title: string
  readonly state: 'open' | 'closed' | 'merged'
  readonly draft: boolean
  readonly author: string | null
  readonly headBranch: string
  readonly headSha: string
  readonly baseBranch: string
  readonly additions: number
  readonly deletions: number
  readonly mergeability: string
  readonly reviewDecision: string
  readonly checks: readonly { readonly name: string; readonly state: string }[]
  readonly checksRollup: string
  readonly checksTruncated: boolean
  readonly unresolvedThreads: number
  readonly threadsTruncated: boolean
}

export interface Thread {
  readonly id: string
  readonly path: string
  readonly current: { readonly startLine: number; readonly endLine: number } | null
  readonly original: { readonly startLine: number; readonly endLine: number } | null
  readonly side: 'L' | 'R'
  readonly resolved: boolean
  readonly viewerCanReply: boolean
  readonly comments: readonly { readonly author: { readonly login: string } | null; readonly body: string; readonly createdAt: string; readonly pending: boolean }[]
}

interface CheckFailures {
  readonly failures: readonly {
    readonly check: { readonly name: string }
    readonly annotations: readonly { readonly path: string; readonly line: number | null; readonly title: string | null; readonly message: string }[]
    readonly log: { readonly text: string; readonly truncated: boolean } | null
    readonly logFailure: Failure | null
  }[]
  readonly truncated: boolean
}

interface ActivityItem { readonly kind: string; readonly at: string; readonly actor: { readonly login: string } | null; readonly body?: string; readonly verdict?: string }

type CreateResult = { readonly ok: true; readonly ref: Ref; readonly existing: boolean } | { readonly ok: false } & Failure

export interface Forge {
  describe(forge: string): { readonly label: string; readonly changeRequestNoun: 'pull-request' | 'merge-request' } | undefined
  changeRequestFromUrl(url: string): Ref | undefined
  changeRequestUrl(ref: Ref): string
  findByHead(repository: Repository, branch: string, signal: AbortSignal): Promise<readonly Ref[] | Failure>
  readonly status: {
    fetchChecks(ref: Ref, signal: AbortSignal): Promise<Snapshot | Failure>
    fetchCheckFailures(ref: Ref, signal: AbortSignal): Promise<CheckFailures | Failure>
  }
  readonly code: {
    diff(ref: Ref, headSha: string, signal: AbortSignal): Promise<string | Failure>
    commits(ref: Ref, signal: AbortSignal): Promise<{ readonly commits: readonly { readonly sha: string; readonly title: string; readonly author: string | null; readonly authoredAt: string }[]; readonly truncated: boolean } | Failure | undefined>
  }
  readonly review: {
    read(ref: Ref, headSha: string, signal: AbortSignal): Promise<{ readonly threads: readonly Thread[]; readonly truncated: boolean } | Failure | undefined>
    write(ref: Ref, write: { headSha: string; kind: 'reply'; thread: string; body: string; pending: false }, signal: AbortSignal): Promise<{ readonly ok: true } | { readonly ok: false } & Failure>
  }
  readonly discussion: {
    readDescription(ref: Ref, signal: AbortSignal): Promise<{ readonly body: string } | Failure | undefined>
    readActivity(ref: Ref, signal: AbortSignal): Promise<{ readonly items: readonly ActivityItem[]; readonly truncated: boolean } | Failure | undefined>
    addComment(ref: Ref, body: string, signal: AbortSignal): Promise<Failure | undefined>
  }
  readonly actions: {
    create(repository: Repository, request: { head: string; base: string; title: string; body: string; draft: boolean }, signal: AbortSignal): Promise<CreateResult>
  }
}

interface PanelState {
  readonly checkout: { readonly state: 'pending' | 'none' } | { readonly state: 'failed'; readonly message: string } | { readonly state: 'ready'; readonly checkout: { readonly branch: string | null } }
  readonly repository: Repository | null
}

interface Panel {
  follow(session: Session, signal: AbortSignal): AsyncIterable<PanelState>
  revisit(id: Session['id'], signal: AbortSignal): Promise<void>
}

/** What `@bundsh/code-review` gets for `/review 123`, through the service `bundshForge`. */
export interface Changes {
  /** Such as `pull request #12 of team/demo`. */
  readonly label: string
  readonly url: string
  readonly headSha: string
  readonly diff: string
  /** Files that were too much to include, or to include whole. */
  readonly left: readonly string[]
}

/** Characters. About 40,000 tokens. */
const MAX_REVIEW = 150_000

/** Also for a provider that lacks a kind of read, which answers with nothing. */
export function good<T extends object | string>(value: T | Failure | undefined): T {
  if (value === undefined) throw new Error('This host does not offer that.')
  if (typeof value === 'object' && 'code' in value && 'message' in value) throw new Error(value.message)
  return value as T
}

export class Requests {
  constructor(private readonly ctx: Context) {}

  get forge(): Forge {
    return (this.ctx.get as (key: string) => unknown)('forge') as Forge
  }

  /** `pull request` or `merge request`. */
  noun({ forge }: Repository): string {
    return this.forge.describe(forge)?.changeRequestNoun === 'merge-request' ? 'merge request' : 'pull request'
  }

  label({ repository, number }: Ref): string {
    const noun = this.noun(repository)
    return `${noun} ${noun === 'merge request' ? '!' : '#'}${number} of ${repository.owner}/${repository.name}`
  }

  /**
   * The repository and branch that a session works in. The engine's panel reads them, with the session's own permissions
   * and nothing that a repository could make Git run. It remembers what it saw, so it is asked to look again.
   */
  async here(session: Session, signal: AbortSignal): Promise<{ repository: Repository; branch: string | null }> {
    const panel = (this.ctx.get as (key: string) => unknown)('forgePanel') as Panel
    const stop = new AbortController()
    const both = AbortSignal.any([signal, stop.signal])
    // The panel looks only while somebody follows it.
    const first = panel.follow(session, both)[Symbol.asyncIterator]()
    let second: AsyncIterator<PanelState> | undefined
    try {
      await first.next()
      await panel.revisit(session.id, signal)
      second = panel.follow(session, both)[Symbol.asyncIterator]()
      const { value } = await second.next() as { value: PanelState | undefined }
      signal.throwIfAborted()
      if (value === undefined || value.checkout.state === 'pending') throw new Error('The repository could not be read. Try again.')
      if (value.checkout.state === 'failed') throw new Error(`Git could not read the repository: ${value.checkout.message}`)
      if (value.checkout.state !== 'ready') throw new Error('This session does not work in a Git repository. Give the full address of the request.')
      if (value.repository === null) throw new Error('No remote of this repository is on a known GitHub, GitLab or Gitea host. The user can add hosts under Settings > GitHub & GitLab.')
      return { repository: value.repository, branch: value.checkout.checkout.branch }
    } finally {
      stop.abort()
      await Promise.allSettled([first.return?.(), second?.return?.()])
    }
  }

  /** `wanted` is a number, `#12`, `!12` or an address. Without it, the open request of the session's branch. */
  async find(session: Session, wanted: string | undefined, signal: AbortSignal): Promise<Ref> {
    const text = wanted?.trim() ?? ''
    if (/^https?:\/\//iu.test(text)) {
      const ref = this.forge.changeRequestFromUrl(text)
      if (ref === undefined) throw new Error('That is not the address of a pull or merge request on a known host. The user can add hosts under Settings > GitHub & GitLab.')
      return ref
    }
    const number = /^[#!]?([1-9]\d{0,9})$/u.exec(text)?.[1]
    if (text !== '' && number === undefined) throw new Error('A request is named by its number, such as 12, or by its full address.')
    const { repository, branch } = await this.here(session, signal)
    if (number !== undefined) return { repository, number: Number(number) }
    if (branch === null) throw new Error('No branch is checked out. Give the number of the request.')
    const [ref] = good(await this.forge.findByHead(repository, branch, signal))
    if (ref === undefined) throw new Error(`The branch ${JSON.stringify(branch)} has no open ${this.noun(repository)}. Give the number of another one.`)
    return ref
  }

  async changes(session: Session, wanted: string, signal: AbortSignal): Promise<Changes> {
    const ref = await this.find(session, wanted, signal)
    const { headSha } = good(await this.forge.status.fetchChecks(ref, signal))
    const files = splitDiff(reveal(good(await this.forge.code.diff(ref, headSha, signal))))
    if (files.length === 0) throw new Error(`The ${this.label(ref)} changes no files.`)
    const { text, left } = fitFiles(files, MAX_REVIEW)
    if (text === '') throw new Error(`Every file that the ${this.label(ref)} changes is too long to review at once: ${names(left)}`)
    return { label: this.label(ref), url: this.forge.changeRequestUrl(ref), headSha, diff: text, left }
  }
}
