/** The provider for Gitea in `packages/git`, with a stand-in for `gt`. The answers have the shape that gitea.com (29) and Forgejo 17 sent, cut to what matters. */
import { afterEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, parse } from 'node:path'
import type { ChangeRequestSnapshot, ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'
import { failureOf, gtRunner, type Gt } from '../packages/git/src/gitea/gt.ts'
import { giteaProvider } from '../packages/git/src/gitea/provider.ts'
import { mergeabilityOf, pullOf } from '../packages/git/src/gitea/read.ts'
import { filePath, repositoryOf, requestOf } from '../packages/git/src/gitea/urls.ts'
import { temp } from './helpers.ts'

const signal = AbortSignal.timeout(20_000)
const HEAD = 'd4ac7c2272a1fd9bc3a8f7efb05638325f0fa0ed685bc1fc436d7b5ad2fa655e'
const BASE = 'f7292ebca97fe92c3f0f31d81c012070279b1208e59849e4bba6b7ad898ea40f'
const MIDDLE = 'a'.repeat(64)
const repository = { forge: 'gitea', host: 'gitea.com', owner: 'gitea', name: 'cli' }
const ref = { repository, number: 160 }
const at = 'repos/gitea/cli'

const user = (login: string, more = {}) => ({ id: 1, login, avatar_url: `https://gitea.com/avatars/${login}`, ...more })
const pull = (more = {}) => ({
  number: 160, title: 'Leave winget alone', body: 'Why.', state: 'open', draft: false, merged: false, merged_at: null, closed_at: null, mergeable: true,
  user: user('author'), labels: [{ name: 'bug', color: 'EE0701' }, { name: 'odd', color: 'red;x' }], requested_reviewers: null, requested_reviewers_teams: null,
  additions: 24, deletions: 8, merge_base: BASE, created_at: '2026-12-29T10:02:07Z', updated_at: '2026-12-29T19:18:31Z',
  head: { label: 'feat/winget', ref: 'feat/winget', sha: HEAD, repo_id: 7 }, base: { label: 'main', ref: 'main', sha: 'b'.repeat(64), repo_id: 7, repo: { default_branch: 'main' } }, ...more,
})
const check = (context: string, status: string, target_url: string) => ({ id: 1, context, status, target_url, created_at: '2026-12-29T10:02:18Z', updated_at: '2026-12-29T10:03:18Z' })
const combined = (statuses: unknown, more = {}) => ({ state: 'success', total_count: Array.isArray(statuses) ? statuses.length : 0, statuses, ...more })
const commit = (sha: string, parent: string, message: string) => ({ sha, parents: [{ sha: parent }], commit: { message, author: { name: 'A. Uthor', email: 'a@example.com', date: '2026-12-29T11:02:05+01:00' } } })

type Answer = unknown
const missing = (status: number): Answer => ({ failed: status })
/** Sent, and no answer came. */
const LOST: Answer = Symbol('lost')

/** Answers by path without the query. `calls` has every request. */
function server(answers: Record<string, Answer | ((query: URLSearchParams) => Answer)>, hosts = ['gitea.com']) {
  const calls: string[][] = []
  const writes: { method: string; path: string; body: unknown }[] = []
  const gt: Gt = async (args, _signal, input) => {
    calls.push([...args])
    const [path = '', query] = args[4]!.split('?')
    const method = args.includes('-X') ? args[args.indexOf('-X') + 1]! : 'GET'
    if (method !== 'GET') writes.push({ method, path, body: input === undefined ? undefined : JSON.parse(input) })
    const found = answers[method === 'GET' ? path : `${method} ${path}`]
    let answer = typeof found === 'function' ? (found as (query: URLSearchParams) => Answer)(new URLSearchParams(query)) : found
    if (answer === undefined) answer = missing(404)
    if (answer === LOST) return { code: 'unavailable', message: 'gt did not end within 30 seconds' }
    const status = (answer as { failed?: number } | null)?.failed
    if (status !== undefined) return { code: status === 401 ? 4 : 1, stdout: '{"message":"no"}', stderr: `${JSON.stringify({ error: { code: 1, kind: status === 401 ? 'authentication' : 'failure', message: `HTTP ${status}`, status } })}\n` }
    return { code: 0, stderr: '', stdout: typeof answer === 'string' ? answer : JSON.stringify(args.includes('--slurp') ? [answer] : answer) }
  }
  const provider = giteaProvider(gt, hosts, {
    changeRequestKey: ({ repository: { host, owner, name }, number }) => `${host}/${owner}/${name}/${number}` as never,
    checkLogExcerpt: log => ({ excerpt: log }) as never,
  })
  return { provider, calls, writes, paths: () => calls.map(args => args[4]!) }
}
const usual = { [`${at}/pulls/160`]: pull(), [`${at}/pulls/160/reviews`]: [], [`${at}/commits/${HEAD}/status`]: combined([]) }
async function snapshot(answers: Record<string, Answer>): Promise<ChangeRequestSnapshot> {
  const read = [...(await server({ ...usual, ...answers }).provider.status.fetch([ref], signal)).values()][0]!
  if ('code' in read) throw new Error(read.message)
  return read
}

describe('a pull request', () => {
  test('is read with its checks and reviewers, and offers no change without the right to write', async () => {
    const read = await snapshot({
      [`${at}/pulls/160`]: pull({ requested_reviewers: [user('asked'), user('one'), user('two')], requested_reviewers_teams: [{ name: 'core', organization: { username: 'gitea' } }] }),
      [`${at}/pulls/160/reviews`]: [
        { id: 3, user: user('two'), state: 'REQUEST_CHANGES', official: true, dismissed: true, commit_id: HEAD },
        { id: 2, user: user('one'), state: 'APPROVED', official: true, dismissed: false, commit_id: HEAD },
        { id: 1, user: user('one'), state: 'REQUEST_CHANGES', official: true, dismissed: false, commit_id: BASE },
        { id: 4, user: user('one'), state: 'COMMENT', official: false, dismissed: false, commit_id: HEAD },
        { id: 5, user: user('author'), state: 'COMMENT', commit_id: HEAD }, { id: 6, user: null, state: 'APPROVED' }, { id: 7, user: user('two'), state: 'REQUEST_REVIEW' }, null,
      ],
      [`${at}/commits/${HEAD}/status`]: combined([
        check('Test / Integration Test (pull_request)', 'success', '/gitea/cli/actions/runs/1559413/jobs/2454160'),
        check('ci / build', 'pending', 'https://ci.example/1'),
        check('bad', 'error', '//evil.example/x'), check('worse', 'warning', 'javascript:alert(1)'),
      ]),
    })
    expect(read).toMatchObject({
      url: 'https://gitea.com/gitea/cli/pulls/160', state: 'open', author: 'author', headBranch: 'feat/winget', headSha: HEAD, baseBranch: 'main', baseSha: BASE,
      mergeability: 'mergeable', reviewDecision: 'approved', checksRollup: 'failure', checksTruncated: false,
      mergeReady: false, mergeMethods: [], branchUpdates: [], canRequestReviews: false, canRerunChecks: false,
    })
    expect(read.reviewers.map(({ kind, login, requested, verdict }) => [kind, login, requested, verdict])).toEqual([
      ['user', 'asked', true, null], ['user', 'one', false, 'approved'], ['user', 'two', true, 'dismissed'], ['team', 'gitea/core', true, null],
    ])
    expect(read.checks.map(({ workflow, name, state, url, rerun }) => [workflow, name, state, url, rerun])).toEqual([
      ['Test', 'Integration Test (pull_request)', 'success', 'https://gitea.com/gitea/cli/actions/runs/1559413/jobs/2454160', 'run 1559413'],
      [null, 'ci / build', 'pending', 'https://ci.example/1', null],
      [null, 'bad', 'failure', null, null], [null, 'worse', 'neutral', null, null],
    ])
  })

  test('without checks, and one that was merged and whose branch is gone', async () => {
    const read = await snapshot({
      [`${at}/pulls/160`]: pull({ state: 'closed', merged: true, merged_at: '2026-12-29T19:18:30Z', head: { label: 'feat/winget', ref: 'refs/pull/160/head', sha: HEAD } }),
      [`${at}/commits/${HEAD}/status`]: combined(null, { state: '' }),
    })
    expect(read).toMatchObject({ state: 'merged', headBranch: 'feat/winget', closedAt: '2026-12-29T19:18:30Z', mergeability: 'unknown', checks: [], checksRollup: 'none', reviewDecision: 'none' })
  })

  test('says when checks are missing from the list, and takes the verdict of the server', async () => {
    const read = await snapshot({ [`${at}/commits/${HEAD}/status`]: combined([check('a', 'success', '')], { state: 'failure', total_count: 70 }) })
    expect(read).toMatchObject({ checksTruncated: true, checksRollup: 'failure' })
  })

  test('is not called a conflict while the server still looks', () => {
    const of = (more: object, later: number) => mergeabilityOf(pullOf(pull({ mergeable: false, ...more }))!, Date.parse('2026-12-29T19:18:31Z') + later)
    expect([of({}, 5000), of({}, 120_000), of({ draft: true }, 120_000), of({ state: 'closed' }, 120_000)]).toEqual(['unknown', 'conflicting', 'unknown', 'unknown'])
  })

  test('that cannot be read is a failure of its own, and the others still arrive', async () => {
    const { provider } = server({ ...usual, [`${at}/pulls/1`]: missing(401), [`${at}/pulls/2`]: { title: 'odd' }, [`${at}/pulls/4`]: missing(500) })
    const refs = [160, 1, 2, 3, 4].map(number => ({ repository, number }))
    const read = await provider.status.fetch([...refs, { repository: { ...repository, host: 'other.example' }, number: 1 }], signal)
    expect(new Map([...read].map(([key, value]) => [String(key), 'code' in value ? value.code : value.title]))).toEqual(new Map([
      ['gitea.com/gitea/cli/160', 'Leave winget alone'], ['gitea.com/gitea/cli/1', 'unauthenticated'], ['gitea.com/gitea/cli/2', 'unavailable'],
      ['gitea.com/gitea/cli/3', 'not-found'], ['gitea.com/gitea/cli/4', 'unavailable'], ['other.example/gitea/cli/1', 'unavailable'],
    ]))
  })

  test('has a description, with its pictures at the server', async () => {
    const { provider } = server({ ...usual, [`${at}/pulls/160`]: pull({ body: 'See ![x](/attachments/1) and <img src="/attachments/2"> [y](https://a.example/attachments/3)' }) })
    expect(await provider.discussion!.readDescription!(ref, signal)).toMatchObject({
      body: 'See ![x](https://gitea.com/attachments/1) and <img src="https://gitea.com/attachments/2"> [y](https://a.example/attachments/3)',
      labels: [{ name: 'bug', color: 'ee0701' }, { name: 'odd', color: null }],
    })
  })
})

describe('a click of the user', () => {
  const writable = (more = {}, repo = {}) => pull({ ...more, base: { label: 'main', ref: 'main', sha: 'b'.repeat(64), repo_id: 7, repo: { default_branch: 'main', permissions: { push: true }, allow_merge_commits: true, allow_squash_merge: true, allow_rebase: false, default_merge_style: 'squash', ...repo } } })
  const own = { ...usual, [`${at}/pulls/160`]: writable() }
  const line = (more = {}) => ({ path: 'a.ts', side: 'R' as const, startLine: 3, endLine: 3, body: 'Why?', ...more })

  test('is offered only to someone who may write, and as the repository allows', async () => {
    const offer = async (answer: Answer) => {
      const { mergeReady, mergeMethods, canRerunChecks } = await snapshot({ [`${at}/pulls/160`]: answer })
      return [mergeReady, mergeMethods, canRerunChecks]
    }
    expect(await offer(writable())).toEqual([true, ['squash', 'merge'], true])
    expect(await offer(writable({ draft: true }))).toEqual([false, ['squash', 'merge'], true])
    expect(await offer(writable({ mergeable: false }))).toEqual([false, ['squash', 'merge'], true])
    expect(await offer(writable({ state: 'closed' }))).toEqual([false, ['squash', 'merge'], true])
    expect(await offer(writable({}, { archived: true }))).toEqual([false, [], false])
    expect(await offer(writable({}, { permissions: { push: false, pull: true } }))).toEqual([false, [], false])
  })

  test('merges exactly the commit that was shown, and never past the rules of the server', async () => {
    const path = `${at}/pulls/160/merge`
    const { provider, writes, calls } = server({ ...own, [`POST ${path}`]: '' })
    expect(await provider.actions.merge(ref, { method: 'squash', headSha: HEAD }, signal)).toBeUndefined()
    expect(writes).toEqual([{ method: 'POST', path, body: { do: 'squash', head_commit_id: HEAD, delete_branch_after_merge: false } }])
    // Others on the computer can see the arguments.
    expect(calls.at(-1)!.join(' ')).not.toContain(HEAD)
  })

  test('sends nothing when the commit that was shown is not the newest', async () => {
    const { provider: { actions, review }, writes } = server(own)
    expect(await actions.merge(ref, { method: 'merge', headSha: MIDDLE }, signal)).toMatchObject({ code: 'stale' })
    expect(await actions.merge(ref, {} as never, signal)).toMatchObject({ code: 'stale' })
    expect(await actions.rerunChecks!(ref, { headSha: MIDDLE }, signal)).toMatchObject({ code: 'stale' })
    expect(await review!.submit!(ref, { kind: 'review', event: 'approve', body: '', comments: [], headSha: MIDDLE }, signal)).toMatchObject({ ok: false, code: 'stale' })
    expect(writes).toEqual([])
  })

  test('is told apart: refused, too late, or not known', async () => {
    const merge = async (answer: Answer, now: string = HEAD) => {
      let asked = 0
      const { provider, writes } = server({ ...own, [`${at}/pulls/160`]: () => asked++ === 0 ? writable() : writable({ head: { ref: 'feat/winget', sha: now } }), [`POST ${at}/pulls/160/merge`]: answer })
      const failure = await provider.actions.merge(ref, { method: 'merge', headSha: HEAD }, signal)
      expect(writes).toHaveLength(1)
      return failure?.code
    }
    expect([await merge(missing(405)), await merge(missing(401)), await merge(missing(408)), await merge(missing(409)), await merge(missing(409), MIDDLE), await merge(missing(502)), await merge(LOST)])
      .toEqual(['failed', 'unauthenticated', 'unknown', 'failed', 'stale', 'unknown', 'unknown'])
  })

  test('does not reach a server that is not in the list', async () => {
    const { provider: { actions, review, discussion }, calls } = server(own, ['git.example'])
    const headSha = HEAD
    expect(await actions.merge(ref, { method: 'merge', headSha }, signal)).toMatchObject({ code: 'failed' })
    expect(await actions.markReady(ref, signal)).toMatchObject({ code: 'failed' })
    expect(await actions.rerunChecks!(ref, { headSha }, signal)).toMatchObject({ code: 'failed' })
    expect(await review!.submit!(ref, { kind: 'comment', comment: line(), headSha }, signal)).toMatchObject({ code: 'failed' })
    expect(await discussion!.addComment!(ref, 'x', signal)).toMatchObject({ code: 'failed' })
    expect(calls).toEqual([])
  })

  test('sends a review with its comments for the commit that was read', async () => {
    const path = `${at}/pulls/160/reviews`
    const url = 'https://gitea.com/gitea/cli/pulls/160#issuecomment-1'
    const { provider, writes } = server({ ...own, [`POST ${path}`]: { id: 1, html_url: url } })
    const submit = provider.review!.submit!
    expect(await submit(ref, { kind: 'review', event: 'request-changes', body: 'Not yet.', comments: [line(), line({ side: 'L', startLine: 9, endLine: 9 })], headSha: HEAD }, signal)).toEqual({ ok: true, url })
    expect(await submit(ref, { kind: 'comment', comment: line(), headSha: HEAD }, signal)).toMatchObject({ ok: true })
    expect(writes).toEqual([
      { method: 'POST', path, body: { event: 'REQUEST_CHANGES', body: 'Not yet.', commit_id: HEAD, comments: [{ path: 'a.ts', body: 'Why?', new_position: 3 }, { path: 'a.ts', body: 'Why?', old_position: 9 }] } },
      { method: 'POST', path, body: { event: 'COMMENT', body: '', commit_id: HEAD, comments: [{ path: 'a.ts', body: 'Why?', new_position: 3 }] } },
    ])
  })

  test('comments on several lines only where the server knows them', async () => {
    const path = `${at}/pulls/160/reviews`
    const submit = async (version: string) => {
      const { provider, writes } = server({ ...own, version: { version }, [`POST ${path}`]: { html_url: 'javascript:alert(1)' } })
      return [await provider.review!.submit!(ref, { kind: 'comment', comment: line({ startLine: 2 }), headSha: HEAD }, signal), writes.map(({ body }) => (body as { comments: unknown }).comments)]
    }
    expect(await submit('29.0.0+dev-1')).toEqual([{ ok: true, url: 'https://gitea.com/gitea/cli/pulls/160' }, [[{ path: 'a.ts', body: 'Why?', line: 3, side: 'RIGHT', start_line: 2 }]]])
    for (const old of ['28.5.0', '30.0.1+gitea-1.22.0', 'odd']) expect(await submit(old)).toMatchObject([{ ok: false, code: 'failed' }, []])
  })

  test('runs failed checks again, once for each run that has ended', async () => {
    const runs = (...of: [string, string, number][]) => ({ [`${at}/commits/${HEAD}/status`]: combined(of.map(([name, state, run], job) => check(name, state, `/gitea/cli/actions/runs/${run}/jobs/${job}`))) })
    const run = (id: number, html = id) => ({ id, head_sha: HEAD, html_url: `https://gitea.com/gitea/cli/actions/runs/${html}` })
    const again = (id: number) => `POST ${at}/actions/runs/${id}/rerun-failed-jobs`
    const rerun = async (answers: Record<string, Answer>) => {
      const { provider, writes } = server({ ...own, ...answers })
      return [await provider.actions.rerunChecks!(ref, { headSha: HEAD }, signal), writes.map(({ path }) => path.split('/').at(-2))]
    }
    const failed = runs(['a / 1', 'failure', 50], ['a / 2', 'failure', 50], ['b / 1', 'failure', 51], ['b / 2', 'pending', 51], ['c / 1', 'success', 52])
    expect(await rerun({ ...failed, [`${at}/actions/runs/50`]: run(50), [again(50)]: '' })).toEqual([undefined, ['50']])
    // Here the address has the number of the run, and run 50 is another one.
    const listed = { [`${at}/actions/runs`]: { workflow_runs: [{ id: 802, run_number: 50, head_sha: HEAD }] } }
    expect(await rerun({ ...failed, ...listed, [`${at}/actions/runs/50`]: run(50, 7), [again(802)]: '' })).toEqual([undefined, ['802']])
    expect(await rerun(failed)).toMatchObject([{ code: 'failed' }, []])
    expect(await rerun(runs(['a / 1', 'success', 50]))).toMatchObject([{ code: 'failed' }, []])
    const two = { ...runs(['a / 1', 'failure', 50], ['b / 1', 'failure', 51]), [`${at}/actions/runs/50`]: run(50), [`${at}/actions/runs/51`]: run(51), [again(50)]: '' }
    expect(await rerun(two)).toMatchObject([{ code: 'failed', message: expect.stringMatching(/^1 of 2 runs started again, then: This server cannot/u) }, ['50', '51']])
  })

  test('marks a draft as ready through its title', async () => {
    const ready = async (title: string, after = {}) => {
      const { provider, writes } = server({ ...own, [`${at}/pulls/160`]: writable({ title, draft: true }), [`PATCH ${at}/pulls/160`]: writable(after) })
      return [(await provider.actions.markReady(ref, signal))?.code, writes.map(({ body }) => body)]
    }
    expect(await ready('WIP: Add it')).toEqual([undefined, [{ title: 'Add it' }]])
    expect(await ready('[wip] Add it', { draft: true })).toEqual(['failed', [{ title: 'Add it' }]])
    expect(await ready('Entwurf: Add it')).toEqual(['failed', []])
    const { provider, writes } = server(own)
    expect([await provider.actions.markReady(ref, signal), writes]).toEqual([undefined, []])
  })

  test('adds a comment, which the activity then has', async () => {
    const path = `${at}/issues/160/comments`
    const { provider, writes } = server({
      ...own, [`POST ${path}`]: { id: 1 },
      [path]: [{ id: 1, user: user('one'), body: 'See ![x](/attachments/1)', html_url: 'javascript:alert(1)', created_at: '2026-12-29T12:00:00Z' }, { body: 'no time' }],
      [`${at}/pulls/160/reviews`]: [
        { id: 2, user: user('two'), state: 'APPROVED', body: '', comments_count: 2, submitted_at: '2026-12-29T13:00:00Z', html_url: 'https://gitea.com/x' },
        { id: 3, user: user('me'), state: 'PENDING', body: 'secret', submitted_at: '2026-12-29T13:00:00Z' }, { id: 4, user: user('two'), state: 'REQUEST_REVIEW', submitted_at: '2026-12-29T13:00:00Z' },
      ],
      [`${at}/pulls/160/commits`]: [commit(HEAD, BASE, 'First\n\nMore')],
    })
    expect(await provider.discussion!.addComment!(ref, '-X DELETE "quoted"\n', signal)).toBeUndefined()
    expect(writes).toEqual([{ method: 'POST', path, body: { body: '-X DELETE "quoted"\n' } }])
    expect(await provider.discussion!.readActivity!(ref, signal)).toMatchObject({ truncated: false, viewerCanComment: true, items: [
      { kind: 'commit', sha: HEAD, title: 'First' },
      { kind: 'comment', body: 'See ![x](https://gitea.com/attachments/1)', url: null, actor: { login: 'one' } },
      { kind: 'review', verdict: 'approved', comments: 2, actor: { login: 'two' } },
    ] })
    const locked = server({ ...usual, [`${at}/pulls/160`]: pull({ is_locked: true }), [path]: [], [`${at}/pulls/160/commits`]: [] })
    expect(await locked.provider.discussion!.readActivity!(ref, signal)).toMatchObject({ viewerCanComment: false })
  })
})

describe('review threads', () => {
  const review = (id: number, more = {}) => ({ id, state: 'COMMENT', user: user('one'), comments_count: 1, commit_id: HEAD, ...more })
  const comment = (id: number, more = {}) => ({ id, body: `Text ${id}`, user: user('one'), path: 'a.ts', created_at: '2026-12-29T12:00:00Z', diff_hunk: '@@', ...more })
  const read = async (version: string, reviews: unknown[], comments: Record<number, Answer>, more: Record<string, Answer> = {}) => {
    const answers = Object.fromEntries(Object.entries(comments).map(([id, list]) => [`${at}/pulls/160/reviews/${id}/comments`, list]))
    const read = await server({ ...usual, [`${at}/pulls/160/reviews`]: reviews, version: { version }, ...answers, ...more }).provider.review!.read!(ref, HEAD, signal)
    if ('code' in read) throw new Error(read.code)
    return read
  }

  test('are put together by the first comment on Gitea 29, which knows where they are now', async () => {
    const line = (at: number | null, original: number, more = {}) => ({ side: 'RIGHT', line: at, original_line: original, original_commit_id: MIDDLE, ...more })
    const { threads, truncated } = await read('29.0.0', [review(1), review(2), review(3, { state: 'PENDING' }), review(4, { comments_count: 0 })], {
      1: [comment(10, line(7, 5, { start_line: 6, original_start_line: 4, start_side: 'RIGHT' })), comment(11, { ...line(null, 5), side: 'LEFT', resolver: user('me') }), comment(12, line(5, 5, { start_line: 2, start_side: 'LEFT' }))],
      2: [comment(20, line(7, 5, { in_reply_to_id: 10, body: 'See ![x](/attachments/1)' })), comment(21, { path: null })], 3: [comment(30, line(1, 1))],
    })
    expect(truncated).toBe(false)
    expect(threads.map(({ id, side, current, original, resolved, viewerCanReply, comments }) => [id, side, current, original, resolved, viewerCanReply, comments.map(({ id, pending }) => [id, pending])])).toEqual([
      ['10', 'R', { commit: HEAD, startLine: 6, endLine: 7 }, { commit: MIDDLE, startLine: 4, endLine: 5 }, false, true, [['10', false], ['20', false]]],
      ['11', 'L', null, { commit: MIDDLE, startLine: 5, endLine: 5 }, true, true, [['11', false]]],
      ['12', 'R', { commit: HEAD, startLine: 5, endLine: 5 }, { commit: MIDDLE, startLine: 5, endLine: 5 }, false, true, [['12', false]]],
      ['30', 'R', { commit: HEAD, startLine: 1, endLine: 1 }, { commit: MIDDLE, startLine: 1, endLine: 1 }, false, false, [['30', true]]],
    ] as never)
    expect(threads[0]!.comments[1]!.body).toBe('See ![x](https://gitea.com/attachments/1)')
  })

  test('are put together by their line on Gitea 29 too, when they are older than it', async () => {
    // As gitea.com sends them.
    const old = (id: number, original_line: number, more = {}) => comment(id, { side: 'RIGHT', line: null, original_line, original_commit_id: '', commit_id: BASE, ...more })
    const { threads } = await read('29.0.0+dev-888', [review(1, { commit_id: MIDDLE }), review(2)], { 1: [old(10, 251), old(11, 251), old(12, 9)], 2: [old(20, 251, { original_commit_id: HEAD, in_reply_to_id: 11 })] })
    expect(threads.map(({ original, comments }) => [original, comments.map(({ id }) => id)])).toEqual([
      [{ commit: MIDDLE, startLine: 251, endLine: 251 }, ['10', '11', '20']], [{ commit: MIDDLE, startLine: 9, endLine: 9 }, ['12']],
    ] as never)
  })

  test('are put together by their line on older servers, and count as current only on the newest commit', async () => {
    const all = [[review(1, { commit_id: MIDDLE }), review(2)], { 1: [comment(10, { position: 3 })], 2: [comment(20, { position: 3 }), comment(21, { position: 0, original_position: 4, extra_lines_count: 2 })] }] as const
    const { threads } = await read('28.5.0', [...all[0]], all[1])
    expect(threads.map(({ id, side, current, original, comments, viewerCanReply }) => [id, side, current, original, comments.length, viewerCanReply])).toEqual([
      ['10', 'R', null, { commit: MIDDLE, startLine: 3, endLine: 3 }, 2, true],
      ['21', 'L', { commit: HEAD, startLine: 4, endLine: 6 }, { commit: HEAD, startLine: 4, endLine: 6 }, 1, true],
    ] as never)
    const forgejo = await read('30.0.1+gitea-1.22.0', [...all[0]], all[1])
    expect(forgejo.threads.map(({ viewerCanReply }) => viewerCanReply)).toEqual([false, false])
  })

  test('are read only for the newest commit, and not in part without saying so', async () => {
    const { provider, paths } = server(usual)
    expect(await provider.review!.read!(ref, MIDDLE, signal)).toMatchObject({ code: 'stale' })
    expect(paths()).toHaveLength(1)
    await expect(read('29.0.0', [review(1), review(2)], { 1: [comment(10)] })).rejects.toThrow('not-found')
    const many = Array.from({ length: 61 }, (_, index) => review(index + 1))
    const { threads, truncated } = await read('28.5.0', many, Object.fromEntries(many.map(({ id }) => [id, [comment(id, { position: id })]])))
    expect([threads.length, String(threads[0]!.id), truncated]).toEqual([60, '2', true])
    expect(await snapshot({ [`${at}/pulls/160/reviews`]: [review(1)] })).toMatchObject({ unresolvedThreads: 0, threadsTruncated: true })
    expect(await snapshot({ [`${at}/pulls/160/reviews`]: [review(1, { comments_count: 0 })] })).toMatchObject({ threadsTruncated: false })
  })

  test('leave every decision in the form for a review', async () => {
    expect(await read('29.0.0', [], {})).toMatchObject({ threads: [], viewerCanReview: false, reviewEvents: ['comment', 'approve', 'request-changes'] })
    expect(await read('29.0.0', [], {}, { [`${at}/pulls/160`]: pull({ is_locked: true }) })).toMatchObject({ reviewEvents: [] })
  })

  test('take a reply, and nothing else', async () => {
    const path = `${at}/pulls/160/comments/10/replies`
    const { provider, writes } = server({ ...usual, [`POST ${path}`]: { id: 11 } })
    const write = (more: object) => provider.review!.write!(ref, { kind: 'reply', thread: '10', body: 'Because.', pending: false, headSha: HEAD, ...more } as never, signal)
    expect(await write({})).toEqual({ ok: true })
    expect(await write({ headSha: MIDDLE })).toMatchObject({ code: 'stale' })
    expect(await write({ thread: '../../merge' })).toMatchObject({ code: 'failed' })
    expect(await write({ pending: true })).toMatchObject({ code: 'unsupported' })
    expect(await write({ kind: 'resolve', resolved: true })).toMatchObject({ code: 'unsupported' })
    expect(writes).toEqual([{ method: 'POST', path, body: { body: 'Because.' } }])
  })
})

describe('a new pull request', () => {
  const wanted = { head: 'topic', base: 'main', title: 'Add it', body: 'Why.', draft: false }
  const path = `POST ${at}/pulls`
  const opened = pull({ number: 9, head: { ref: 'topic', repo_id: 7 } })
  const create = async (answers: Record<string, Answer>, more = {}) => {
    const { provider, writes } = server({ [`${at}/pulls`]: [], ...answers })
    const result = await provider.actions.create!(repository, { ...wanted, ...more }, signal)
    return [result.ok ? [result.ref.number, result.existing] : result.code, writes.map(({ body }) => (body as { title: string }).title)]
  }

  test('is opened once, and not when the branch has one', async () => {
    expect(await create({ [path]: { number: 30 } })).toEqual([[30, false], ['Add it']])
    expect(await create({ [path]: { number: 30 } }, { draft: true })).toEqual([[30, false], ['WIP: Add it']])
    expect(await create({ [path]: { number: 30 } }, { draft: true, title: 'WIP: Add it' })).toEqual([[30, false], ['WIP: Add it']])
    expect(await create({ [`${at}/pulls`]: [opened] })).toEqual([[9, true], []])
    expect(await create({ [`${at}/pulls`]: missing(401) })).toEqual(['unauthenticated', []])
  })

  test('is told apart: refused, opened by another program meanwhile, or not known', async () => {
    let asked = 0
    expect(await create({ [path]: missing(409), [`${at}/pulls`]: () => asked++ === 0 ? [] : [opened] })).toEqual([[9, true], ['Add it']])
    expect(await create({ [path]: missing(409) })).toEqual(['failed', ['Add it']])
    expect(await create({ [path]: missing(422) })).toEqual(['failed', ['Add it']])
    expect(await create({ [path]: LOST })).toEqual(['unknown', ['Add it']])
    expect(await create({ [path]: {} })).toEqual(['unknown', ['Add it']])
  })
})

describe('the log of a failed check', () => {
  const failed = (url: string) => ({ ...usual, [`${at}/commits/${HEAD}/status`]: combined([check('Test / unit (pull_request)', 'failure', url), check('fine', 'success', '')]) })
  const read = async (answers: Record<string, Answer>) => {
    const result = await server(answers).provider.status.fetchCheckFailures!(ref, signal)
    if ('code' in result) throw new Error(result.message)
    return result.failures.map(({ check: { name }, log, logFailure }) => [name, (log as { excerpt?: string } | null)?.excerpt ?? null, logFailure?.code ?? null])
  }

  test('is found by the id in its address on Gitea', async () => {
    const answers = { ...failed('/gitea/cli/actions/runs/50/jobs/9'), [`${at}/actions/jobs/9`]: { id: 9, run_id: 50, name: 'unit', head_sha: HEAD }, [`${at}/actions/jobs/9/logs`]: 'it broke' }
    expect(await read(answers)).toEqual([['unit (pull_request)', 'it broke', null]])
  })

  test('is found by the number of the run and the place of the job on Forgejo', async () => {
    const run = (id: number, index_in_repo: number, commit_sha: string) => ({ id, index_in_repo, commit_sha })
    const answers = {
      ...failed('/gitea/cli/actions/runs/50/jobs/1/attempt/1'),
      // Another job has that id. Its log must not be shown.
      [`${at}/actions/jobs/1`]: { id: 1, run_id: 3, name: 'unit' }, [`${at}/actions/jobs/1/logs`]: 'WRONG',
      [`${at}/actions/runs`]: { workflow_runs: [run(800, 49, HEAD), run(801, 50, BASE), run(802, 50, HEAD)] },
      [`${at}/actions/runs/802/jobs`]: [{ id: 900, name: 'lint' }, { id: 901, name: 'unit' }], [`${at}/actions/jobs/901/logs`]: 'right',
    }
    expect(await read(answers)).toEqual([['unit (pull_request)', 'right', null]])
    expect(await read({ ...answers, [`${at}/actions/runs/802/jobs`]: { jobs: [{ id: 901, name: 'unit' }, { id: 900, name: 'lint' }] } })).toEqual([['unit (pull_request)', null, 'not-found']])
  })

  test('is not looked for when another service ran the check', async () => {
    const { provider, paths } = server(failed('https://ci.example/gitea/cli/actions/runs/50/jobs/9'))
    expect(await provider.status.fetchCheckFailures!(ref, signal)).toMatchObject({ headSha: HEAD, failures: [{ log: null, logFailure: null }] })
    expect(paths().filter(path => path.includes('/actions/'))).toEqual([])
  })
})

describe('the code', () => {
  const patch = 'diff --git a/README.md b/README.md\n'
  const head = (sha: string) => pull({ head: { ref: 'feat/winget', sha } })

  test('is shown only for the commit that was asked for', async () => {
    const answers = { ...usual, [`${at}/pulls/160.diff`]: patch }
    expect(await server(answers).provider.code.diff(ref, HEAD, signal)).toBe(patch)
    expect(await server(answers).provider.code.diff(ref, MIDDLE, signal)).toMatchObject({ code: 'stale' })
    let asked = 0
    const pushed = { ...answers, [`${at}/pulls/160`]: () => head(asked++ === 0 ? HEAD : MIDDLE) }
    expect(await server(pushed).provider.code.diff(ref, HEAD, signal)).toMatchObject({ code: 'stale' })
  })

  test('has a common commit only for the whole request', async () => {
    const { code } = server(usual).provider
    expect(await code.mergeBase!(ref, BASE, HEAD, signal)).toBe(BASE)
    expect(await code.mergeBase!(ref, MIDDLE, HEAD, signal)).toMatchObject({ code: 'unsupported' })
  })

  test('is read file by file, and nothing outside of the repository', async () => {
    const { provider, paths } = server({ [`${at}/raw/a%20b/%23c%3F.md`]: 'text' })
    expect(await provider.code.fileText(ref, HEAD, 'a b/#c?.md', signal)).toBe('text')
    expect(paths()).toEqual([`${at}/raw/a%20b/%23c%3F.md?ref=${HEAD}`])
    expect(provider.code.fileUrl(ref, HEAD, 'a b/c.md')).toBe(`https://gitea.com/gitea/cli/src/commit/${HEAD}/a%20b/c.md`)
    for (const path of ['../x', 'a/../../x', '/etc/passwd', 'a//b', '']) expect(() => filePath(path)).toThrow()
    await expect(Promise.resolve().then(() => provider.code.fileText(ref, 'main', 'a', signal))).rejects.toThrow('not a commit')
  })

  test('has commits, the oldest first', async () => {
    const list = [commit(HEAD, MIDDLE, 'Second\n\nMore'), commit(MIDDLE, BASE, 'First')]
    const { history } = server({ ...usual, [`${at}/pulls/160/commits`]: list }).provider.code
    expect(await history!.commits(ref, signal)).toMatchObject({ headSha: HEAD, truncated: false, commits: [{ sha: MIDDLE, parent: BASE, title: 'First', author: 'A. Uthor' }, { sha: HEAD, parent: MIDDLE, title: 'Second' }] })
    const old = server({ ...usual, [`${at}/pulls/160/commits`]: list.slice(1) }).provider.code
    expect(await old.history!.commits(ref, signal)).toMatchObject({ code: 'stale' })
  })

  test('can be compared, on older servers one commit at a time', async () => {
    const compare = (answers: Record<string, Answer>, base: string) => server(answers).provider.code.history!.compare(ref, base, HEAD, signal)
    expect(await compare({ [`${at}/compare/${BASE}..${HEAD}`]: patch }, BASE)).toBe(patch)
    const old = { [`${at}/compare/${BASE}..${HEAD}`]: { commits: [] }, [`${at}/compare/${MIDDLE}..${HEAD}`]: { commits: [] }, [`${at}/git/commits/${HEAD}`]: commit(HEAD, MIDDLE, 'x'), [`${at}/git/commits/${HEAD}.diff`]: patch }
    expect(await compare(old, MIDDLE)).toBe(patch)
    expect(await compare(old, BASE)).toMatchObject({ code: 'unsupported' })
  })
})

describe('a repository', () => {
  test('is known by its remote, and a request by its address', () => {
    for (const remote of ['https://gitea.com/gitea/cli.git', 'https://me:key@Gitea.com/gitea/cli/', 'git@gitea.com:gitea/cli.git', 'ssh://git@gitea.com:2222/gitea/cli']) expect(repositoryOf(remote)).toEqual(repository)
    expect(repositoryOf('https://git.example:3000/a/b.git')).toMatchObject({ host: 'git.example:3000' })
    for (const remote of ['', '/srv/git/x.git', 'https://gitea.com/gitea', 'https://gitea.com/a/b/c', 'https://gitea.com/../x', 'https://gitea.com/a/b?c', 'file:///a/b']) expect(repositoryOf(remote)).toBeUndefined()
    expect(requestOf('https://gitea.com/gitea/cli/pulls/160/files?x=1#y')).toEqual(ref)
    for (const address of ['https://gitea.com/gitea/cli/pulls/0', 'https://gitea.com/gitea/cli/issues/1', 'https://gitea.com/gitea/cli/pulls/1x']) expect(requestOf(address)).toBeUndefined()
    const { provider } = server({}, ['git.example'])
    expect([provider.repositoryFromRemote('https://gitea.com/gitea/cli'), provider.changeRequestFromUrl('https://gitea.com/gitea/cli/pulls/1')]).toEqual([undefined, undefined])
  })

  test('has the open requests of a branch, also where the server ignores the filter', async () => {
    const other = (number: number, more: object) => pull({ number, ...more })
    const { provider, paths } = server({ [`${at}/pulls`]: [pull(), other(1, { head: { ref: 'main', repo_id: 7 } }), other(2, { head: { ref: 'feat/winget', repo_id: 8 } }), null] })
    expect(await provider.findByHead(repository, 'feat/winget', signal)).toEqual([ref])
    expect(await provider.findByHead(repository, 'main', signal)).toEqual([])
    expect(paths()[0]).toContain('head=feat%2Fwinget')
  })

  test('says how to sign in', async () => {
    const readiness = (answer: Answer) => server({ user: answer }).provider.readiness('gitea.com', signal)
    expect(await readiness(user('me'))).toMatchObject({ state: 'ready' })
    expect(await readiness(missing(401))).toMatchObject({ state: 'unauthenticated', signIn: { command: 'gt auth login --host gitea.com' } })
    expect(await readiness(missing(500))).toMatchObject({ state: 'unavailable', signIn: null })
  })
})

describe.skipIf(process.platform === 'win32')('gt', () => {
  const before = { ...process.env }
  afterEach(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key] })

  function program(script: string) {
    const dir = temp()
    writeFileSync(join(dir, 'gt'), `#!/bin/sh\n${script}\n`)
    chmodSync(join(dir, 'gt'), 0o755)
    return { dir, path: async () => `${dir}:/usr/bin:/bin` }
  }

  test('starts away from every checkout, without a token or another server from the variables', async () => {
    Object.assign(process.env, { GITEA_TOKEN: 'secret-1', GITEA_CLI_HOST: 'evil.example', GITEA_CLI_REPO: 'a/b', GITEA_CLI_USER: 'x', GITEA_INSTANCE_URL: 'https://evil.example', GITEA_SERVER_URL: 'x', GITEA_INSTANCE_INSECURE: 'true', SOME_API_KEY: 'secret-2', GITEA_CLI_CONFIG_DIR: '/own' })
    const { path } = program('pwd; echo "$@"; env')
    const ran = await gtRunner(path)(['--no-input', 'api', 'user'], signal)
    if ('message' in ran) throw new Error(ran.message)
    const [cwd, args, ...env] = ran.stdout.trim().split('\n')
    expect([cwd, args]).toEqual([parse(homedir()).root, '--no-input api user'])
    expect(env.filter(line => line.startsWith('GITEA_')).sort()).toEqual(['GITEA_CLI_CONFIG_DIR=/own', 'GITEA_CLI_ERROR_FORMAT=json', 'GITEA_CLI_NO_EXTENSIONS=1', 'GITEA_CLI_NO_UPDATE_NOTIFIER=1'])
    expect(ran.stdout).not.toMatch(/secret-|evil/u)
  })

  test('reads what it should send from its input, also when it does not want it', async () => {
    const body = JSON.stringify({ body: 'é'.repeat(200_000) })
    const ran = await gtRunner(program('cat').path)(['api', 'x', '--input', '-'], signal, body)
    expect(ran).toMatchObject({ code: 0, stdout: body })
    expect(await gtRunner(program('exit 3').path)(['x'], signal, body)).toMatchObject({ code: 3 })
    expect(await gtRunner(program('cat; echo end').path)(['x'], signal)).toMatchObject({ stdout: 'end\n' })
  })

  test('is missing, too slow, too long or stopped', async () => {
    const run = (script: string, options = {}, stop = signal) => gtRunner(program(script).path, options)(['x'], stop)
    const empty = temp()
    expect(await gtRunner(async () => empty)(['x'], signal)).toMatchObject({ code: 'tool-missing' })
    const start = Date.now()
    // `sleep` is a child that keeps the output open.
    expect(await run('sleep 20', { timeout: 200 })).toMatchObject({ code: 'unavailable', message: expect.stringContaining('within 0.2 seconds') })
    expect(await run('yes', { maxBytes: 100_000 })).toMatchObject({ code: 'too-large' })
    await expect(run('sleep 20', {}, AbortSignal.timeout(200))).rejects.toThrow()
    expect(Date.now() - start).toBeLessThan(10_000)
  }, 20_000)

  test('tells why it failed', () => {
    const why = (stderr: string): ForgeFailure => failureOf({ code: 1, stdout: '', stderr })
    expect(why('warning\n{"error":{"kind":"authentication","message":"no account"}}\n')).toEqual({ code: 'unauthenticated', message: 'no account' })
    expect([404, 413, 429, 502].map(status => why(JSON.stringify({ error: { message: 'm', status } })).code)).toEqual(['not-found', 'too-large', 'rate-limited', 'unavailable'])
    expect(why('panic: x')).toEqual({ code: 'unavailable', message: 'panic: x' })
    expect(why('')).toEqual({ code: 'unavailable', message: 'gt ended with status 1' })
  })

  test('uses bundshGitAuth token directly over HTTPS without calling gt', async () => {
    let gtCalled = false
    const requests: { url: string; method: string; auth: string | null; redirect: string | undefined; body: string | undefined }[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      requests.push({ url, method: init?.method ?? 'GET', auth: headers.get('authorization'), redirect: init?.redirect, body: typeof init?.body === 'string' ? init.body : undefined })
      if (url.endsWith('/user')) return Response.json({ login: 'ada' })
      if (init?.method === 'POST') return new Response(JSON.stringify({ id: 99 }), { status: 201 })
      if (url.includes('page=1')) return Response.json([{ id: 1 }])
      return Response.json([])
    }) as unknown as typeof fetch
    try {
      const { GiteaApi } = await import('../packages/git/src/gitea/gt.ts')
      const api = new GiteaApi(async () => { gtCalled = true; return { code: 1, stdout: '', stderr: 'should not run' } }, () => ({
        tokenFor: async (kind, host) => kind === 'gitea' && host === 'gitea.example.com' ? { token: 'gt-pat-12345', source: 'pat' } : undefined,
        describe: async () => ({ hasPat: true, envAllowed: false }),
      }))
      expect(await api.json('gitea.example.com', 'user', signal)).toEqual({ body: { login: 'ada' } })
      expect(await api.write('gitea.example.com', 'POST', 'repos/a/b/issues/1/comments', { body: 'hi' }, signal)).toEqual({ body: { id: 99 } })
      expect(await api.pages('gitea.example.com', 'repos/a/b/pulls?limit=1', 3, signal)).toEqual([[{ id: 1 }], []])
      expect(gtCalled).toBe(false)
      expect(requests[0]).toMatchObject({ url: 'https://gitea.example.com/api/v1/user', method: 'GET', auth: 'token gt-pat-12345', redirect: 'manual' })
      expect(requests[1]).toMatchObject({ url: 'https://gitea.example.com/api/v1/repos/a/b/issues/1/comments', method: 'POST', body: '{"body":"hi"}' })
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('with a token, a change without a clear answer is not safe to send again, and a short page is not the last', async () => {
    const { GiteaApi } = await import('../packages/git/src/gitea/gt.ts')
    const answers: (() => Response)[] = []
    const api = new GiteaApi(async () => { throw new Error('gt must not run') }, () => ({ tokenFor: async () => ({ token: 'x'.repeat(8), source: 'pat' }), describe: async () => ({ hasPat: true, envAllowed: false }) }), (async () => answers.shift()!()) as unknown as typeof fetch)
    const write = async (answer: () => Response): Promise<unknown> => {
      answers.push(answer)
      return api.write('gitea.example.com', 'POST', 'x', {}, signal)
    }
    expect(await write(() => new Response('', { status: 408 }))).toMatchObject({ code: 'unknown', status: 408 })
    expect(await write(() => new Response('', { status: 502 }))).toMatchObject({ code: 'unknown' })
    expect(await write(() => new Response('', { status: 422 }))).toMatchObject({ code: 'failed' })
    expect(await write(() => new Response(new ReadableStream({ start: (stream) => { stream.error(new Error('connection lost')) } })))).toMatchObject({ code: 'unknown' })
    const [next, last] = ['<https://x>; rel="next"', '<https://x>; rel="first"']
    answers.push(() => Response.json([1, 2], { headers: { link: next } }), () => Response.json([3], { headers: { link: last } }))
    expect(await api.pages('gitea.example.com', 'x?limit=50', 5, signal)).toEqual([[1, 2], [3]])
    answers.push(() => Response.json([1, 2], { headers: { 'x-total-count': '3' } }), () => Response.json([3], { headers: { 'x-total-count': '3' } }))
    expect(await api.pages('gitea.example.com', 'x?limit=50', 5, signal)).toEqual([[1, 2], [3]])
    // Regression: blank x-total-count must not coerce to 0 and stop pagination after page 1.
    answers.push(() => Response.json([1, 2], { headers: { 'x-total-count': '' } }), () => Response.json([3], { headers: { 'x-total-count': '' } }), () => Response.json([]))
    expect(await api.pages('gitea.example.com', 'x?limit=2', 5, signal)).toEqual([[1, 2], [3], []])
  })
})
