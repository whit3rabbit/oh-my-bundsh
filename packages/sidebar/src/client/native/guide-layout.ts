/** The order of the links on the start page. */

/** One card the layout reasons about. */
export interface GuideLayoutEntry {
  readonly key: string
}

/**
 * Sort entries by the stored order. Keys absent from the order follow in their
 * registration order; keys in the order that no longer exist do not matter.
 */
export function orderGuideEntries<T extends GuideLayoutEntry>(
  entries: readonly T[],
  order: readonly string[],
): T[] {
  const rank = new Map<string, number>()
  for (const [index, key] of order.entries()) {
    if (!rank.has(key))
      rank.set(key, index)
  }
  return entries
    .map((entry, index) => ({
      entry,
      index,
      rank: rank.get(entry.key),
    }))
    .sort((left, right) => {
      if (left.rank !== undefined && right.rank !== undefined) {
        return left.rank - right.rank || left.index - right.index
      }
      if (left.rank !== undefined)
        return -1
      if (right.rank !== undefined)
        return 1
      return left.index - right.index
    })
    .map(item => item.entry)
}

/**
 * Move one key one place in an explicit order. The move is a pure function of
 * the order it is given, so the reorder dialog builds it from the CURRENT
 * local order (not a render-time snapshot) — two presses inside one render
 * must accumulate instead of computing the same next array twice (#1339).
 * @param keys - the full order the move starts from.
 * @param key - the card to move.
 * @param delta - -1 for one place up, 1 for one place down.
 * @returns the next order, or null when the key is absent or the move leaves
 *   the list.
 */
export function moveGuideEntry(
  keys: readonly string[],
  key: string,
  delta: -1 | 1,
): string[] | null {
  const at = keys.indexOf(key)
  const to = at + delta
  if (at < 0 || to < 0 || to >= keys.length)
    return null
  const next = [...keys]
  const [moved] = next.splice(at, 1)
  if (moved === undefined)
    return null
  next.splice(to, 0, moved)
  return next
}
