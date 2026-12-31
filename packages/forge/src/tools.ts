/**
 * What the agent may do: read a request, and open one or comment on it after the user approved the whole text. There is
 * no tool to approve, merge or close, which stays with the user.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { defineTool, ToolArgsError, type ToolExecution } from '@deepseek-ai/dsh-tools'
import { good, type Failure, type Ref, type Repository, type Requests, type Thread } from './requests.ts'
import { clip, fitFiles, names, onOneLine, quickAction, reveal, splitDiff, untrusted } from './text.ts'

/** In characters. A result holds about 15,000 tokens at most. */
const MAX_RESULT = 60_000
const MAX_COMMENT = 4_000
const MAX_DESCRIPTION = 12_000
/** More than this nobody reads in an approval. */
const MAX_BODY = 10_000
const MAX_TITLE = 250
const READ_TIMEOUT = 120_000

const PARTS = ['overview', 'diff', 'commits', 'threads', 'ci_failures'] as const
type Part = typeof PARTS[number]

const REQUEST = 'Number of the pull or merge request in this repository, such as "12", or its full address.'

interface Approval {
  request(request: { agent: Agent; toolName: string; callId: ToolExecution['callId']; reason: string; signal: AbortSignal }): Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'>
  overrideOf(session: Agent['session']): string | undefined
  config?: { policy?: string }
}

const output = {
  schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
  render: (_args: unknown, { text }: { text: string }) => [{ type: 'text' as const, text }],
} as const

/** Blocks as long as they fit, and how many did not. */
function fill(blocks: readonly string[], max: number): { text: string; left: number } {
  let room = max
  let count = 0
  while (count < blocks.length && blocks[count]!.length + 2 <= room) room -= blocks[count++]!.length + 2
  return { text: blocks.slice(0, count).join('\n\n'), left: blocks.length - count }
}

const by = (author: { login: string } | null): string => author?.login ?? 'someone'

function lines({ current, original, side }: Thread): string {
  const anchor = current ?? original
  if (anchor === null) return ' (whole file)'
  const range = anchor.startLine === anchor.endLine ? `line ${anchor.endLine}` : `lines ${anchor.startLine}-${anchor.endLine}`
  return ` ${range}${side === 'L' ? ' of the old file' : ''}${current === null ? ', outdated' : ''}`
}

async function overview({ forge }: Requests, ref: Ref, signal: AbortSignal): Promise<string> {
  const [status, description] = await Promise.all([forge.status.fetchChecks(ref, signal), forge.discussion.readDescription(ref, signal)])
  const it = good(status)
  const open = it.checks.filter(({ state }) => state !== 'success' && state !== 'skipped')
  return [
    `Title: ${it.title}`,
    `State: ${it.state}${it.draft ? ', draft' : ''}. Author: ${it.author ?? 'unknown'}`,
    `Branch: ${it.headBranch} at ${it.headSha}, into ${it.baseBranch}. Lines: +${it.additions} -${it.deletions}`,
    `Merge: ${it.mergeability}. Review: ${it.reviewDecision}. Open threads: ${it.unresolvedThreads}${it.threadsTruncated ? ' or more, see `threads`' : ''}`,
    `Checks: ${it.checksRollup}${open.length === 0 ? '' : `. Not successful: ${names(open.map(({ name, state }) => `${name} (${state})`))}`}${it.checksTruncated ? ' (there are more checks than listed)' : ''}`,
    `Description:\n${clip(good(description).body, MAX_DESCRIPTION) || '(empty)'}`,
  ].join('\n')
}

async function diff({ forge }: Requests, ref: Ref, path: string | undefined, signal: AbortSignal): Promise<string> {
  const { headSha } = good(await forge.status.fetchChecks(ref, signal))
  const all = splitDiff(reveal(good(await forge.code.diff(ref, headSha, signal))))
  const files = path === undefined ? all : all.filter(file => file.path === path)
  if (path !== undefined && files.length === 0) throw new Error(`The request does not change ${JSON.stringify(path)}. It changes: ${names(all.map(file => file.path))}`)
  const { text, left } = fitFiles(files, MAX_RESULT)
  const missing = left.length === 0 || files.length === 1 ? '' : `Too long to show here: ${names(left)}. Read each with \`path\`.\n\n`
  return `Head commit: ${headSha}. The request changes ${all.length} ${all.length === 1 ? 'file' : 'files'}.\n${missing}${text}`
}

async function commits({ forge }: Requests, ref: Ref, signal: AbortSignal): Promise<string> {
  const list = good(await forge.code.commits(ref, signal))
  const { text, left } = fill(list.commits.map(({ sha, title, author, authoredAt }) => `${sha.slice(0, 12)} ${authoredAt} ${author ?? 'unknown'}: ${clip(title, 300)}`), MAX_RESULT)
  return `${text}${left > 0 || list.truncated ? '\n\n(There are more commits.)' : ''}`
}

async function threads({ forge }: Requests, ref: Ref, path: string | undefined, signal: AbortSignal): Promise<string> {
  const { headSha } = good(await forge.status.fetchChecks(ref, signal))
  const [review, activity] = await Promise.all([forge.review.read(ref, headSha, signal), forge.discussion.readActivity(ref, signal)])
  const found = good(review)
  const blocks = found.threads
    // What the user wrote but did not submit yet is private.
    .map(thread => ({ ...thread, comments: thread.comments.filter(({ pending }) => !pending) }))
    .filter(thread => thread.comments.length > 0 && (path === undefined || thread.path === path))
    .sort((a, b) => Number(a.resolved) - Number(b.resolved))
    .map(thread => [
      `Thread ${thread.id} on ${thread.path}${lines(thread)}${thread.resolved ? ', resolved' : ''}`,
      ...thread.comments.map(({ author, createdAt, body }) => `${by(author)}, ${createdAt}:\n${clip(body, MAX_COMMENT)}`),
    ].join('\n'))
  const budget = path === undefined ? MAX_RESULT * 0.6 : MAX_RESULT
  const taken: string[] = []
  let room = budget
  let left = 0
  for (const block of blocks) {
    const cost = block.length + (taken.length > 0 ? 2 : 0)
    if (cost <= room) {
      room -= cost
      taken.push(block)
    } else {
      left++
    }
  }
  if (taken.length === 0 && blocks.length > 0) {
    taken.push(clip(blocks[0]!, budget))
    left = blocks.length - 1
  }
  const text = taken.join('\n\n')
  const parts = [blocks.length === 0 ? 'No review threads.' : text]
  if (left > 0) parts.push(`(${left} more threads are too long to show here. Read the threads of one file with \`path\`.)`)
  if (found.truncated) parts.push('(The host has more threads than were read.)')
  if (path !== undefined) return parts.join('\n\n')

  const { items, truncated } = good(activity)
  const said = items.filter(({ kind, body }) => (kind === 'comment' || kind === 'review') && body)
    .map(({ actor, at, body, verdict }) => `${by(actor)}, ${at}${verdict ? `, review: ${verdict}` : ''}:\n${clip(body!, MAX_COMMENT)}`)
  // The newest matter most, but are read last.
  const recent = fill(said.toReversed(), MAX_RESULT * 0.4)
  const shown = said.slice(recent.left)
  parts.push(shown.length === 0 ? 'No comments in the conversation.' : `Conversation, oldest first${recent.left > 0 || truncated ? ', without older comments' : ''}:\n\n${shown.join('\n\n')}`)
  return parts.join('\n\n')
}

async function failures({ forge }: Requests, ref: Ref, signal: AbortSignal): Promise<string> {
  const { failures: failed, truncated } = good(await forge.status.fetchCheckFailures(ref, signal))
  if (failed.length === 0) return 'No check failed.'
  // Each gets its share, so that one long log does not push out the others.
  const share = Math.max(200, Math.floor(MAX_RESULT / failed.length) - 500)
  const blocks = failed.map(({ check, annotations, log, logFailure }) => clip([
    `Check: ${check.name}`,
    ...annotations.map(({ path, line, title, message }) => `${path}${line === null ? '' : `:${line}`}: ${title ? `${title}: ` : ''}${clip(message, 1_000)}`),
    log === null ? `No log${logFailure ? `: ${logFailure.message}` : '.'}` : `${log.truncated ? 'Part of the log' : 'Log'}:\n${log.text}`,
  ].join('\n'), share))
  const { text, left } = fill(blocks, MAX_RESULT)
  const extra = left > 0 ? `\n\n(${left} more failed checks are too long to show here.)` : ''
  return `${text}${extra}${truncated ? '\n\n(More checks failed than are listed.)' : ''}`
}

/** An answer that does not tell whether the host did it must not lead to doing it twice. */
function explain({ code, message }: Failure, what: string): Error {
  if (code === 'unknown') return new Error(`It is not known whether ${what}: ${message}. Look with change_request_read before you try again.`)
  if (code === 'stale') return new Error(`Nothing was sent, because new commits arrived: ${message}. Read the request again.`)
  return new Error(`The host refused: ${message}`)
}

export function registerTools(ctx: Context, requests: Requests): void {
  function agentOf(exec: ToolExecution): Agent {
    if (!exec.agent) throw new Error('This tool works only in a session.')
    return exec.agent
  }

  function assertMayWrite(agent: Agent, exec: ToolExecution): void {
    if (ctx.sandboxPolicy.resolve({ session: agent.session, ...exec.parent && { parent: exec.parent.token } }).mode === 'read-only') {
      throw new Error('This session is read-only, so it may not write to the host of the request either.')
    }
  }

  function assertPlain(repository: Repository, body: string): void {
    const action = repository.forge === 'gitlab' ? quickAction(body) : undefined
    if (action !== undefined) {
      throw new Error(`GitLab could run the line ${JSON.stringify(action.slice(0, 80))} as a command. Only the user may do that. Do not start a line with "/": put the text in the middle of a line, or in backticks.`)
    }
  }

  /** Returns only if the user allowed exactly this, once. */
  async function approve(agent: Agent, exec: ToolExecution, toolName: string, reason: string): Promise<void> {
    const approval = (ctx.get as (key: string) => unknown)('approval') as Approval | undefined
    // The engine would report that the user refused, although nobody was asked.
    if (approval && (approval.overrideOf(agent.session) ?? approval.config?.policy) === 'never') {
      throw new Error('Nothing was sent. The user must approve this text first, and this session never asks for approval. Show the user the text. They can choose other permissions for the session, or do it on the page.')
    }
    const outcome = await approval?.request({ agent, toolName, callId: exec.callId, reason, signal: exec.signal }) ?? 'unavailable'
    exec.signal.throwIfAborted()
    if (outcome !== 'allowed-once') throw new Error('Nothing was sent, because the user did not approve it. Do not try another way. Ask what they want instead.')
    // The permissions may have changed while the user was reading.
    assertMayWrite(agent, exec)
  }

  ctx.tools.register(defineTool({
    name: 'change_request_read',
    host: 'independent',
    description: 'Read a pull request on GitHub or Gitea, or a merge request on GitLab, with the user\'s sign-in. `overview`: title, description, state and checks. '
      + '`diff`: the changes. `commits`: their list. `threads`: review threads, whose ids change_request_comment takes, and the conversation. `ci_failures`: messages and logs of failed checks.',
    parameters: {
      part: { type: 'string', enum: PARTS, required: true, description: 'What to read.' },
      request: { type: 'string', description: `${REQUEST} Default: the open request of the current branch.` },
      path: { type: 'string', description: 'For `diff` and `threads`: only this file.' },
    },
    timeoutMs: READ_TIMEOUT,
    isConcurrencySafe: () => true,
    output,
    async execute(args: { part: Part; request?: string; path?: string }, exec) {
      const { part, path } = args
      if (path !== undefined && part !== 'diff' && part !== 'threads') throw new ToolArgsError(['path works only with diff and threads'])
      const ref = await requests.find(agentOf(exec).session, args.request, exec.signal)
      const read = {
        overview: () => overview(requests, ref, exec.signal),
        diff: () => diff(requests, ref, path, exec.signal),
        commits: () => commits(requests, ref, exec.signal),
        threads: () => threads(requests, ref, path, exec.signal),
        ci_failures: () => failures(requests, ref, exec.signal),
      }[part]
      const label = requests.label(ref)
      return { text: `${label}, ${requests.forge.changeRequestUrl(ref)}\n\n${untrusted(`the ${label}`, await read(), MAX_RESULT * 1.2)}` }
    },
    presentCall: ({ part, request }) => ({ card: 'generic', kind: 'read', title: `Read ${part.replace('_', ' ')} of ${request ?? 'the current request'}` }),
  }))

  ctx.tools.register(defineTool({
    name: 'change_request_create',
    host: 'independent',
    description: 'Open a pull request on GitHub or Gitea, or a merge request on GitLab, for this repository. Use it only when the user wants one. The branch must already be pushed to the same repository. '
      + 'The user sees the whole text and must approve it. If the branch has an open request, you get that one and nothing is created.',
    parameters: {
      title: { type: 'string', required: true, description: 'Title, on one line.' },
      body: { type: 'string', required: true, description: `Description in Markdown, at most ${MAX_BODY} characters. May be empty.` },
      base: { type: 'string', required: true, description: 'Branch that the changes should go into, such as "main".' },
      head: { type: 'string', description: 'Branch with the changes. Default: the current one.' },
      draft: { type: 'boolean', description: 'Open it as a draft. Default: false.' },
    },
    output,
    async execute(args: { title: string; body: string; base: string; head?: string; draft?: boolean }, exec) {
      const agent = agentOf(exec)
      const { signal } = exec
      const title = args.title.trim()
      const body = args.body.replaceAll('\r\n', '\n')
      const base = args.base.trim()
      const draft = args.draft ?? false
      const wrong = [
        ...title === '' || title.length > MAX_TITLE || /[\p{C}\p{Zl}\p{Zp}]/u.test(title) ? [`title must be one line of 1 to ${MAX_TITLE} characters`] : [],
        ...body.length > MAX_BODY ? [`body must have at most ${MAX_BODY} characters`] : [],
        ...base === '' ? ['base must name a branch'] : [],
      ]
      if (wrong.length > 0) throw new ToolArgsError(wrong)
      assertMayWrite(agent, exec)
      const { repository, branch } = await requests.here(agent.session, signal)
      const head = args.head?.trim() || branch
      if (head === null) throw new Error('No branch is checked out. Name the pushed branch in `head`.')
      if (head === base) throw new Error(`${JSON.stringify(head)} cannot be merged into itself. Create a branch and push it first.`)
      assertPlain(repository, body)
      const { forge } = requests
      const noun = requests.noun(repository)
      const [open] = good(await forge.findByHead(repository, head, signal))
      if (open !== undefined) return { text: `The branch already has an open ${noun}: ${forge.changeRequestUrl(open)}. Nothing was created or changed.` }

      await approve(agent, exec, 'change_request_create', `Open a ${draft ? 'draft ' : ''}${noun} on ${repository.host} in ${repository.owner}/${repository.name}, from branch "${onOneLine(head)}" into "${onOneLine(base)}". `
        + `Title: ${onOneLine(title)} ⏎ ${body.trim() === '' ? 'It has no description.' : `The whole description, where ⏎ is a new line: ${onOneLine(body)}`}`)
      const result = await forge.actions.create(repository, { head, base, title, body, draft }, signal)
      if (!result.ok) throw explain(result, `the ${noun} was opened`)
      return { text: `${result.existing ? `The branch already has an open ${noun}. Nothing was created` : `Opened the ${requests.label(result.ref)}`}: ${forge.changeRequestUrl(result.ref)}` }
    },
    presentCall: ({ title, body }) => ({ card: 'generic', kind: 'execute', title: `Open a request: ${title}`, content: [{ type: 'text', text: body }] }),
  }))

  ctx.tools.register(defineTool({
    name: 'change_request_comment',
    host: 'independent',
    description: 'Comment on a pull request on GitHub or Gitea, or a merge request on GitLab, or reply in one of its review threads. Use it only when the user wants that. The user sees the whole text and must approve it.',
    parameters: {
      request: { type: 'string', required: true, description: REQUEST },
      body: { type: 'string', required: true, description: `Markdown, at most ${MAX_BODY} characters.` },
      thread: { type: 'string', description: 'Id of a review thread, from change_request_read with part "threads". Without it, the comment goes into the conversation.' },
    },
    output,
    async execute(args: { request: string; body: string; thread?: string }, exec) {
      const agent = agentOf(exec)
      const { signal } = exec
      const body = args.body.replaceAll('\r\n', '\n')
      if (body.trim() === '' || body.length > MAX_BODY) throw new ToolArgsError([`body must have 1 to ${MAX_BODY} characters`])
      // Without a name, a comment could end up on whatever request the branch has by then.
      if (args.request.trim() === '') throw new ToolArgsError(['request must name a pull or merge request'])
      assertMayWrite(agent, exec)
      const ref = await requests.find(agent.session, args.request, signal)
      assertPlain(ref.repository, body)
      const { forge } = requests
      const label = `${requests.label(ref)} on ${ref.repository.host}`
      const text = `The whole text, where ⏎ is a new line: ${onOneLine(body)}`
      if (args.thread === undefined) {
        await approve(agent, exec, 'change_request_comment', `Comment on the ${label}. ${text}`)
        const failure = await forge.discussion.addComment(ref, body, signal)
        if (failure !== undefined) throw explain(failure, 'the comment was sent')
        return { text: `Commented on ${forge.changeRequestUrl(ref)}` }
      }
      const { headSha } = good(await forge.status.fetchChecks(ref, signal))
      const thread = good(await forge.review.read(ref, headSha, signal)).threads.find(({ id }) => id === args.thread)
      if (thread === undefined) throw new Error(`The ${label} has no such thread. Read its threads again.`)
      if (!thread.viewerCanReply) throw new Error('The user may not reply in this thread.')
      await approve(agent, exec, 'change_request_comment', `Reply in the thread on ${JSON.stringify(onOneLine(thread.path))}${lines(thread)} of the ${label}. ${text}`)
      const result = await forge.review.write(ref, { headSha, kind: 'reply', thread: thread.id, body, pending: false }, signal)
      if (!result.ok) throw explain(result, 'the reply was sent')
      return { text: `Replied on ${forge.changeRequestUrl(ref)}` }
    },
    presentCall: ({ request, thread, body }) => ({ card: 'generic', kind: 'execute', title: `${thread === undefined ? 'Comment on' : 'Reply on'} ${request}`, content: [{ type: 'text', text: body }] }),
  }))
}
