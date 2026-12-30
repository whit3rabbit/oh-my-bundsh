/** Gitea, and Forgejo as far as it answers the same, as a provider of the engine's `ctx.forge`. What changes something is in `writes.ts`. */
import type {
  ChangeRequestDescription, ChangeRequestKey, ChangeRequestRef, ChangeRequestSnapshot, ForgeCheckFailure,
  ForgeCheckFailures, ForgeCheckLog, ForgeCodeProvider, ForgeCommit, ForgeCommitList, ForgeDiscussionProvider, ForgeFailure, ForgeProvider, ForgeReadiness,
  ForgeRepository, ForgeStatusProvider,
} from '@deepseek-ai/dsh-experimental-forge/types'
import { GiteaApi, isFailure, type Gt } from './gt.ts'
import { checksOf, fields, jobOf, list, pullOf, snapshotOf, text, time, withAttachments, type Checks, type Pull } from './read.ts'
import { addComment, giteaActions, giteaReview, readActivity, type Reads } from './writes.ts'
import { apiPath, filePath, isCommit, repositoryOf, requestOf, requestPath, requestUrl, webUrl } from './urls.ts'

/** From the engine's forge package, which cannot be imported outside of it. */
export interface Engine {
  changeRequestKey(ref: ChangeRequestRef): ChangeRequestKey
  checkLogExcerpt(log: string): ForgeCheckLog
}

/** The most that a server sends in one page unless its owner changed that. */
const PAGE = 50
const [REVIEW_PAGES, CHECK_PAGES, COMMIT_PAGES, OPEN_PAGES] = [4, 10, 20, 4]
/** Requests that are read at the same time. Each needs up to three programs at once. */
const PARALLEL = 3
const MAX_FAILURES = 6

const UNEXPECTED: ForgeFailure = { code: 'unavailable', message: 'the server sent an unexpected answer' }
const STALE: ForgeFailure = { code: 'stale', message: 'the pull request has new commits' }

function commits(...names: readonly string[]): void {
  for (const name of names) if (!isCommit(name)) throw new Error(`not a commit: ${JSON.stringify(name)}`)
}

/** Runs `task` on every item, at most `limit` at a time, and ends only when all have. */
async function pool<T>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<void>): Promise<void> {
  const queue = [...items.entries()]
  const work = async (): Promise<void> => { for (let next = queue.shift(); next; next = queue.shift()) await task(next[1], next[0]) }
  const ended = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, work))
  const failed = ended.find(result => result.status === 'rejected')
  if (failed) throw failed.reason
}

export function giteaProvider(gt: Gt, served: readonly string[], engine: Engine): ForgeProvider {
  const api = new GiteaApi(gt)
  const hosts = [...new Set(served.map(host => host.toLowerCase()))]
  const refused = (host: string): ForgeFailure | undefined => hosts.includes(host.toLowerCase()) ? undefined : { code: 'unavailable', message: `${host} is not in the list of Gitea hosts` }

  async function readPull(ref: ChangeRequestRef, signal: AbortSignal): Promise<Pull | ForgeFailure> {
    const path = requestPath(ref)
    const answer = refused(ref.repository.host) ?? await api.json(ref.repository.host, path, signal)
    return 'code' in answer ? answer : pullOf(answer.body) ?? UNEXPECTED
  }

  async function readChecks(ref: ChangeRequestRef, sha: string, all: boolean, signal: AbortSignal): Promise<Checks | ForgeFailure> {
    const path = `${apiPath(ref.repository)}/commits/${sha}/status?limit=${PAGE}`
    if (all) {
      const pages = await api.pages(ref.repository.host, path, CHECK_PAGES, signal)
      return isFailure(pages) ? pages : checksOf(pages, ref)
    }
    const page = await api.json(ref.repository.host, path, signal)
    return 'code' in page ? page : checksOf([page.body], ref)
  }

  async function snapshot(ref: ChangeRequestRef, all: boolean, signal: AbortSignal): Promise<ChangeRequestSnapshot | ForgeFailure> {
    const pull = await readPull(ref, signal)
    if (isFailure(pull)) return pull
    const [checks, reviews] = await Promise.all([
      readChecks(ref, pull.headSha, all, signal),
      api.pages(ref.repository.host, `${requestPath(ref)}/reviews?limit=${PAGE}`, REVIEW_PAGES, signal),
    ])
    if (isFailure(checks)) return checks
    if (isFailure(reviews)) return reviews
    return snapshotOf(ref, pull, checks, reviews.flatMap(list), reviews.length === REVIEW_PAGES)
  }

  /** The id of a run whose address has its number in the repository. */
  async function runByNumber(ref: ChangeRequestRef, sha: string, number: number, signal: AbortSignal): Promise<number | ForgeFailure> {
    const runs = await api.json(ref.repository.host, `${apiPath(ref.repository)}/actions/runs?head_sha=${sha}&limit=${PAGE}`, signal)
    if ('code' in runs) return runs
    const run = list(fields(runs.body).workflow_runs)
      .find(entry => (entry.index_in_repo ?? entry.run_number) === number && (entry.commit_sha ?? entry.head_sha) === sha)
    return typeof run?.id === 'number' ? run.id : { code: 'not-found', message: 'the server does not list the run of this check' }
  }

  /** The id of a run, from what its address has: the id in new versions, the number in others. */
  async function runId(ref: ChangeRequestRef, sha: string, run: number, signal: AbortSignal): Promise<number | ForgeFailure> {
    const direct = await api.json(ref.repository.host, `${apiPath(ref.repository)}/actions/runs/${run}`, signal)
    if ('code' in direct) return direct.code === 'not-found' ? runByNumber(ref, sha, run, signal) : direct
    const found = fields(direct.body)
    // Where addresses have numbers, another run can have this id. Its own address then has another number.
    const same = found.id === run && found.head_sha === sha && String(found.html_url).endsWith(`/actions/runs/${run}`)
    return same ? run : runByNumber(ref, sha, run, signal)
  }

  /**
   * The id that the server knows a job by. In Gitea, the address of the check has it. In Forgejo and older versions the
   * address has the number of the run and the place of the job in it. A log is only taken from a job that fits the check.
   */
  async function jobId(ref: ChangeRequestRef, sha: string, name: string, at: { run: number; job: number }, signal: AbortSignal): Promise<number | ForgeFailure> {
    const { host } = ref.repository
    const actions = `${apiPath(ref.repository)}/actions`
    const fits = (job: Readonly<Record<string, unknown>> | undefined): job is Readonly<Record<string, unknown>> & { id: number } =>
      typeof job?.id === 'number' && typeof job.name === 'string' && (name === job.name || name.startsWith(`${job.name} (`))
    const direct = await api.json(host, `${actions}/jobs/${at.job}`, signal)
    if (!('code' in direct)) {
      const job = fields(direct.body)
      if (fits(job) && job.run_id === at.run && (job.head_sha === undefined || job.head_sha === sha)) return job.id
    } else if (direct.code !== 'not-found') return direct
    const run = await runByNumber(ref, sha, at.run, signal)
    if (typeof run !== 'number') return run
    const jobs = await api.json(host, `${actions}/runs/${run}/jobs`, signal)
    if ('code' in jobs) return jobs
    const job = list(Array.isArray(jobs.body) ? jobs.body : fields(jobs.body).jobs)[at.job]
    return fits(job) ? job.id : { code: 'not-found', message: 'the server does not list the job of this check' }
  }

  const status: ForgeStatusProvider = {
    // The engine gives each call a time limit.
    snapshotBatchSize: 2 * PARALLEL,
    async fetch(refs, signal) {
      const results = new Map<ChangeRequestKey, ChangeRequestSnapshot | ForgeFailure>()
      await pool(refs, PARALLEL, async (ref) => { results.set(engine.changeRequestKey(ref), await snapshot(ref, false, signal)) })
      return results
    },
    fetchChecks: (ref, signal) => snapshot(ref, true, signal),
    async fetchCheckFailures(ref, signal): Promise<ForgeCheckFailures | ForgeFailure> {
      const { host } = ref.repository
      const read = await snapshot(ref, true, signal)
      if (isFailure(read)) return read
      const failed = read.checks.filter(check => check.state === 'failure')
      const failures: ForgeCheckFailure[] = []
      await pool(failed.slice(0, MAX_FAILURES), PARALLEL, async (check, index) => {
        const at = check.url === null ? undefined : jobOf(check.url, ref.repository)
        // Only the server's own jobs have a log there.
        const id = at && await jobId(ref, read.headSha, check.name, at, signal)
        const log = typeof id === 'number' ? await api.text(host, `${apiPath(ref.repository)}/actions/jobs/${id}/logs`, signal) : id
        failures[index] = {
          check, annotations: [], annotationsTruncated: false,
          log: typeof log === 'string' ? engine.checkLogExcerpt(log) : null,
          logFailure: isFailure(log) ? log : null,
        }
      })
      return { headSha: read.headSha, failures, truncated: failed.length > MAX_FAILURES }
    },
  }

  const code: ForgeCodeProvider = {
    async diff(ref, headSha, signal) {
      commits(headSha)
      const before = await readPull(ref, signal)
      if (isFailure(before)) return before
      if (before.headSha !== headSha) return STALE
      const patch = await api.text(ref.repository.host, `${requestPath(ref)}.diff`, signal)
      if (typeof patch !== 'string') return patch
      // The patch does not say which commit it belongs to. It is that one if the request had it before and after.
      const after = await readPull(ref, signal)
      return isFailure(after) ? after : after.headSha === headSha ? patch : STALE
    },
    async fileText(ref, commit, path, signal) {
      commits(commit)
      const address = `${apiPath(ref.repository)}/raw/${filePath(path)}?ref=${commit}`
      return refused(ref.repository.host) ?? await api.text(ref.repository.host, address, signal)
    },
    fileUrl: (ref, commit, path) => `${webUrl(ref.repository)}/src/commit/${commit}/${filePath(path)}`,
    async mergeBase(ref, base, head, signal) {
      commits(base, head)
      const pull = await readPull(ref, signal)
      if (isFailure(pull)) return pull
      if (pull.headSha !== head) return STALE
      return pull.mergeBase === base ? base : { code: 'unsupported', message: 'Gitea names the common commit only for the whole pull request' }
    },
    history: {
      async commits(ref, signal): Promise<ForgeCommitList | ForgeFailure> {
        const pull = await readPull(ref, signal)
        if (isFailure(pull)) return pull
        const pages = await api.pages(ref.repository.host, `${requestPath(ref)}/commits?limit=${PAGE}&verification=false&files=false`, COMMIT_PAGES, signal)
        if (isFailure(pages)) return pages
        // The list starts with the newest one, so a part of it would lack the oldest.
        if (pages.length === COMMIT_PAGES) return { code: 'too-large', message: 'the pull request has too many commits to list' }
        const read = pages.flatMap(list).map((entry): ForgeCommit | undefined => {
          const [sha, message, author] = [text(entry.sha), fields(entry.commit).message, fields(fields(entry.commit).author)]
          const at = time(author.date)
          return sha === null || typeof message !== 'string' || at === null ? undefined
            : { sha, parent: text(list(entry.parents)[0]?.sha), title: message.split('\n', 1)[0]!, author: text(author.name), authoredAt: at }
        })
        if (read.length === 0 || read.includes(undefined)) return UNEXPECTED
        return read[0]!.sha === pull.headSha ? { headSha: pull.headSha, commits: (read as ForgeCommit[]).reverse(), truncated: false } : STALE
      },
      async compare(ref, base, head, signal) {
        commits(base, head)
        const { repository } = ref
        const failure = refused(repository.host)
        if (failure) return failure
        const patch = await api.text(repository.host, `${apiPath(repository)}/compare/${base}..${head}?output=diff`, signal)
        if (typeof patch !== 'string') return patch
        if (patch.trim() === '' || patch.startsWith('diff ')) return patch
        // Forgejo and older versions do not know `output` and send JSON. They can still show a single commit.
        const commit = await api.json(repository.host, `${apiPath(repository)}/git/commits/${head}?stat=false&verification=false&files=false`, signal)
        if ('code' in commit) return commit
        const parents = list(fields(commit.body).parents)
        return parents.length === 1 && parents[0]!.sha === base
          ? await api.text(repository.host, `${apiPath(repository)}/git/commits/${head}.diff`, signal)
          : { code: 'unsupported', message: 'this server can show the changes of one commit or of the whole pull request only' }
      },
    },
  }

  const reads: Reads = { pull: readPull, snapshot: (ref, signal) => snapshot(ref, true, signal), runId }

  const discussion: ForgeDiscussionProvider = {
    async readDescription(ref, signal): Promise<ChangeRequestDescription | ForgeFailure> {
      const pull = await readPull(ref, signal)
      if (isFailure(pull)) return pull
      return {
        body: withAttachments(pull.body, ref.repository.host),
        labels: pull.labels.flatMap((label) => {
          const name = text(label.name)
          return name === null ? [] : [{ name, color: /^#?([0-9a-f]{6})$/iu.exec(String(label.color))?.[1]?.toLowerCase() ?? null }]
        }),
        labelsTruncated: false, images: {}, imagesExpireAt: null, createdAt: pull.createdAt,
      }
    },
    readActivity: (ref, signal) => readActivity(api, reads, ref, signal),
    addComment: async (ref, body, signal) => {
      const failure = refused(ref.repository.host)
      return failure ? { code: 'failed', message: failure.message } : addComment(api, ref, body, signal)
    },
  }

  return {
    forge: 'gitea', label: 'Gitea', changeRequestNoun: 'pull-request', hosts, status, code, discussion,
    actions: giteaActions(api, reads), review: giteaReview(api, reads),
    repositoryFromRemote(url): ForgeRepository | undefined {
      const repository = repositoryOf(url)
      return repository && !refused(repository.host) ? repository : undefined
    },
    changeRequestFromUrl(url) {
      const ref = requestOf(url)
      return ref && !refused(ref.repository.host) ? ref : undefined
    },
    changeRequestUrl: requestUrl,
    async findByHead(repository, branch, signal) {
      const path = `${apiPath(repository)}/pulls?state=open&sort=recentupdate&limit=${PAGE}&head=${encodeURIComponent(branch)}`
      const pages = refused(repository.host) ?? await api.pages(repository.host, path, OPEN_PAGES, signal)
      if (isFailure(pages)) return pages
      // Not every version knows `head`, and Forgejo finds the branches of forks with it too.
      return pages.flatMap(list).flatMap((pull) => {
        const [head, base] = [fields(pull.head), fields(pull.base)]
        const own = head.ref === branch && head.repo_id === base.repo_id && fields(base.repo).default_branch !== branch
        return own && typeof pull.number === 'number' ? [{ repository, number: pull.number }] : []
      })
    },
    async readiness(host, signal): Promise<ForgeReadiness> {
      const answer = refused(host) ?? await api.json(host, 'user', signal)
      if (!('code' in answer)) return { state: 'ready', message: null, signIn: null }
      const { code: why, message } = answer
      if (why === 'unauthenticated') return { state: why, message, signIn: { command: `gt auth login --host ${host}` } }
      return { state: why === 'tool-missing' ? why : 'unavailable', message, signIn: null }
    },
  }
}
