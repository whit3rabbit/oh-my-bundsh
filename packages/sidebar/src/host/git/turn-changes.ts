/**
 * What the last turn changed, from the engine's own record. It compares the files at the start and the end of a turn, so
 * it knows what shell commands changed too. The engine keeps it in memory, for sessions that were used since it started.
 */
import type { Context } from '../../shared/context-types.ts'
import type { TurnChanges, TurnFileDiff } from '../../shared/review-types.ts'
import { SidebarError } from '../wire.ts'

/** The engine's `workspaceChanges`, as far as it is used here. */
interface WorkspaceChanges {
  summary: (session: string, seq: number) => {
    turn: number
    cwd: string
    files: { path: string, display: string, added: number, deleted: number, binary?: true, oversized?: true }[]
    total: number
  } | undefined
  diff: (session: string, seq: number, index: number, signal: AbortSignal) => Promise<TurnFileDiff | undefined>
  /** Older engines do not have it. */
  contents?: (session: string, seq: number, index: number, signal: AbortSignal) => Promise<
    | { kind: 'files', before: { content: Uint8Array | null }, after: { content: Uint8Array | null } }
    | { kind: 'refused' }
    | undefined>
}

const serviceOf = (ctx: Context): WorkspaceChanges | undefined =>
  (ctx as unknown as { get: (name: string) => unknown }).get('workspaceChanges') as WorkspaceChanges | undefined

/** The last turn that changed files, or null when none did since the engine started. */
export function lastTurn(ctx: Context, sessionId: string): TurnChanges | null {
  const service = serviceOf(ctx)
  const events = service === undefined ? undefined : ctx.sessions.get(sessionId)?.snapshotEvents()
  if (service === undefined || events === undefined)
    return null
  const passed = new Set<unknown>()
  for (let at = events.length - 1; at >= 0; at -= 1) {
    const { type, seq, data } = events[at]!
    // Only the latest record of a turn counts. An empty one takes back those before it.
    if (type !== 'workspace/changes' || passed.has(data.turn))
      continue
    passed.add(data.turn)
    const summary = service.summary(sessionId, seq)
    if (summary === undefined || summary.files.length === 0)
      continue
    return {
      seq,
      turn: summary.turn,
      cwd: summary.cwd,
      total: summary.total,
      files: summary.files.map(({ path, display, added, deleted, binary, oversized }, index) => ({
        index,
        path,
        display,
        ...binary ? { counts: { binary } } : oversized ? { oversized } : { counts: { additions: added, deletions: deleted } },
      })),
    }
  }
  return null
}

const gone = (): SidebarError => new SidebarError('not-found', 'the changes of this turn are no longer kept', 404)

export async function turnDiff(ctx: Context, sessionId: string, seq: number, index: number, signal: AbortSignal): Promise<TurnFileDiff> {
  const diff = await serviceOf(ctx)?.diff(sessionId, seq, index, signal)
  if (diff === undefined)
    throw gone()
  return diff.kind === 'text'
    ? { kind: 'text', path: diff.path, before: diff.before, after: diff.after, hunks: diff.hunks }
    : { kind: diff.kind, path: diff.path }
}

/** Both sides of a file as text, to show the lines between two hunks. Null where the engine cannot give them out. */
export async function turnContents(ctx: Context, sessionId: string, seq: number, index: number, signal: AbortSignal): Promise<{ before: string | null, after: string | null }> {
  const contents = await serviceOf(ctx)?.contents?.(sessionId, seq, index, signal)
  if (contents?.kind !== 'files')
    return { before: null, after: null }
  const text = (content: Uint8Array | null): string | null => content === null ? null : new TextDecoder().decode(content)
  return { before: text(contents.before.content), after: text(contents.after.content) }
}
