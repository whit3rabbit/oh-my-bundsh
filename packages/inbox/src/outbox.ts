/**
 * Sends an answer or a draft about a run, as the separate account, through @bundsh/git. Only a click of the user leads
 * here, after the page showed the whole text and every changed line. What was shown is kept, and that is what goes out.
 */
import { randomUUID } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInside } from './confine.ts'
import { diffOf, reveal } from './diff.ts'
import type { Bot, Proposal } from './engine.ts'
import { isUnclear, type Origin, type RunLog } from './log.ts'
import type { Letter, SendChange, Sent } from './shared.ts'
import { InboxError, type Store, type Watched } from './store.ts'

const MAX_PREPARED = 20
const MAX_FILE = 1024 * 1024
/** A draft of many files takes several requests, one after the other. */
const TIMEOUT_MS = 3 * 60_000

interface Prepared { readonly run: number; readonly origin: Origin; readonly watched: Watched; readonly draft: { readonly proposal: Proposal; readonly branch: string } | undefined }

const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** @returns undefined for a file that is not there: the run may have failed to write it, or the user removed it. */
async function readText(root: string, path: string): Promise<string | undefined> {
  // Again, because a link may have come since the run.
  if (!isInside(root, path)) throw new InboxError(`${path} leads out of the worktree now.`)
  const file = join(root, path)
  const found = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (!found) return undefined
  if (!found.isFile() || found.size > MAX_FILE) throw new InboxError(`${path} is no usual file, or larger than 1 MB.`)
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(file))
    if (!text.includes('\0')) return text
  } catch { /* Said below. */ }
  throw new InboxError(`${path} is no text.`)
}

export class Outbox {
  readonly #prepared = new Map<string, Prepared>()
  readonly #busy = new Set<number>()

  /** @param bot - asked for each time: the plugin behind it can be turned on and off. */
  constructor(
    private readonly store: Store, private readonly log: RunLog, private readonly bot: () => Bot | undefined,
    private readonly answers: ReadonlyMap<string, string>, private readonly stopped: AbortSignal,
  ) {}

  async change(change: SendChange): Promise<Letter | Sent | Record<string, never>> {
    try {
      switch (change.action) {
        case 'token': {
          const { repository, account } = this.#watched(change.key)
          await this.#bot().save(repository, account, change.token.trim(), this.#signal())
          return {}
        }
        case 'forget': {
          const { repository, account } = this.#watched(change.key)
          await this.#bot().forget(repository, account)
          return {}
        }
        case 'reply':
        case 'draft': return await this.#prepare(change.run, change.action)
        case 'send': return await this.#send(change.prepared, change.title.trim(), change.text)
      }
    } catch (error) {
      // They are for the user, whoever wrote them.
      if (error instanceof InboxError) throw error
      throw new InboxError(messageOf(error))
    }
  }

  #signal(): AbortSignal { return AbortSignal.any([this.stopped, AbortSignal.timeout(TIMEOUT_MS)]) }
  #bot(): Bot {
    const bot = this.bot()
    if (!bot) throw new InboxError('Turn on GitHub, GitLab & Gitea under Settings > Git first.')
    return bot
  }
  #watched(key: string): Watched {
    const found = this.store.list().find(entry => entry.key === key)
    if (!found) throw new InboxError('That repository is not in the inbox any more.')
    return found
  }

  async #prepare(run: number, kind: 'reply' | 'draft'): Promise<Letter> {
    const origin = this.log.origin(run)
    if (!origin) throw new InboxError('That run has nothing to send, or still works.')
    if (origin[kind] !== null && !isUnclear(origin[kind])) throw new InboxError(kind === 'reply' ? 'This run was answered already.' : 'There is a draft of this run already.')
    const watched = this.#watched(origin.repository)
    const { repository, account } = watched
    const branch = `bundsh/inbox-${run}-${origin.session.slice(-8)}`
    let draft: Prepared['draft']
    if (kind === 'draft') {
      const files: { path: string; text: string }[] = []
      for (const path of origin.files) {
        const text = await readText(origin.worktree, path)
        if (text !== undefined) files.push({ path, text })
      }
      if (files.length === 0) throw new InboxError('The run changed no files.')
      draft = { branch, proposal: await this.#bot().compare(repository, account, origin.base, files, this.#signal()) }
    } else if (!await this.#bot().has(repository, account)) throw new InboxError(`There is no token for @${account}. Add it under Repositories.`)
    const prepared = randomUUID()
    this.#prepared.set(prepared, { run, origin, watched, draft })
    for (const old of [...this.#prepared.keys()].slice(0, -MAX_PREPARED)) this.#prepared.delete(old)
    return {
      prepared, kind, account, what: origin.what, host: repository.host, again: isUnclear(origin[kind]),
      title: draft ? `Work on ${origin.what.split(' of ')[0]}` : '', text: reveal(this.answers.get(origin.session) ?? ''),
      draft: draft ? { branch, target: draft.proposal.target, ahead: draft.proposal.ahead, files: draft.proposal.files.map(({ path, before, after }) => ({ path, isNew: before === null, diff: diffOf(before ?? '', after) })) } : null,
    }
  }

  async #send(prepared: string, title: string, text: string): Promise<Sent> {
    const wanted = this.#prepared.get(prepared)
    if (!wanted) throw new InboxError('Open it again: what you saw is not known any more.')
    const { run, origin, watched: { repository, account, key }, draft } = wanted
    // It may have been removed since.
    if (this.#watched(key).account !== account) {
      this.#prepared.delete(prepared)
      throw new InboxError('The account of this repository was changed. Open it again.', false)
    }
    if (this.#busy.has(run)) throw new InboxError('Something about this run is on its way. Wait for it.')
    const bot = this.#bot()
    const kind = draft ? 'draft' : 'reply'
    this.#busy.add(run)
    try {
      const mark = this.log.sending(run, kind, origin[kind])
      if (mark === undefined) {
        this.#prepared.delete(prepared)
        throw new InboxError('Since you opened this, something was sent already, or may have been. Close this, and open it again to see what is known.', false)
      }
      try {
        const url = draft
          ? await draft.proposal.open(draft.branch, title, text, this.#signal())
          : await bot.comment(repository, account, origin, text, this.#signal())
        this.log.sent(run, kind, url || 'sent')
        this.#prepared.delete(prepared)
        return { url }
      } catch (error) {
        const { outcome } = Object(error) as { outcome?: string }
        // After a refusal, the user can correct the text and send it again.
        if (outcome === 'none') {
          this.log.refused(run, kind, mark, origin[kind])
          throw error
        }
        this.#prepared.delete(prepared)
        if (outcome === 'branch') this.log.sent(run, kind, `branch ${draft!.branch}`)
        throw new InboxError(messageOf(error), false)
      }
    } finally {
      this.#busy.delete(run)
    }
  }
}
