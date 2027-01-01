/**
 * Puts the files of a turn back, or changes them again. The engine keeps what each file held at the start and at the end
 * of a turn. A file is written only while it still holds one side, exactly, and then gets the other side. So nothing that
 * was written later is lost, and nothing has to be saved to be able to go back.
 */
import { lstat } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { FsError, type FsTarget, type FsVersion } from '@deepseek-ai/dsh-fs'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type { FilesView, FileView, Outcome } from './shared.ts'

/** The engine's `workspaceChanges`, as far as it is used here. */
export interface WorkspaceChanges {
  summary(session: string, seq: number): { turn: number; cwd: string; files: { path: string; display: string }[]; total: number } | undefined
  contents(session: string, seq: number, index: number, signal: AbortSignal): Promise<
    | { kind: 'files'; before: Side; after: Side }
    | { kind: 'refused'; reason: 'binary' | 'oversized' | 'link' | 'converted' }
    | undefined>
}
interface Side { path: string; content: Uint8Array | null; executable?: boolean }

type Direction = 'undo' | 'redo'

/** One path that has to go from one content to another. Null is no file. */
interface Move { path: string; from: Uint8Array | null; to: Uint8Array | null; executable: boolean }
interface Ready { target: FsTarget; version: FsVersion | undefined; move: Move }
interface Step { view: FileView; ready: Ready[] }

const REFUSED = {
  binary: 'it is not text',
  oversized: 'it is too large',
  link: 'it is a link',
  converted: 'Git converts it, so its exact content is not known',
}

const NOT_SHOWN = 'it may have been there before the turn'

const isReady = ({ view }: Step): boolean => view.blocked === undefined
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(b)

export class RewindError extends Error {}

export class Rewind {
  /** What was put back in each session, the last one at the end. A turn that was undone in parts has several. It lives as long as what the engine keeps. */
  private readonly undone = new WeakMap<Session, { seq: number; files: Set<number> }[]>()
  private readonly busy = new WeakSet<Session>()

  constructor(private readonly ctx: Context, private readonly changes: WorkspaceChanges) {}

  /** Whether any file of the turn was put back. */
  isUndone(session: Session, seq: number): boolean {
    return this.undoneFiles(session, seq).size > 0
  }

  private undoneFiles(session: Session, seq: number): Set<number> {
    return new Set(this.undone.get(session)?.flatMap(entry => entry.seq === seq ? [...entry.files] : []))
  }

  knows(session: Session, seq: number): boolean {
    return this.changes.summary(session.id, seq) !== undefined
  }

  /** The turn that `/undo` or `/redo` is about. */
  async next(session: Session, direction: Direction, signal: AbortSignal): Promise<number | undefined> {
    if (direction === 'redo') return this.undone.get(session)?.at(-1)?.seq
    const events = await session.readEvents()
    const latest = new Map<number, number>()
    for (const event of events) if (event.type === 'workspace/changes' as never) latest.set((event.data as { turn: number }).turn, event.seq)
    let blocked: number | undefined
    for (const [, seq] of [...latest].sort(([a], [b]) => b - a)) {
      if ((this.changes.summary(session.id, seq)?.files.length ?? 0) === 0) continue
      // A turn of which nothing can be put back may stay so, and must not hide the turns before it.
      if ((await this.plan(session, seq, 'undo', signal, undefined, events)).some(isReady)) return seq
      // If no turn can be undone, the newest one says why. What is left of one that was undone in part is no news.
      if (!this.isUndone(session, seq)) blocked ??= seq
    }
    return blocked
  }

  /** Why no file may be written for this session now. */
  refusal(agent: Agent | undefined, session: Session): string | undefined {
    if (this.busy.has(session)) return 'Files of this session are being put back already.'
    if (agent === undefined) return 'This session is not open.'
    if (agent.status !== 'idle') return 'Wait until the turn has ended, or stop it.'
    if (this.ctx.get('workingDirectory')?.host(session) !== undefined) return 'This works on this machine only, and the session runs on a remote host.'
    if (this.policy(session)?.mode === 'read-only') return 'This session may only read files. Change its permissions first.'
    return undefined
  }

  /** Without a direction it is about undo for as long as a file can still be put back. */
  async view(agent: Agent | undefined, session: Session, seq: number, signal: AbortSignal, direction?: Direction): Promise<FilesView | undefined> {
    const summary = this.changes.summary(session.id, seq)
    if (summary === undefined) return undefined
    const events = await session.readEvents()
    let undone = direction === 'redo'
    let steps = await this.plan(session, seq, direction ?? 'undo', signal, undefined, events)
    if (direction === undefined && this.isUndone(session, seq) && !steps.some(isReady)) {
      undone = true
      steps = await this.plan(session, seq, 'redo', signal, undefined, events)
    }
    const refused = this.refusal(agent, session)
    const again = repeatOf(events, summary.turn)
    return {
      undone, files: steps.map(({ view }) => view), omitted: summary.total - summary.files.length,
      ...refused === undefined ? {} : { refused }, ...again === undefined ? {} : { again },
    }
  }

  /** Write the files that the user saw and agreed to. Each is checked again first. */
  async run(agent: Agent | undefined, session: Session, seq: number, direction: Direction, chosen: readonly number[], signal: AbortSignal): Promise<Outcome> {
    const refused = this.refusal(agent, session)
    if (refused !== undefined || agent === undefined) throw new RewindError(refused)
    const undone = this.undoneFiles(session, seq)
    if (direction === 'redo' && undone.size === 0) throw new RewindError('This turn is not undone.')
    if (direction === 'undo' && undone.size > 0 && chosen.every(index => undone.has(index))) throw new RewindError('This turn is undone already.')
    const perform = async (): Promise<Outcome> => {
      const outcome: Outcome = { done: [], failed: [], lostExecutable: [] }
      const finished = new Set<number>()
      for (const step of await this.plan(session, seq, direction, signal, new Set(chosen))) {
        const { view, ready } = step
        const reason = view.blocked ?? await this.write(session, ready, signal)
        if (reason === undefined) {
          finished.add(view.index)
          outcome.done.push(view.path)
          if (ready.some(({ move, version }) => move.executable && version === undefined)) outcome.lostExecutable.push(view.path)
        } else {
          outcome.failed.push({ path: view.path, reason })
        }
      }
      this.remember(session, seq, direction, finished)
      if (outcome.done.length > 0) this.tell(agent, direction, outcome.done)
      return outcome
    }
    this.busy.add(session)
    try {
      const maintenance = (agent as Agent & { runMaintenance?: (fn: () => Promise<Outcome>) => Promise<Outcome> }).runMaintenance
      return typeof maintenance === 'function' ? await maintenance.call(agent, perform) : await perform()
    } finally {
      this.busy.delete(session)
    }
  }

  private policy(session: Session) {
    return this.ctx.get('sandboxPolicy')?.resolve({ session })
  }

  private remember(session: Session, seq: number, direction: Direction, finished: ReadonlySet<number>): void {
    if (finished.size === 0) return
    const entries = this.undone.get(session) ?? []
    if (direction === 'undo') {
      this.undone.set(session, [...entries, { seq, files: new Set(finished) }])
      return
    }
    for (const entry of entries) if (entry.seq === seq) for (const index of finished) entry.files.delete(index)
    this.undone.set(session, entries.filter(({ files }) => files.size > 0))
  }

  /** The model believes that its changes are there. It hears of it with the next message, and this starts no turn. */
  private tell(agent: Agent, direction: Direction, paths: readonly string[]): void {
    const names = paths.slice(0, 50).map(path => JSON.stringify(path)).join(', ') + (paths.length > 50 ? ` and ${paths.length - 50} more` : '')
    const text = direction === 'undo'
      ? `The user undid changes to files that were made during an earlier turn. These are again as they were before it: ${names}. Do not make the changes again unless the user asks for it. Read a file again before you rely on its content.`
      : `The user restored changes to files that they had undone: ${names}. Read a file again before you rely on its content.`
    agent.inject(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'bundsh-rewind' } as never }))
  }

  private async plan(session: Session, seq: number, direction: Direction, signal: AbortSignal, chosen?: ReadonlySet<number>, events?: readonly SessionEvent[]): Promise<Step[]> {
    const summary = this.changes.summary(session.id, seq)
    if (summary === undefined) throw new RewindError('The files of this turn are not kept any more.')
    const undone = this.undoneFiles(session, seq)
    const root = await this.ctx.fs.resolve(summary.cwd, { signal })
    const steps: Step[] = []
    let created: ReturnType<Rewind['createdBy']> | undefined
    for (const [index, { display }] of summary.files.entries()) {
      if (chosen?.has(index) === false || undone.has(index) !== (direction === 'redo')) continue
      const step: Step = { view: { index, path: display, action: 'restore' }, ready: [] }
      steps.push(step)
      const contents = await this.changes.contents(session.id, seq, index, signal)
      if (contents?.kind !== 'files') {
        step.view.blocked = contents === undefined ? 'its content is not kept any more' : REFUSED[contents.reason]
        continue
      }
      const [from, to] = direction === 'undo' ? [contents.after, contents.before] : [contents.before, contents.after]
      const moves: Move[] = from.path === to.path
        ? [{ path: to.path, from: from.content, to: to.content, executable: to.executable === true }]
        // The new name first: if the second write fails, the content is there twice, and not lost.
        : [{ path: to.path, from: null, to: to.content, executable: to.executable === true }, { path: from.path, from: from.content, to: null, executable: false }]
      step.view.action = moves.length > 1 ? 'rename' : to.content === null ? 'delete' : from.content === null ? 'create' : 'restore'
      for (const move of moves) {
        let checked = await this.check(root, move, signal)
        // Redo deletes only what undo wrote.
        if (typeof checked !== 'string' && direction === 'undo' && move.to === null) {
          created ??= this.createdBy(session, seq, signal, events)
          if (!await (await created)(checked, moves.length > 1)) checked = NOT_SHOWN
        }
        if (typeof checked === 'string') {
          step.view.blocked = checked
          break
        }
        step.ready.push(checked)
      }
    }
    return steps
  }

  /**
   * Tells whether the turn created a file. That the engine lists it as new is not enough: its record leaves out what Git
   * ignores, so a file also looks new when it was there and only the rules changed. Whatever is not certain is a no,
   * because the file would be gone for good.
   */
  private async createdBy(session: Session, seq: number, signal: AbortSignal, cachedEvents?: readonly SessionEvent[]): Promise<(ready: Ready, renamed: boolean) => Promise<boolean>> {
    const turn = this.changes.summary(session.id, seq)?.turn
    const events = cachedEvents ?? await session.readEvents()
    const start = events.findIndex(event => event.type === 'turn/start' && event.data.turn === turn)
    const startedAt = events[start]?.time ?? Number.POSITIVE_INFINITY
    // The write tool notes when there was no file before.
    const recorded = new Set<unknown>()
    for (const event of start < 0 ? [] : events.slice(start + 1)) {
      if (event.type === 'turn/end') break
      const meta = event.type === 'tool/result' ? event.data.meta as { operation?: unknown; path?: unknown } | null | undefined : undefined
      if (meta?.operation === 'create') recorded.add(meta.path)
    }
    const revealed = await this.mayReveal(session, seq, signal)
    return async ({ target }, renamed) => {
      const path = this.ctx.fs.processPath(target)
      const born = (await lstat(path).catch(() => undefined))?.birthtimeMs
      // Zero is a file system that does not know. Clocks of file systems only round down, so a file is never older than it says.
      const known = born !== undefined && born > 0
      // A file that another one replaced is as young as that one, so its age shows nothing once Git may have ignored it before.
      if (recorded.has(path)) return !known || born >= startedAt
      return !revealed && (renamed || known && born >= startedAt)
    }
  }

  /** Whether Git may ignore less after the turn than before, so that files which were there look new. */
  private async mayReveal(session: Session, seq: number, signal: AbortSignal): Promise<boolean> {
    const summary = this.changes.summary(session.id, seq)
    // A file with rules may be among those that are not listed.
    if (summary === undefined || summary.total > summary.files.length) return true
    for (const [index, { path }] of summary.files.entries()) {
      const contents = /(?:^|[\\/])\.gitignore$/u.test(path) ? await this.changes.contents(session.id, seq, index, signal) : undefined
      if (contents === undefined) continue
      if (contents.kind !== 'files' || contents.before.path !== contents.after.path || !onlyIgnoresMore(contents.before.content, contents.after.content)) return true
    }
    return false
  }

  /** The file as it may be written, or why it may not. */
  private async check(root: FsTarget, move: Move, signal: AbortSignal): Promise<Ready | string> {
    const { fs } = this.ctx
    const { path, from, to } = move
    if (from !== null && to !== null && same(from, to)) return 'only its permissions changed'
    try {
      const entry = await fs.lstat(path, {}, signal)
      if (entry !== undefined && entry.type !== 'file') return entry.type === 'symlink' ? 'it is a link now' : 'it is not a file any more'
      // Without links, so a folder that became a link to somewhere else does not count as inside.
      const target = await fs.resolve(path, { signal })
      if (!fs.contains(root, target)) return 'it is outside the folder of the session'
      const info = await fs.stat(target, signal)
      if (info === undefined) return from === null ? { target, version: undefined, move } : 'it was deleted since'
      if (from === null) return 'there is a file with this name now'
      if (info.size !== undefined && info.size !== from.byteLength) return 'it changed since'
      // `version` is from before the read, so a change in between makes the write fail.
      if (!same(await fs.readBytes(target, signal, from.byteLength), from)) return 'it changed since'
      return { target, version: info.version, move }
    } catch (error) {
      signal.throwIfAborted()
      return reasonOf(error)
    }
  }

  private async write(session: Session, ready: readonly Ready[], signal: AbortSignal): Promise<string | undefined> {
    const { fs } = this.ctx
    const policy = this.policy(session)
    if (fs.sandboxMode !== undefined && policy === undefined) return 'the sandbox has no policy for this session'
    // `fs/observed` is not sent: the model has not seen the new content, so it must read the file again before an edit.
    for (const [position, { target, version, move }] of ready.entries()) {
      try {
        // The engine does not record permissions, and a deleted file may have held a key. So only the user can read one that comes back.
        if (move.to !== null) await fs.writeBytes(target, move.to, { createMode: 0o600, expected: version === undefined ? { kind: 'createIfAbsent' } : { kind: 'replaceIfVersion', version } }, signal, policy)
        else if (version !== undefined) await fs.deleteFile(target, { version }, signal, policy)
      } catch (error) {
        return position === 0 ? reasonOf(error) : `it is there under both names, because ${reasonOf(error)}`
      }
    }
    return undefined
  }
}

/** Every rule is still there, in the same order, and none of the new ones makes an exception. */
export function onlyIgnoresMore(before: Uint8Array | null, after: Uint8Array | null): boolean {
  const lines = (content: Uint8Array | null): string[] => Buffer.from(content ?? []).toString().split(/\r?\n/u).filter(line => line !== '' && !line.startsWith('#'))
  const old = lines(before)
  let kept = 0
  for (const line of lines(after)) {
    if (line === old[kept]) kept += 1
    else if (line.startsWith('!')) return false
  }
  return kept === old.length
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return 'it could not be written'
  const { code } = error as FsError
  if (code === 'FS_STALE_VERSION' || code === 'FS_ALREADY_EXISTS' || code === 'FS_TOO_LARGE') return 'it changed since'
  if (code === 'FS_SANDBOX_DENIED') return 'the permissions of this session do not allow it'
  if (code === 'FS_PERMISSION_DENIED') return 'your system does not allow it'
  if (code === 'FS_ABORTED') return 'it was stopped'
  return error.message
}

/** Events after a turn that belong to no other one. A session can be forked after any of them. */
const startsSomething = ({ type }: SessionEvent): boolean => type === 'turn/start' || type === 'step/start' || type === 'user/message' || type === 'agent/inbox/spliced' as never

/** Where to fork so that `turn` did not happen yet, and what the user had written for it. */
export function repeatOf(events: readonly SessionEvent[], turn: number): FilesView['again'] {
  const start = events.findIndex(event => event.type === 'turn/start' && event.data.turn === turn)
  if (start < 0) return undefined
  const end = events.findIndex((event, index) => index > start && event.type === 'turn/end')
  const said = events.slice(start, end < 0 ? undefined : end).flatMap(event => event.type === 'user/message' && event.data.source.kind === 'user' ? [event.data.content] : [])
  const prompt = said.map(content => content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')).filter(text => text.trim() !== '').join('\n\n')
  if (prompt === '') return undefined
  const previous = events.findLastIndex((event, index) => index < start && event.type === 'turn/end')
  let cut = previous
  while (cut + 1 < start && !startsSomething(events[cut + 1] as SessionEvent)) cut += 1
  const last = events[cut]
  return last === undefined ? undefined : { atSeq: last.seq, prompt, attachments: said.some(content => content.some(block => block.type !== 'text')) }
}
