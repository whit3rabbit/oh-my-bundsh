import type { GitStatusEntry } from '../shell/api.ts'

/** The lines that are not committed, staged or not. New files that Git does not track yet have no count. */
export function lineCounts(entries: readonly GitStatusEntry[]): { added: number, deleted: number } {
  let added = 0
  let deleted = 0
  for (const { staged, unstaged } of entries) {
    for (const side of [staged, unstaged]) {
      if (side !== undefined && 'additions' in side) {
        added += side.additions
        deleted += side.deletions
      }
    }
  }
  return { added, deleted }
}
