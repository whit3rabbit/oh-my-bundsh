/** What both halves of the plugin agree on. */

/** It and the other ids that start with `bundsh-rewind` are from when this was a plugin of its own. Stored sessions hold one of them. */
export const REWIND_ROUTE = '/api/bundsh-rewind'

export interface FileView {
  /** Position in the engine's list of the turn. */
  index: number
  path: string
  /** What happens to the file. */
  action: 'restore' | 'create' | 'delete' | 'rename'
  /** Why it is left alone. */
  blocked?: string
}

/** The answer while a turn is only shown. Cheap: no file is read for it. */
export interface TurnView {
  /** Some of its files were put back, and not brought back since. */
  undone: boolean
}

export interface FilesView extends TurnView {
  files: FileView[]
  /** Files the engine did not list, because there were too many. */
  omitted: number
  /** Why nothing can be changed now, such as a turn that is running. */
  refused?: string
  /** Where a new session can start to repeat the turn, and what the user had written. */
  again?: { atSeq: number; prompt: string; attachments: boolean }
}

export interface Outcome {
  done: string[]
  failed: { path: string; reason: string }[]
  /** Files that were executable and are not any more. */
  lostExecutable: string[]
}

export const files = (count: number): string => count === 1 ? '1 file' : `${count} files`

/** What was done and what was not, for the user. */
export function describe(verb: 'undo' | 'redo', { done, failed, lostExecutable }: Outcome): string {
  const lines = [done.length === 0 ? 'No file was changed.' : verb === 'undo' ? `Put back ${files(done.length)}.` : `Changed ${files(done.length)} again.`]
  if (failed.length > 0) lines.push(`Left alone: ${failed.map(({ path, reason }) => `${path} (${reason})`).join(', ')}.`)
  if (lostExecutable.length > 0) lines.push(`Not executable any more: ${lostExecutable.join(', ')}.`)
  return lines.join('\n')
}
