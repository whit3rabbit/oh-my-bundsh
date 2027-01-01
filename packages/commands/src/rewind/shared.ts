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

/** The same words are in `client/locales.ts`, for the panel in the language of the user. The replies of the commands stay English. */
const ENGLISH = {
  changedNone: 'No file was changed.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

type Words = (key: keyof typeof ENGLISH, params?: Record<string, string | number>) => string

const inEnglish: Words = (key, params = {}) => ENGLISH[key].replace(/\{(\w+)\}/gu, (_, name: string) => String(params[name]))

/** What was done and what was not, for the user. */
export function describe(verb: 'undo' | 'redo', { done, failed, lostExecutable }: Outcome, tr: Words = inEnglish): string {
  const count = done.length
  const lines = [count === 0 ? tr('changedNone') : tr(verb === 'undo' ? (count === 1 ? 'putBackOne' : 'putBackMany') : (count === 1 ? 'changedOne' : 'changedMany'), { count })]
  if (failed.length > 0) lines.push(tr('leftAlone', { files: failed.map(({ path, reason }) => `${path} (${reason})`).join(', ') }))
  if (lostExecutable.length > 0) lines.push(tr('notExecutable', { files: lostExecutable.join(', ') }))
  return lines.join('\n')
}
