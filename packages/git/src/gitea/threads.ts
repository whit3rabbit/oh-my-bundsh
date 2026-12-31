/** Review threads. Gitea keeps comments with the review that brought them, and names no threads. */
import type {
  ForgeAnchor, ForgeCommentId, ForgeFailure, ForgeReviewComment, ForgeReviewData, ForgeReviewThread, ForgeReviewWrite, ForgeReviewWriteResult, ForgeThreadId,
  ChangeRequestRef,
} from '@deepseek-ai/dsh-experimental-forge/types'
import { isFailure, pool, type GiteaApi } from './gt.ts'
import { actorOf, fields, list, text, time, web, withAttachments, type Pull } from './read.ts'
import { isCommit, requestPath } from './urls.ts'

type Fields = Readonly<Record<string, unknown>>

const PAGE = 50
const PAGES = 4
const PARALLEL = 3
/** Each needs a request of its own. */
const MAX_REVIEWS = 60

const line = (value: unknown): number => typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0
const anchor = (commit: unknown, startLine: number, endLine: number): ForgeAnchor | null =>
  typeof commit === 'string' && isCommit(commit) && endLine > 0 ? { commit, startLine: startLine > 0 && startLine < endLine ? startLine : endLine, endLine } : null

/** The main number of Gitea's version, or 0 for Forgejo, which counts its own and names the one of Gitea after a plus sign. */
export async function giteaVersion(api: GiteaApi, host: string, signal: AbortSignal): Promise<number> {
  const answer = await api.json(host, 'version', signal)
  const version = 'code' in answer ? '' : String(fields(answer.body).version)
  return version.includes('+gitea') ? 0 : Number(/^v?(\d+)\./u.exec(version)?.[1] ?? 0)
}

interface Place { readonly side: 'L' | 'R'; readonly current: ForgeAnchor | null; readonly original: ForgeAnchor | null; readonly end: number }

function placeOf(comment: Fields, review: Fields, headSha: string): Place {
  if ('original_line' in comment) {
    // Gitea 29 follows a comment to the newest commit, and sends no line once its text is gone.
    const side = comment.side === 'LEFT' ? 'L' : 'R'
    const sameSide = comment.start_side == null || comment.start_side === comment.side
    const start = (value: unknown): number => sameSide ? line(value) : 0
    const end = line(comment.original_line)
    return { side, end, current: anchor(headSha, start(comment.start_line), line(comment.line)), original: anchor(text(comment.original_commit_id) ?? review.commit_id, start(comment.original_start_line), end) }
  }
  const side = line(comment.position) === 0 && line(comment.original_position) > 0 ? 'L' : 'R'
  const start = line(comment.position) || line(comment.original_position)
  const end = start === 0 ? 0 : start + line(comment.extra_lines_count)
  // Older servers do not say whether the lines are still there, so only those of the newest commit count as current.
  const original = anchor(review.commit_id, start, end)
  return { side, end, original, current: review.commit_id === headSha ? original : null }
}

export async function readThreads(api: GiteaApi, pull: Pull, ref: ChangeRequestRef, signal: AbortSignal): Promise<ForgeReviewData | ForgeFailure> {
  const { host } = ref.repository
  const [pages, version] = await Promise.all([api.pages(host, `${requestPath(ref)}/reviews?limit=${PAGE}`, PAGES, signal), giteaVersion(api, host, signal)])
  if (isFailure(pages)) return pages
  const reviews = pages.flatMap(list).filter(({ id, comments_count }) => typeof id === 'number' && line(comments_count) > 0)
  const newest = reviews.slice(-MAX_REVIEWS)
  const answers: (readonly Fields[] | ForgeFailure)[] = []
  await pool(newest, PARALLEL, async ({ id }, index) => {
    const answer = await api.json(host, `${requestPath(ref)}/reviews/${String(id)}/comments`, signal)
    answers[index] = 'code' in answer ? answer : list(answer.body)
  })
  const all: { id: number; comment: Fields; review: Fields; place: Place; path: string; createdAt: string }[] = []
  for (const [index, comments] of answers.entries()) {
    if (isFailure(comments)) return comments
    const review = newest[index]!
    for (const comment of comments) {
      const [path, createdAt] = [text(comment.path), time(comment.created_at)]
      if (typeof comment.id !== 'number' || path === null || createdAt === null) continue
      all.push({ id: comment.id, comment, review, place: placeOf(comment, review, pull.headSha), path, createdAt })
    }
  }
  all.sort((a, b) => a.id - b.id)
  const groups = new Map<string, typeof all>()
  const keys = new Map<number, string>()
  for (const entry of all) {
    const { id, comment, path, place: { side, end } } = entry
    // Gitea 29 names the first comment and the commit it was written on, but neither for comments that are older than
    // that version. Those belong together when they are on the same line, as on the website.
    const key = keys.get(line(comment.in_reply_to_id)) ?? (text(comment.original_commit_id) === null || !('original_line' in comment) ? JSON.stringify([path, side, end]) : String(id))
    keys.set(id, key)
    groups.set(key, [...groups.get(key) ?? [], entry])
  }
  const mayWrite = !pull.archived && (!pull.locked || pull.canPush)
  const threads = [...groups.values()].map((entries): ForgeReviewThread => {
    const first = entries[0]!
    const { side, current, original, end } = first.place
    return {
      id: String(first.id) as ForgeThreadId, path: first.path, side, current, original, subject: end === 0 ? 'file' : 'line',
      diffHunk: text(first.comment.diff_hunk), resolved: typeof first.comment.resolver === 'object' && first.comment.resolver !== null,
      viewerCanReply: version >= 28 && mayWrite && first.review.state !== 'PENDING', viewerCanResolve: false,
      comments: entries.map(({ id, comment, review, createdAt }): ForgeReviewComment => ({
        id: String(id) as ForgeCommentId, author: actorOf(comment.user), body: withAttachments(text(comment.body) ?? '', host), createdAt,
        pending: review.state === 'PENDING', url: web(comment.html_url), viewerCanEdit: false, viewerCanDelete: false,
      })),
    }
  })
  return {
    headSha: pull.headSha, viewer: null, threads, truncated: pages.length === PAGES || newest.length < reviews.length, pendingReview: null, viewerCanReview: false,
    // The contract wants none without a pending review, but the page then allows no decision in **Submit review** either.
    reviewEvents: mayWrite ? ['comment', 'approve', 'request-changes'] : [],
  }
}

/** Only a reply, and only for the commit that the user saw. */
export async function writeThread(api: GiteaApi, pull: Pull, ref: ChangeRequestRef, write: ForgeReviewWrite, signal: AbortSignal): Promise<ForgeReviewWriteResult> {
  if (write.kind !== 'reply' || write.pending) return { ok: false, code: 'unsupported', message: 'bundsh can only reply in a thread on Gitea. Use the website for the rest.' }
  if (pull.headSha !== write.headSha) return { ok: false, code: 'stale', message: 'the pull request has new commits' }
  if (!/^[1-9]\d{0,15}$/u.test(write.thread)) return { ok: false, code: 'failed', message: 'there is no such thread' }
  const sent = await api.write(ref.repository.host, 'POST', `${requestPath(ref)}/comments/${write.thread}/replies`, { body: write.body }, signal)
  return 'code' in sent ? { ok: false, code: sent.code === 'unauthenticated' ? 'failed' : sent.code, message: sent.message } : { ok: true }
}
