import type { PendingReference } from '../sidechat/conversation-draft.ts'
import type { SessionScope } from '../shell/api.ts'
import type { SidebarDiffRef } from '../shell/state.ts'
import type { DiffRow } from './rows.ts'
/**
 * Comments on lines of a diff, collected until the user puts them into the
 * message. They live in this page only: a reload drops them, and nothing is
 * sent or written to disk.
 *
 * They belong to the session and not to a diff view, because a view is rebuilt
 * whenever its file changes, and the agent may be changing it while the user
 * types. For the same reason a comment keeps a copy of its lines.
 */
import { useSyncExternalStore } from 'react'
import { relativeTo, resolveSidebarPath } from '../explorer/paths.ts'
import { diffRootOf } from '../shell/state.ts'

/** Where the lines of one rendered diff come from. */
export interface DiffCommentSource {
  /** As the model should read it: relative to the session's folder where possible. */
  path: string
  /** Short hash of the commit, when the diff is not of the current files. */
  commit?: string
  /** False when the rows count from the start of an edited passage: their numbers would point at other lines of the file. */
  numbered: boolean
}

export interface DiffComment extends DiffCommentSource {
  id: number
  rows: readonly DiffRow[]
  text: string
}

/** The source of a path in a Git diff, which counts from the repository and not from the session's folder. */
export function gitCommentSource(ref: SidebarDiffRef, scope: SessionScope, path: string): DiffCommentSource {
  const absolute = resolveSidebarPath(diffRootOf(ref, scope.cwd), path)
  return {
    path: scope.cwd === undefined
      ? absolute
      : relativeTo(scope.cwd, absolute),
    ...(ref.kind === 'commit'
      ? { commit: ref.hash }
      : {}),
    numbered: true,
  }
}

/** Enough to find the place again. The model can read the file for the rest. */
const MAX_QUOTED_ROWS = 40
const MAX_QUOTED_CHARS = 500

const EMPTY: readonly DiffComment[] = []
const bySession = new Map<string, readonly DiffComment[]>()
const listeners = new Set<() => void>()
let nextId = 1

function write(sessionId: string, comments: readonly DiffComment[]): void {
  if (comments.length === 0)
    bySession.delete(sessionId)
  else bySession.set(sessionId, comments)
  for (const listener of listeners) listener()
}

export function commentsOf(sessionId: string): readonly DiffComment[] {
  return bySession.get(sessionId) ?? EMPTY
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useDiffComments(sessionId: string): readonly DiffComment[] {
  return useSyncExternalStore(subscribe, () => commentsOf(sessionId))
}

/** Start an empty comment on these rows. Returns its id, by which its rows and text can change. */
export function addComment(sessionId: string, source: DiffCommentSource, rows: readonly DiffRow[]): number {
  const id = nextId++
  write(sessionId, [...commentsOf(sessionId), { ...source, id, rows, text: '' }])
  return id
}

/** Returns false when the comment is gone. */
export function updateComment(sessionId: string, id: number, change: Partial<Pick<DiffComment, 'rows' | 'text'>>): boolean {
  const comments = commentsOf(sessionId)
  if (!comments.some(comment => comment.id === id))
    return false
  write(sessionId, comments.map(comment => comment.id === id
    ? { ...comment, ...change }
    : comment))
  return true
}

export function removeComments(sessionId: string, ids: readonly number[]): void {
  write(sessionId, commentsOf(sessionId).filter(comment => !ids.includes(comment.id)))
}

function span(numbers: readonly number[]): string {
  const first = numbers[0]!
  const last = numbers.at(-1)!
  return first === last
    ? String(first)
    : `${first}-${last}`
}

/** `12-14`, or `-12` for lines that are gone. Empty when the numbers are not those of the file. */
export function linesOf({ rows, numbered }: Pick<DiffComment, 'rows' | 'numbered'>): string {
  if (!numbered)
    return ''
  const now = rows.flatMap(row => row.newLine ?? [])
  if (now.length > 0)
    return span(now)
  const before = rows.flatMap(row => row.oldLine ?? [])
  return before.length > 0
    ? `-${span(before)}`
    : ''
}

/** Written for the model, so it stays English. */
function placeOf(comment: DiffComment): string {
  const lines = linesOf(comment)
  const where = lines === ''
    ? ''
    : lines.startsWith('-')
      ? `, removed line ${lines.slice(1)}`
      : `, line ${lines}`
  return `${comment.path}${where}${comment.commit === undefined ? '' : `, in commit ${comment.commit}`}`
}

function quoteOf(rows: readonly DiffRow[]): string {
  const quoted = rows.slice(0, MAX_QUOTED_ROWS).map((row) => {
    const sign = row.oldLine === undefined
      ? '+'
      : row.newLine === undefined
        ? '-'
        : ' '
    return `${sign}${row.text.length > MAX_QUOTED_CHARS
      ? `${row.text.slice(0, MAX_QUOTED_CHARS)}…`
      : row.text}`
  })
  if (rows.length > MAX_QUOTED_ROWS)
    quoted.push('…')
  const body = quoted.join('\n')
  // Longer than any run of backticks inside, or a quoted line could end the block and be read as the user's words.
  const longest = (body.match(/`+/g) ?? []).reduce((most, run) => Math.max(most, run.length), 2)
  const fence = '`'.repeat(longest + 1)
  return `${fence}diff\n${body}\n${fence}`
}

/** What goes into the message for these comments, as one reference. */
export function buildCommentsInsert(comments: readonly DiffComment[], label: string): PendingReference {
  const parts = comments.map(comment => `${placeOf(comment)}:\n${quoteOf(comment.rows)}\n${comment.text.trim()}`)
  return { label, text: `Comments on the diff:\n\n${parts.join('\n\n')}` }
}
