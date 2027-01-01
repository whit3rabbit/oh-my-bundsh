import type { SidebarSessionSummary } from '../../shared/context-types.ts'
import { rootKey } from './write-target.ts'

/**
 * Which sessions work in which worktree: the most useful one first, so a running one, then the one used last.
 * @param paths - the worktrees. One can be inside another, such as `.agents/worktrees/x`, and the innermost counts.
 * @param hidden - sessions to leave out, such as archived ones.
 */
export function sessionsByWorktree(
  sessions: readonly SidebarSessionSummary[],
  paths: readonly string[],
  hidden: ReadonlySet<string>,
): Map<string, SidebarSessionSummary[]> {
  const roots = paths.map(path => ({ path, key: rootKey(path) })).sort((a, b) => b.key.length - a.key.length)
  const found = new Map<string, SidebarSessionSummary[]>()
  for (const session of sessions) {
    const folder = session.projectionValues?.workingDirectory ?? session.cwd
    if (folder === undefined || session.blank === true || session.origin === 'side' || hidden.has(session.id))
      continue
    const key = rootKey(folder)
    const root = roots.find(entry => key === entry.key || key.startsWith(`${entry.key}/`))
    if (root !== undefined)
      found.set(root.path, [...found.get(root.path) ?? [], session])
  }
  const rank = (session: SidebarSessionSummary): number => (session.origin === 'subagent' ? 0 : 2) + (session.running === true ? 1 : 0)
  for (const list of found.values()) list.sort((a, b) => rank(b) - rank(a) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  return found
}
