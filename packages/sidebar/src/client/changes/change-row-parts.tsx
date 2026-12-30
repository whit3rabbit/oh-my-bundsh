import type { ReactNode } from 'react'
import type { GitLineCounts } from '../shell/api.ts'
import type { GitTone, StatusTone } from '../ui/index.ts'
/** What the rows of every list of changed files have in common. */
import diffCss from '../diff/diff.module.css'
import { t } from '../locales/index.ts'
import css from './changes.module.css'

export const BADGE_TONE: Record<GitTone, StatusTone> = {
  modified: 'modified',
  added: 'added',
  deleted: 'deleted',
  untracked: 'untracked',
  renamed: 'renamed',
  copied: 'renamed',
  conflict: 'conflict',
}

/**
 * The tree's indent guides: one hairline per level ABOVE the row (the group's
 *  own column carries no line), drawn in the same 12px column the old nested
 *  tree used to draw at — 17px for the first level, +12 per level — so a deep
 *  path reads as deep as it did before the SCM rewrite. The lines are absolutely
 *  placed (no part in the flex row's metrics) and span the whole 28px band, so
 *  they stay continuous across every sibling and every hover/selected fill.
 */
export function IndentGuides(props: { depth: number }): ReactNode {
  return (
    <>
      {Array.from({ length: props.depth }, (_, index) => (
        <span
          key={index}
          className={css.guide}
          data-guide=""
          aria-hidden="true"
          style={{ left: (index + 1) * 12 + 5 }}
        />
      ))}
    </>
  )
}

/**
 * The `+N` / `−M` pair, ink and sign included: shared by a file row and its
 *  group header so the two can never drift apart. A zero side is omitted (the
 *  diff pane's own convention), and both numbers stay on the element as
 *  `data-` attributes for the row's tests.
 */
export function PlusMinus(props: { additions: number, deletions: number, note?: string }): ReactNode {
  return (
    <span
      className={css.lineCounts}
      data-lines={props.note ?? 'count'}
      data-added={props.additions}
      data-deleted={props.deletions}
    >
      {props.additions > 0 && (
        <span className={diffCss.statAdd}>
          +
          {props.additions.toLocaleString()}
        </span>
      )}
      {props.deletions > 0 && (
        <span className={diffCss.statDel}>
          −
          {props.deletions.toLocaleString()}
        </span>
      )}
    </span>
  )
}

/**
 * One row's line counts (#131): the numbers for a text change and the binary
 *  mark when git has none for a blob. git never diffs an untracked entry (its
 *  `U` badge already says so), and an entry whose numstat read failed must not
 *  show an invented `+0 −0` — both render nothing.
 */
export function LineCounts(props: { counts?: GitLineCounts }): ReactNode {
  const { counts } = props
  if (counts === undefined)
    return null
  if (!('additions' in counts))
    return <span className={css.lineNote} data-lines="binary">{t('diffBinary')}</span>
  return <PlusMinus additions={counts.additions} deletions={counts.deletions} />
}
