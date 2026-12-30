/** The provider for Gitea in `packages/forge`, with a stand-in for `gt`. The answers have the shape that gitea.com (29) and Forgejo 17 sent, cut to what matters. */
import { afterEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, parse } from 'node:path'
import type { ChangeRequestSnapshot, ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'
import { failureOf, gtRunner, type Gt } from '../packages/forge/src/gitea/gt.ts'
import { giteaProvider } from '../packages/forge/src/gitea/provider.ts'
import { mergeabilityOf, pullOf } from '../packages/forge/src/gitea/read.ts'
import { filePath, repositoryOf, requestOf } from '../packages/forge/src/gitea/urls.ts'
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

/** Answers by path without the query. `calls` has every request. */
function server(answers: Record<string, Answer | ((query: URLSearchParams) => Answer)>, hosts = ['gitea.com']) {
  const calls: string[][] = []
  const gt: Gt = async (args) => {
    calls.push([...args])
    const [path = '', query] = args[4]!.split('?')
    const found = answers[path]
    let answer = typeof found === 'function' ? (found as (query: URLSearchParams) => Answer)(new URLSearchParams(query)) : found
    if (answer === undefined) answer = missing(404)
    const status = (answer as { failed?: number } | null)?.failed
    if (status !== undefined) return { code: status === 401 ? 4 : 1, stdout: '{"message":"no"}', stderr: `${JSON.stringify({ error: { code: 1, kind: status === 401 ? 'authentication' : 'failure', message: `HTTP ${status}`, status } })}\n` }
    return { code: 0, stderr: '', stdout: typeof answer === 'string' ? answer : JSON.stringify(args.includes('--slurp') ? [answer] : answer) }
  }
  const provider = giteaProvider(gt, hosts, {
    changeRequestKey: ({ repository: { host, owner, name }, number }) => `${host}/${owner}/${name}/${number}` as never,
    checkLogExcerpt: log => ({ excerpt: log }) as never,
  })
  return { provider, calls, paths: () => calls.map(args => args[4]!) }
}
const usual = { [`${at}/pulls/160`]: pull(), [`${at}/pulls/160/reviews`]: [], [`${at}/commits/${HEAD}/status`]: combined([]) }
async function snapshot(answers: Record<string, Answer>): Promise<ChangeRequestSnapshot> {
  const read = [...(await server({ ...usual, ...answers }).provider.status.fetch([ref], signal)).values()][0]!
  if ('code' in read) throw new Error(read.message)
  return read
}

describe('a pull request', () => {
  test('is read with its checks and reviewers, and offers nothing that would change it', async () => {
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
      ['Test', 'Integration Test (pull_request)', 'success', 'https://gitea.com/gitea/cli/actions/runs/1559413/jobs/2454160', null],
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

  test('cannot be changed', async () => {
    const { provider, calls } = server(usual)
    const { actions, discussion, review, viewer } = provider
    expect(await actions.merge(ref, {} as never, signal)).toMatchObject({ code: 'failed' })
    expect(await actions.markReady(ref, signal)).toMatchObject({ code: 'failed' })
    expect(Object.keys(actions)).toEqual(['markReady', 'merge'])
    expect([discussion?.addComment, review, viewer]).toEqual([undefined, undefined, undefined])
    expect(calls).toEqual([])
  })

  test('has a description, with its pictures at the server', async () => {
    const { provider } = server({ ...usual, [`${at}/pulls/160`]: pull({ body: 'See ![x](/attachments/1) and <img src="/attachments/2"> [y](https://a.example/attachments/3)' }) })
    expect(await provider.discussion!.readDescription!(ref, signal)).toMatchObject({
      body: 'See ![x](https://gitea.com/attachments/1) and <img src="https://gitea.com/attachments/2"> [y](https://a.example/attachments/3)',
      labels: [{ name: 'bug', color: 'ee0701' }, { name: 'odd', color: null }],
    })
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
})
