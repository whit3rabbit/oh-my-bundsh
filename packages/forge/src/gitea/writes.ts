/** What a click of the user changes on Gitea. Each request is sent once, and names the commit that the user saw where one matters. */
import type {
  ChangeRequestActivity, ChangeRequestActivityItem, ChangeRequestRef, ChangeRequestSnapshot, ForgeActionFailure, ForgeActionProvider, ForgeCreateResult, ForgeFailure, ForgeLineComment,
  ForgeRepository, ForgeReviewProvider, ForgeReviewResult,
} from '@deepseek-ai/dsh-experimental-forge/types'
import { isFailure, type GiteaApi } from './gt.ts'
import { VERDICTS, actorOf, fields, jobOf, list, text, time, web, withAttachments, type Pull } from './read.ts'
import { giteaVersion, readThreads, writeThread } from './threads.ts'
import { apiPath, isCommit, requestPath, requestUrl } from './urls.ts'

/** What the provider lends to the writes. */
export interface Reads {
  pull(ref: ChangeRequestRef, signal: AbortSignal): Promise<Pull | ForgeFailure>
  /** With all checks. */
  snapshot(ref: ChangeRequestRef, signal: AbortSignal): Promise<ChangeRequestSnapshot | ForgeFailure>
  findByHead(repository: ForgeRepository, branch: string, signal: AbortSignal): Promise<readonly ChangeRequestRef[] | ForgeFailure>
  runId(ref: ChangeRequestRef, sha: string, run: number, signal: AbortSignal): Promise<number | ForgeFailure>
}

const MAX_ITEMS = 100
const PAGE = 50
const PAGES = 4
const STALE: ForgeActionFailure = { code: 'stale', message: 'the pull request has new commits' }
/** Gitea has no field for a draft: the title says it. A server can use other words, and then the title stays as it is. */
const DRAFT = /^\s*(?:\[wip\]|wip:|\[draft\]|draft:)\s*/iu

/** Nothing was sent yet, so nothing can have changed. */
const before = ({ code, message }: ForgeFailure): ForgeActionFailure => ({ code: code === 'unauthenticated' || code === 'stale' ? code : 'failed', message })

export function giteaActions(api: GiteaApi, reads: Reads): ForgeActionProvider {
  return {
    async create(repository, { head, base, title, body, draft }, signal): Promise<ForgeCreateResult> {
      const open = await reads.findByHead(repository, head, signal)
      if (isFailure(open)) return { ok: false, ...before(open) }
      if (open[0] !== undefined) return { ok: true, ref: open[0], existing: true }
      const sent = await api.write(repository.host, 'POST', `${apiPath(repository)}/pulls`, { head, base, title: draft && !DRAFT.test(title) ? `WIP: ${title}` : title, body }, signal)
      if ('code' in sent) {
        // Another program may have opened one in between.
        const now = sent.status === 409 ? await reads.findByHead(repository, head, signal) : []
        return !isFailure(now) && now[0] !== undefined ? { ok: true, ref: now[0], existing: true } : { ok: false, code: sent.code, message: sent.message }
      }
      const { number } = fields(sent.body)
      return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? { ok: true, ref: { repository, number }, existing: false }
        : { ok: false, code: 'unknown', message: 'the server sent an unexpected answer' }
    },
    async merge(ref, { method, headSha }, signal) {
      const pull = await reads.pull(ref, signal)
      if (isFailure(pull)) return before(pull)
      if (!isCommit(headSha) || pull.headSha !== headSha) return STALE
      // The server compares the commit again when it merges. Its rules stay in force: we never send `force_merge`.
      // The branch stays, whatever the repository's default is, because the button does not speak of it.
      const sent = await api.write(ref.repository.host, 'POST', `${requestPath(ref)}/merge`, { do: method, head_commit_id: headSha, delete_branch_after_merge: false }, signal)
      if (!('code' in sent)) return undefined
      if (sent.status === 409) {
        const now = await reads.pull(ref, signal)
        if (!isFailure(now) && now.headSha !== headSha) return STALE
      }
      return { code: sent.code, message: sent.message }
    },
    async markReady(ref, signal) {
      const pull = await reads.pull(ref, signal)
      if (isFailure(pull)) return before(pull)
      if (!pull.draft) return undefined
      const title = pull.title.replace(DRAFT, '')
      if (title === pull.title || title === '') return { code: 'failed', message: 'This server marks drafts in its own way. Change the title on the website.' }
      const sent = await api.write(ref.repository.host, 'PATCH', requestPath(ref), { title }, signal)
      if ('code' in sent) return { code: sent.code, message: sent.message }
      return fields(sent.body).draft === true ? { code: 'failed', message: 'The title was changed, but the server still treats this as a draft.' } : undefined
    },
    async rerunChecks(ref, { headSha }, signal) {
      const read = await reads.snapshot(ref, signal)
      if (isFailure(read)) return before(read)
      if (read.headSha !== headSha) return STALE
      const runs = (state: string): Set<number> => new Set(read.checks.flatMap(check => check.state === state && check.rerun !== null ? [jobOf(check.url!, ref.repository)!.run] : []))
      const pending = runs('pending')
      const failed = [...runs('failure')].filter(run => !pending.has(run))
      if (failed.length === 0) return { code: 'failed', message: 'No failed check can run again now.' }
      // All of them first, so that nothing starts if one is not known.
      const ids: number[] = []
      for (const run of failed) {
        const id = await reads.runId(ref, headSha, run, signal)
        if (isFailure(id)) return before(id)
        ids.push(id)
      }
      for (const [done, id] of ids.entries()) {
        const sent = await api.write(ref.repository.host, 'POST', `${apiPath(ref.repository)}/actions/runs/${id}/rerun-failed-jobs`, undefined, signal)
        if ('code' in sent) {
          const why = sent.status === 404 ? 'This server cannot run failed checks again for bundsh, or you may not. Use the website.' : sent.message
          return { code: sent.code, message: done === 0 ? why : `${done} of ${ids.length} runs started again, then: ${why}` }
        }
      }
      return undefined
    },
  }
}

export function giteaReview(api: GiteaApi, reads: Reads): ForgeReviewProvider {
  const lineOf = ({ path, side, startLine, endLine, body }: ForgeLineComment): object => startLine < endLine
    ? { path, body, line: endLine, side: side === 'L' ? 'LEFT' : 'RIGHT', start_line: startLine }
    : { path, body, [side === 'L' ? 'old_position' : 'new_position']: endLine }
  const EVENTS = { 'comment': 'COMMENT', 'approve': 'APPROVED', 'request-changes': 'REQUEST_CHANGES' } as const

  return {
    async read(ref, headSha, signal) {
      const pull = await reads.pull(ref, signal)
      return isFailure(pull) ? pull : pull.headSha === headSha ? readThreads(api, pull, ref, signal) : { code: 'stale', message: STALE.message }
    },
    async write(ref, write, signal) {
      const pull = await reads.pull(ref, signal)
      return isFailure(pull) ? { ok: false, code: pull.code === 'stale' ? 'stale' : 'failed', message: pull.message } : writeThread(api, pull, ref, write, signal)
    },
    async submit(ref, request, signal): Promise<ForgeReviewResult> {
      const refuse = ({ code, message }: ForgeActionFailure): ForgeReviewResult => ({ ok: false, code: code === 'unauthenticated' ? 'failed' : code, message })
      const { host } = ref.repository
      const pull = await reads.pull(ref, signal)
      if (isFailure(pull)) return refuse(before(pull))
      if (pull.headSha !== request.headSha) return refuse(STALE)
      const [event, body, comments] = request.kind === 'comment' ? ['comment', '', [request.comment]] as const : [request.event, request.body, request.comments] as const
      if (comments.some(({ startLine, endLine }) => startLine < endLine) && await giteaVersion(api, host, signal) < 29) {
        // It would put the comment nowhere.
        return refuse({ code: 'failed', message: 'This server takes comments on a single line only.' })
      }
      const sent = await api.write(host, 'POST', `${requestPath(ref)}/reviews`, { event: EVENTS[event], body, commit_id: request.headSha, comments: comments.map(lineOf) }, signal)
      return 'code' in sent ? refuse(sent) : { ok: true, url: web(fields(sent.body).html_url) ?? requestUrl(ref) }
    },
  }
}

export async function readActivity(api: GiteaApi, reads: Reads, ref: ChangeRequestRef, signal: AbortSignal): Promise<ChangeRequestActivity | ForgeFailure> {
  const { host } = ref.repository
  const pull = await reads.pull(ref, signal)
  if (isFailure(pull)) return pull
  const [comments, reviews, commits] = await Promise.all([
    // The server sends all of them, without pages.
    api.json(host, `${apiPath(ref.repository)}/issues/${ref.number}/comments`, signal),
    api.pages(host, `${requestPath(ref)}/reviews?limit=${PAGE}`, PAGES, signal),
    api.pages(host, `${requestPath(ref)}/commits?limit=${PAGE}&verification=false&files=false`, PAGES, signal),
  ])
  if ('code' in comments) return comments
  if (isFailure(reviews)) return reviews
  if (isFailure(commits)) return commits
  const items: ChangeRequestActivityItem[] = []
  for (const comment of list(comments.body)) {
    const at = time(comment.created_at)
    if (at !== null) items.push({ at, actor: actorOf(comment.user), kind: 'comment', body: withAttachments(text(comment.body) ?? '', host), url: web(comment.html_url) })
  }
  for (const review of reviews.flatMap(list)) {
    const [at, given] = [time(review.submitted_at), VERDICTS[String(review.state)]]
    if (at === null || given === undefined) continue
    items.push({
      at, actor: actorOf(review.user), kind: 'review', verdict: review.dismissed === true ? 'dismissed' : given, body: withAttachments(text(review.body) ?? '', host),
      comments: typeof review.comments_count === 'number' ? review.comments_count : 0, url: web(review.html_url),
    })
  }
  for (const entry of commits.flatMap(list)) {
    const commit = fields(entry.commit)
    const [at, sha] = [time(fields(commit.committer).date) ?? time(fields(commit.author).date), text(entry.sha)]
    if (at !== null && sha !== null) items.push({ at, actor: actorOf(entry.author), kind: 'commit', sha, title: (text(commit.message) ?? '').split('\n', 1)[0]! })
  }
  if (pull.state !== 'open' && pull.closedAt !== null) items.push({ at: pull.closedAt, actor: actorOf(pull.closedBy), kind: pull.state })
  items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return {
    items: items.slice(-MAX_ITEMS),
    truncated: items.length > MAX_ITEMS || reviews.length === PAGES || commits.length === PAGES,
    viewerCanComment: !pull.archived && (!pull.locked || pull.canPush),
  }
}

export async function addComment(api: GiteaApi, ref: ChangeRequestRef, body: string, signal: AbortSignal): Promise<ForgeActionFailure | undefined> {
  requestPath(ref)
  const sent = await api.write(ref.repository.host, 'POST', `${apiPath(ref.repository)}/issues/${ref.number}/comments`, { body }, signal)
  return 'code' in sent ? { code: sent.code, message: sent.message } : undefined
}
