/** Reads the server's JSON into the engine's terms. What the server sends is not trusted to have the documented shape. */
import type {
  ChangeRequestCheck, ForgeCheckId, ForgeCommentAuthor, MergeMethod, ChangeRequestRef, ChangeRequestReviewer, ChangeRequestSnapshot, CheckState, ChecksRollup, Mergeability, ReviewDecision, ReviewVerdict,
} from '@deepseek-ai/dsh-experimental-forge/types'
import { isCommit, requestUrl, webUrl } from './urls.ts'

type Fields = Readonly<Record<string, unknown>>
export const fields = (value: unknown): Fields => typeof value === 'object' && value !== null ? value as Fields : {}
export const list = (value: unknown): readonly Fields[] => Array.isArray(value) ? value.filter(entry => typeof entry === 'object' && entry !== null) as Fields[] : []
export const text = (value: unknown): string | null => typeof value === 'string' && value !== '' ? value : null
const count = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : 0
/** Go writes the year 1 for a time that is not known. */
export const time = (value: unknown): string | null => typeof value === 'string' && !value.startsWith('0001-') && Number.isFinite(Date.parse(value)) ? value : null
export const web = (value: unknown): string | null => typeof value === 'string' && /^https?:\/\//iu.test(value) ? value : null

/** What we need of a pull request, or undefined when the server sent something else. */
export interface Pull {
  readonly title: string
  readonly body: string
  readonly state: 'open' | 'closed' | 'merged'
  readonly draft: boolean
  readonly mergeable: boolean
  readonly author: string | null
  readonly headBranch: string
  readonly headSha: string
  readonly baseBranch: string
  readonly mergeBase: string | undefined
  readonly additions: number
  readonly deletions: number
  readonly requested: readonly Fields[]
  readonly requestedTeams: readonly Fields[]
  readonly labels: readonly Fields[]
  readonly createdAt: string
  readonly updatedAt: string
  readonly closedAt: string | null
  readonly closedBy: unknown
  readonly locked: boolean
  readonly archived: boolean
  /** Whether the signed-in user may write to the repository. A protected branch can still refuse. */
  readonly canPush: boolean
  /** What the repository allows, its usual one first. */
  readonly methods: readonly MergeMethod[]
}

export function pullOf(value: unknown): Pull | undefined {
  const pull = fields(value)
  const [head, base] = [fields(pull.head), fields(pull.base)]
  const [title, headSha, headRef, baseBranch, createdAt, updatedAt] = [text(pull.title), text(head.sha), text(head.ref), text(base.ref), time(pull.created_at), time(pull.updated_at)]
  if (title === null || headSha === null || !isCommit(headSha) || headRef === null || baseBranch === null || createdAt === null || updatedAt === null) return undefined
  const mergeBase = text(pull.merge_base)
  const repo = fields(base.repo)
  const rights = fields(repo.permissions)
  const allowed = ([['merge', repo.allow_merge_commits], ['squash', repo.allow_squash_merge], ['rebase', repo.allow_rebase]] as const).flatMap(([method, allow]) => allow === true ? [method] : [])
  return {
    title, headSha, baseBranch, createdAt, updatedAt,
    body: text(pull.body) ?? '',
    state: pull.merged === true ? 'merged' : pull.state === 'open' ? 'open' : 'closed',
    draft: pull.draft === true,
    mergeable: pull.mergeable === true,
    author: text(fields(pull.user).login),
    // The server names a deleted branch by its own ref. The label then still has the branch.
    headBranch: headRef.startsWith('refs/pull/') ? text(head.label) ?? headRef : headRef,
    mergeBase: mergeBase !== null && isCommit(mergeBase) ? mergeBase : undefined,
    additions: count(pull.additions),
    deletions: count(pull.deletions),
    requested: list(pull.requested_reviewers),
    requestedTeams: list(pull.requested_reviewers_teams),
    labels: list(pull.labels),
    closedAt: time(pull.merged_at) ?? time(pull.closed_at),
    closedBy: pull.merged_by,
    locked: pull.is_locked === true,
    archived: repo.archived === true,
    canPush: rights.push === true || rights.admin === true,
    methods: allowed.toSorted((a, b) => Number(b === repo.default_merge_style) - Number(a === repo.default_merge_style)),
  }
}

const STATES: Record<string, CheckState> = {
  success: 'success', failure: 'failure', error: 'failure', pending: 'pending', running: 'pending', skipped: 'skipped', warning: 'neutral',
}

export interface Checks { readonly checks: readonly ChangeRequestCheck[]; readonly truncated: boolean; readonly rollup: ChecksRollup }

/** @param pages - of the combined status of one commit. */
export function checksOf(pages: readonly unknown[], { repository }: ChangeRequestRef): Checks {
  const statuses = pages.flatMap(page => list(fields(page).statuses))
  const checks = statuses.map((status): ChangeRequestCheck => {
    const context = text(status.context) ?? 'check'
    const state = STATES[String(status.status)] ?? 'neutral'
    const target = text(status.target_url)
    // Gitea's own jobs have an address without the server, others have a whole one.
    const url = target?.startsWith('/') === true && !target.startsWith('//') ? `https://${repository.host}${target}` : web(target)
    const own = url === null ? undefined : jobOf(url, repository)
    const [, workflow, job] = own !== undefined ? /^(.+?) \/ (.+)$/su.exec(context) ?? [] : []
    return {
      name: job ?? context, workflow: workflow ?? null, state, url, rerun: own === undefined ? null : `run ${own.run}` as ForgeCheckId,
      startedAt: state === 'pending' ? time(status.created_at) : null,
      completedAt: state === 'pending' ? null : time(status.updated_at),
    }
  })
  const total = Math.max(0, ...pages.map(page => count(fields(page).total_count)))
  const truncated = total > checks.length
  const has = (state: CheckState): boolean => checks.some(check => check.state === state)
  // The server's own verdict covers the checks that we did not read.
  const all = truncated ? STATES[String(fields(pages[0]).state)] : undefined
  const rollup = has('failure') || all === 'failure' ? 'failure' : has('pending') || all === 'pending' ? 'pending' : checks.length === 0 ? 'none' : 'success'
  return { checks, truncated, rollup }
}

/** The run and the job in the address of a check that Gitea Actions made. */
export function jobOf(url: string, repository: ChangeRequestRef['repository']): { readonly run: number; readonly job: number } | undefined {
  const base = `${webUrl(repository)}/actions/runs/`.toLowerCase()
  if (!url.toLowerCase().startsWith(base)) return undefined
  const [, run, job] = /^(\d+)\/jobs\/(\d+)(?:[/?#]|$)/u.exec(url.slice(base.length)) ?? []
  return run === undefined ? undefined : { run: Number(run), job: Number(job) }
}

export const VERDICTS: Record<string, ReviewVerdict> = { APPROVED: 'approved', REQUEST_CHANGES: 'changes-requested', COMMENT: 'commented' }

export function actorOf(value: unknown): ForgeCommentAuthor | null {
  const who = person(fields(value))
  return who === undefined ? null : { login: who.login, avatarUrl: who.avatarUrl, bot: who.kind === 'bot' } as ForgeCommentAuthor
}

/** An attachment is named without the server. */
export const withAttachments = (body: string, host: string): string => body.replaceAll(/(\]\(|\bsrc=")(?=\/attachments\/)/gu, `$1https://${host}`)

function person(user: Fields): Pick<ChangeRequestReviewer, 'kind' | 'login' | 'avatarUrl'> | undefined {
  const login = text(user.login)
  return login === null ? undefined : { kind: user.type === 'Bot' ? 'bot' : 'user', login, avatarUrl: web(user.avatar_url) }
}

export function reviewersOf(pull: Pull, reviews: readonly Fields[]): { readonly reviewers: readonly ChangeRequestReviewer[]; readonly decision: ReviewDecision } {
  const found = new Map<string, ChangeRequestReviewer>()
  /** What counts for the branch rules: an approval or a refusal by someone who may give one, which nobody has dismissed. */
  const official = new Map<string, ReviewVerdict>()
  for (const user of pull.requested) {
    const who = person(user)
    if (who) found.set(who.login, { ...who, requested: true, codeOwner: false, verdict: null, reviewedSha: null })
  }
  for (const team of pull.requestedTeams) {
    const [organization, name] = [text(fields(team.organization).username) ?? text(fields(team.organization).name), text(team.name)]
    if (name === null) continue
    const login = organization === null ? name : `${organization}/${name}`
    found.set(login, { kind: 'team', login, avatarUrl: null, requested: true, codeOwner: false, verdict: null, reviewedSha: null })
  }
  // Oldest first, so that a later review replaces an earlier one.
  for (const review of [...reviews].sort((a, b) => count(a.id) - count(b.id))) {
    const who = person(fields(review.user))
    const given = VERDICTS[String(review.state)]
    if (who === undefined || who.login === pull.author) continue
    const before = found.get(who.login)
    if (review.state === 'REQUEST_REVIEW' && before) found.set(who.login, { ...before, requested: true })
    if (given === undefined) continue
    const verdict = review.dismissed === true ? 'dismissed' : given
    // The server still lists someone as asked who has answered. Only a new request, which comes later, counts.
    // A comment does not take back an approval.
    if (given === 'commented' && before?.verdict != null) continue
    found.set(who.login, { ...who, requested: given === 'commented' && before?.requested === true, codeOwner: false, verdict, reviewedSha: text(review.commit_id) })
    if (review.official === true) official.set(who.login, verdict)
  }
  const verdicts = [...official.values()]
  const reviewers = [...found.values()]
  return {
    reviewers,
    decision: verdicts.includes('changes-requested') ? 'changes-requested' : verdicts.includes('approved') ? 'approved'
      : reviewers.some(({ requested }) => requested) ? 'review-required' : 'none',
  }
}

/** How long the server may still be looking for conflicts after a change. */
const CHECKING = 60_000

/** The server says "not mergeable" for a conflict, for a draft, and while it looks. Only the first may be shown as a conflict. */
export function mergeabilityOf(pull: Pull, now: number): Mergeability {
  if (pull.state !== 'open') return 'unknown'
  if (pull.mergeable) return 'mergeable'
  return pull.draft || now - Date.parse(pull.updatedAt) < CHECKING ? 'unknown' : 'conflicting'
}

export function snapshotOf(ref: ChangeRequestRef, pull: Pull, { checks, truncated, rollup }: Checks, reviews: readonly Fields[], reviewsTruncated: boolean, now = Date.now()): ChangeRequestSnapshot {
  const { reviewers, decision } = reviewersOf(pull, reviews)
  const mergeability = mergeabilityOf(pull, now)
  const canWrite = pull.canPush && !pull.archived
  return {
    ref, url: requestUrl(ref), title: pull.title, state: pull.state, draft: pull.draft, author: pull.author,
    headBranch: pull.headBranch, headSha: pull.headSha, baseBranch: pull.baseBranch, ...pull.mergeBase !== undefined && { baseSha: pull.mergeBase },
    additions: pull.additions, deletions: pull.deletions,
    mergeability,
    // The server does not say here what the branch still asks for. It refuses the merge then, and says why.
    mergeReady: canWrite && mergeability === 'mergeable' && !pull.draft && pull.methods.length > 0, mergeMethods: canWrite ? pull.methods : [], branchUpdates: [],
    reviewDecision: decision, reviewers, reviewersTruncated: reviewsTruncated, canRequestReviews: false,
    checks, checksRollup: rollup, checksTruncated: truncated, canRerunChecks: canWrite,
    unresolvedThreads: 0,
    // Counting them takes a request for each review. So the page shows "0+" where there can be some.
    threadsTruncated: reviewsTruncated || reviews.some(review => count(review.comments_count) > 0), closingIssues: [], closingIssuesTruncated: false,
    updatedAt: pull.updatedAt, closedAt: pull.closedAt,
  }
}
