import type { KeyboardEvent, ReactElement, ReactNode } from 'react'
import type { CodeToken, TokenType } from './highlight.ts'
import type { DiffCommentSource } from './diff-comments.ts'
import type { HunkBar } from './hunk-actions.tsx'
import type { DiffRow, DiffSegment, FoldSegment, InlineDiff } from './rows.ts'
/**
 * The one diff renderer every file-change surface shares (the changes tab's
 * inline preview pane and the diff tab): fold-capable hunk rows with old/new
 * line gutters, rewrite (mod) tinting with intra-line character highlights,
 * lightweight syntax coloring, and long-line folding. Presentational — the
 * segments arrive precomputed (session ops via buildDiffSegments, git diffs
 * via unifiedSegments) so both producers render identically; the one
 * exception is git gap folds, whose rows git never emitted and a caller
 * supplies on demand through resolveFold (first click fetches, then they
 * toggle like any fold).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../locales/index.ts'
import { ActionButton, Tip } from '../ui/index.ts'
import { addComment, updateComment } from './diff-comments.ts'
import css from './diff.module.css'
import { hasBlockComment, isColored, scanLine } from './highlight.ts'
import { coalesceInline, diffInline, hasTwoSides, MIN_FOLD, splitRows } from './rows.ts'

/** Long diff lines fold to one ellipsized row; the threshold is the char count. */
const FOLD_THRESHOLD = 120

/** Rendered hunk rows per file capped at this count; expand reveals the rest. */
const MAX_ROWS = 600

/**
 * A single row longer than this renders a bounded preview instead of its full
 * text. The shared tokenizer is linear now, but a multi-MB minified line still
 * costs the browser >100ms to lay out even when folded, and nobody can read it
 * in the pane. Folded rows show {@link FOLDED_PREVIEW_CHARS}; expanding one
 * shows {@link MAX_RENDERED_LINE_CHARS}. The full line stays available in the
 * content tab / source file.
 */
const MAX_RENDERED_LINE_CHARS = 20_000
const FOLDED_PREVIEW_CHARS = 2_000

/** Token class -> CSS color class ('' inherits the row's diff color). */
const TOKEN_CLASS: Readonly<Record<TokenType, string>> = {
  plain: '',
  comment: css.tokComment ?? '',
  string: css.tokString ?? '',
  keyword: css.tokKeyword ?? '',
  number: css.tokNumber ?? '',
  type: css.tokType ?? '',
  function: css.tokFunction ?? '',
  macro: css.tokMacro ?? '',
}

/** One token span's class list: its color class, plus the change tint. */
function tokenSpanClass(type: TokenType, changed: boolean): string {
  const color = TOKEN_CLASS[type]
  return changed
    ? `${color} ${css.inlineChange}`
    : color
}

/** Render scanned tokens as colored nodes; uncolored runs stay text. */
function tokensToNodes(tokens: readonly CodeToken[], changed = false, keyOffset = 0): ReactNode[] {
  const nodes: ReactNode[] = []
  for (const token of tokens) {
    if (!changed && !isColored(token))
      nodes.push(token.text)
    else nodes.push(<span key={String(keyOffset + nodes.length)} className={tokenSpanClass(token.type, changed)}>{token.text}</span>)
  }
  return nodes
}

/**
 * Intra-line diffs for mod-row pairs, keyed by row identity: each mod-run's
 * first half (old side) pairs with its second half (new side), each pair
 * diffed by common prefix/suffix so both sides highlight the exact changed
 * substring.
 */
function buildInlineMap(segments: readonly DiffSegment[]): Map<DiffRow, InlineDiff> {
  const map = new Map<DiffRow, InlineDiff>()
  for (const segment of segments) {
    if (segment.kind !== 'hunk')
      continue
    const rows = segment.rows
    let i = 0
    while (i < rows.length) {
      if (rows[i]!.kind !== 'mod') { i += 1; continue }
      let j = i
      while (j < rows.length && rows[j]!.kind === 'mod') j += 1
      const block = rows.slice(i, j)
      const half = Math.floor(block.length / 2)
      for (let p = 0; p < half; p += 1) {
        const delRow = block[p]!
        const addRow = block[p + half]!
        const inline = diffInline(delRow.text, addRow.text)
        map.set(delRow, inline)
        map.set(addRow, inline)
      }
      i = j
    }
  }
  return map
}

/**
 * Per-row block-comment entry state for a diff: the old side threads along
 * old-line order and the new side along new-line order (the row order
 * preserves both), so multi-line comments color correctly on each side.
 */
function diffBlockEntries(segments: readonly DiffSegment[], lang: string | undefined): Map<DiffRow, boolean> {
  const entries = new Map<DiffRow, boolean>()
  if (!hasBlockComment(lang))
    return entries
  let oldIn = false
  let newIn = false
  for (const segment of segments) {
    if (segment.kind !== 'hunk')
      continue
    for (const row of segment.rows) {
      const isOld = row.oldLine !== undefined
      const isNew = row.newLine !== undefined
      entries.set(row, isOld ? oldIn : newIn)
      if (isOld)
        oldIn = scanLine(row.text, lang, oldIn).inBlock
      if (isNew)
        newIn = scanLine(row.text, lang, newIn).inBlock
    }
  }
  return entries
}

export interface DiffRowsProps {
  /** Precomputed segments (hunks and folds) for one file's diff. */
  segments: readonly DiffSegment[]
  /** Syntax language id (langOfPath); undefined renders plain text. */
  lang?: string
  /**
   * Fetch a git gap fold's hidden rows on demand (both sides' contents
   *  sliced by the fold's line ranges). Absent folds without `rows` — git's
   *  unemitted gaps without a resolver — stay non-expandable markers.
   */
  resolveFold?: (segment: FoldSegment) => Promise<readonly DiffRow[]>
  /** Offers a comment button on every line. Absent, the diff is only shown. */
  comment?: { sessionId: string, source: DiffCommentSource }
  /** Show the old and the new lines side by side. A file with one side only stays in one column. */
  split?: boolean
  hunkBar?: HunkBar
}

type Side = 'left' | 'right'

/** One file's diff rows: fold chips between hunks, highlighted code rows. */
export function DiffRows({ segments, lang, resolveFold, comment, split: wanted = false, hunkBar }: DiffRowsProps) {
  const split = useMemo(() => wanted && hasTwoSides(segments), [wanted, segments])
  // Long diff lines fold to one ellipsized row; the set holds expanded row keys.
  const [expandedLines, setExpandedLines] = useState<ReadonlySet<string>>(new Set())
  // Hunk-fold segments expanded by index; default collapsed.
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<number>>(new Set())
  // Row-count cap expanded: a huge file renders head rows plus this button.
  const [expandedAll, setExpandedAll] = useState(false)
  // On-demand fold expansion (git gaps): resolved rows per segment index,
  // the loading/failed markers, and an epoch that invalidates in-flight
  // resolves when the segments identity changes.
  const [foldData, setFoldData] = useState<ReadonlyMap<number, readonly DiffRow[]>>(new Map())
  const [foldLoading, setFoldLoading] = useState<ReadonlySet<number>>(new Set())
  const [foldFailed, setFoldFailed] = useState<ReadonlySet<number>>(new Set())
  const foldEpoch = useRef(0)
  // Where the last comment started: Shift and a click on another line of the same rows extends it.
  const lastPick = useRef<{ rows: readonly DiffRow[], index: number, id: number, side: Side | undefined } | null>(null)
  // Reset all folding when the segments identity changes (new target).
  useEffect(() => {
    setExpandedLines(new Set())
    setExpandedFolds(new Set())
    setExpandedAll(false)
    setFoldData(new Map())
    setFoldLoading(new Set())
    setFoldFailed(new Set())
    foldEpoch.current += 1
    lastPick.current = null
  }, [segments])

  const inlineMap = useMemo(() => buildInlineMap(segments), [segments])
  const blockEntries = useMemo(() => diffBlockEntries(segments, lang), [segments, lang])

  const pick = (rows: readonly DiffRow[], index: number, extend: boolean, side: Side | undefined): void => {
    if (comment === undefined)
      return
    const last = lastPick.current
    if (extend && last !== null && last.rows === rows) {
      const range = rows.slice(Math.min(last.index, index), Math.max(last.index, index) + 1).filter(row => row.kind !== 'meta'
        // Within one column, the user sees only that side's lines between the two.
        && (side === undefined || side !== last.side || (side === 'left' ? row.oldLine : row.newLine) !== undefined))
      if (updateComment(comment.sessionId, last.id, { rows: range }))
        return
    }
    lastPick.current = { rows, index, side, id: addComment(comment.sessionId, comment.source, [rows[index]!]) }
  }

  /** One diff row: colored sign + syntax-colored text, long-line fold toggle. With a side, one cell of the split view. */
  const renderDiffRow = (rows: readonly DiffRow[], index: number, segIndex: number, side?: Side): ReactElement => {
    const row = rows[index]!
    const rowKey = `${segIndex}-${String(index)}`
    const number = (line: number | undefined): ReactElement => (
      <span className={css.lineNo}>
        {line !== undefined
          ? String(line)
          : ''}
      </span>
    )
    if (row.kind === 'meta') {
      return (
        <div key={rowKey} className={css.row} data-kind="meta">
          <span className={css.metaText}>{row.text}</span>
        </div>
      )
    }
    const isLong = row.text.length > FOLD_THRESHOLD
    const isFolded = isLong && !expandedLines.has(rowKey)
    const toggleLine = (): void => {
      setExpandedLines((prev) => {
        const next = new Set(prev)
        if (next.has(rowKey))
          next.delete(rowKey)
        else next.add(rowKey)
        return next
      })
    }
    const lineTabStop = isLong && !lineStops.has(side)
    if (lineTabStop)
      lineStops.add(side)
    const blockEntry = blockEntries.get(row) ?? false
    // Over-budget rows skip tokenization and full-text rendering entirely:
    // see MAX_RENDERED_LINE_CHARS. The '…' is the truncation signal both
    // folded (CSS ellipsis beside it) and expanded (no CSS ellipsis) need.
    const overBudget = row.text.length > MAX_RENDERED_LINE_CHARS
    const preview = overBudget
      ? `${row.text.slice(0, isFolded ? FOLDED_PREVIEW_CHARS : MAX_RENDERED_LINE_CHARS)}…`
      : null
    return (
      <div
        key={side ?? rowKey}
        className={css.row}
        data-kind={row.kind}
        data-side={side}
        data-folded={isFolded ? 'true' : undefined}
        onClick={isLong
          ? toggleLine
          : undefined}
        title={isFolded
          ? preview ?? row.text
          : undefined}
      >
        {comment !== undefined && (
          <button
            type="button"
            className={css.commentButton}
            // One stop for the Tab key per file, not one per line: the arrow keys go through the lines.
            tabIndex={segIndex === firstHunk && index === 0 && side !== 'right' ? 0 : -1}
            data-side={side}
            aria-label={`${t('diffCommentAdd')} ${String((side === 'left' ? row.oldLine : row.newLine) ?? row.oldLine ?? '')}`}
            title={t('diffCommentAdd')}
            onClick={(event) => {
              event.stopPropagation()
              pick(rows, index, event.shiftKey, side)
            }}
          >
            +
          </button>
        )}
        {/* What a click on the row does, for the keyboard and screen readers. */}
        {isLong && (
          <button
            type="button"
            className={css.lineButton}
            // One stop for the Tab key per column, like the comment buttons.
            tabIndex={lineTabStop ? 0 : -1}
            data-side={side}
            aria-expanded={!isFolded}
            aria-label={`${t('diffLineWhole')} ${String((side === 'left' ? row.oldLine : row.newLine) ?? row.oldLine ?? '')}`}
            onClick={(event) => {
              event.stopPropagation()
              toggleLine()
            }}
          >
            {isFolded ? '+' : '-'}
          </button>
        )}
        {side !== 'right' && number(row.oldLine)}
        {side !== 'left' && number(row.newLine)}
        <span className={css.sign}>
          {row.kind === 'del'
            ? '-'
            : row.kind === 'add'
              ? '+'
              : row.kind === 'mod'
                ? '~'
                : ' '}
        </span>
        <span className={css.text} data-folded={isFolded ? 'true' : undefined}>
          {preview !== null
            ? preview
            : row.kind === 'mod'
              ? (() => {
                  const inline = inlineMap.get(row)
                  if (inline === undefined)
                    return tokensToNodes(scanLine(row.text, lang, blockEntry).tokens)
                  // Coalesced change runs, each split into syntax tokens with
                  // block-comment state threaded across the runs of this line.
                  const side = coalesceInline(row.oldLine !== undefined
                    ? inline.old
                    : inline.next)
                  const nodes: ReactNode[] = []
                  let state = blockEntry
                  for (const seg of side) {
                    const scan = scanLine(seg.text, lang, state)
                    state = scan.inBlock
                    nodes.push(...tokensToNodes(scan.tokens, seg.changed, nodes.length))
                  }
                  return nodes
                })()
              : tokensToNodes(scanLine(row.text, lang, blockEntry).tokens)}
        </span>
      </div>
    )
  }

  /** All or the first lines of one stretch, in one column or two. */
  const renderRows = (rows: readonly DiffRow[], segIndex: number, limit = Infinity): { nodes: ReactNode[], shown: number } => {
    if (!split) {
      const nodes = rows.slice(0, limit).map((_, index) => renderDiffRow(rows, index, segIndex))
      return { nodes, shown: nodes.length }
    }
    let shown = 0
    const nodes = splitRows(rows).slice(0, limit).map(({ left, right, meta }, at) => {
      if (meta !== undefined) {
        shown += 1
        return renderDiffRow(rows, meta, segIndex)
      }
      shown += left === undefined || right === undefined || left === right
        ? 1
        : 2
      const cell = (index: number | undefined, side: Side): ReactElement => index === undefined
        ? <div key={side} className={css.row} data-kind="none" data-side={side} />
        : renderDiffRow(rows, index, segIndex, side)
      return (
        <div key={`split-${String(at)}`} className={css.pair}>
          {cell(left, 'left')}
          {cell(right, 'right')}
        </div>
      )
    })
    return { nodes, shown }
  }

  const firstHunk = segments.findIndex(segment => segment.kind === 'hunk')
  let renderedRows = 0
  let hunkIndex = -1
  /** The columns whose first long line is rendered: its button is the Tab stop of the column. */
  const lineStops = new Set<Side | undefined>()
  const renderSegment = (segment: DiffSegment, segIndex: number): ReactNode => {
    if (segment.kind === 'hunk') {
      hunkIndex += 1
      const capped = !expandedAll && renderedRows + segment.rows.length > MAX_ROWS
      const { nodes, shown } = renderRows(segment.rows, segIndex, capped
        ? Math.max(MAX_ROWS - renderedRows, 0)
        : Infinity)
      renderedRows += shown
      return (
        <div key={`hunk-${String(segIndex)}`}>
          {/* Only for a hunk that is on the screen as a whole: nobody should discard lines that are cut off. */}
          {!capped && hunkBar?.(hunkIndex)}
          {nodes}
        </div>
      )
    }
    // The on-demand fetch failed: a quiet, non-clickable marker — the
    // expansion promise is gone, so no interaction is promised either. It stays
    // a button, because the one that was pressed has the focus.
    const failed = foldFailed.has(segIndex)
    const resolvedRows = foldData.get(segIndex)
    const expandable = (segment.rows !== undefined || resolvedRows !== undefined || resolveFold !== undefined) && segment.count >= MIN_FOLD
    if (!expandable) {
      // A tiny fold (or a git gap with no rows to reveal): a quiet marker.
      return (
        <div key={`fold-${String(segIndex)}`} className={css.foldRow}>
          <span className={css.foldMarker} title={t('changesContext')}>
            {t('changesFold', { count: segment.count })}
          </span>
        </div>
      )
    }
    const loading = foldLoading.has(segIndex)
    const isExpanded = expandedFolds.has(segIndex)
    const revealed = segment.rows ?? resolvedRows
    return (
      <div
        key={`fold-${String(segIndex)}`}
        className={css.foldRow}
        data-expandable={loading || failed ? undefined : 'true'}
        data-expanded={isExpanded ? 'true' : undefined}
        onClick={loading || failed
          ? undefined
          : () => {
              if (revealed !== undefined) {
                setExpandedFolds((prev) => {
                  const next = new Set(prev)
                  if (next.has(segIndex))
                    next.delete(segIndex)
                  else next.add(segIndex)
                  return next
                })
                return
              }
              // A git gap fold's first click: fetch its rows, then expand.
              if (resolveFold === undefined)
                return
              const epoch = foldEpoch.current
              setFoldLoading(prev => new Set(prev).add(segIndex))
              resolveFold(segment).then(
                (rows) => {
                  if (foldEpoch.current !== epoch)
                    return
                  setFoldData(prev => new Map(prev).set(segIndex, rows))
                  setFoldLoading((prev) => { const next = new Set(prev); next.delete(segIndex); return next })
                  setExpandedFolds(prev => new Set(prev).add(segIndex))
                },
                () => {
                  if (foldEpoch.current !== epoch)
                    return
                  setFoldLoading((prev) => { const next = new Set(prev); next.delete(segIndex); return next })
                  setFoldFailed(prev => new Set(prev).add(segIndex))
                },
              )
            }}
      >
        {/* No handler of its own: its click reaches the row, like one beside it. */}
        <Tip label={t('changesContext')}>
          <button
            type="button"
            className={css.foldMarker}
            aria-expanded={isExpanded}
            aria-disabled={loading || failed ? true : undefined}
          >
            {failed
              ? t('changesFoldUnavailable')
              : loading
                ? t('changesFoldLoading')
                : t(isExpanded ? 'changesFoldHide' : 'changesFold', { count: segment.count })}
          </button>
        </Tip>
        {isExpanded && revealed !== undefined && renderRows(revealed, segIndex).nodes}
      </div>
    )
  }

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>): void => {
    const from = event.target as HTMLButtonElement
    const kind = [css.commentButton, css.lineButton].find(name => name !== undefined && from.classList.contains(name))
    if (kind === undefined)
      return
    const { side } = from.dataset
    if (side !== undefined && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      from.closest(`.${css.pair}`)?.querySelector<HTMLButtonElement>(`.${kind}[data-side="${event.key === 'ArrowLeft' ? 'left' : 'right'}"]`)?.focus()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
      return
    // Up and down stay in the column.
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(`.${kind}`)].filter(button => button.dataset.side === side)
    const at = buttons.indexOf(from)
    if (at === -1)
      return
    event.preventDefault()
    buttons[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus()
  }

  const parts = segments.map(renderSegment)
  const hiddenRows = segments.reduce((sum, s) => sum + (s.kind === 'hunk'
    ? s.rows.length
    : 0), 0) - renderedRows
  return (
    <div className={css.rows} onKeyDown={moveFocus}>
      {parts}
      {hiddenRows > 0 && (
        <ActionButton size="sm" className={css.expand} onClick={() => { setExpandedAll(true) }}>
          {t('diffExpand', { count: hiddenRows })}
        </ActionButton>
      )}
    </div>
  )
}

export interface ReadRowsProps {
  /** The file lines with their real line numbers (parseReadLines output). */
  lines: ReadonlyArray<{ line: number, text: string }>
  /** Syntax language id (langOfPath); undefined renders plain text. */
  lang?: string
}

/** The read view: a line-numbered, syntax-colored slice of a read file. */
export function ReadRows({ lines, lang }: ReadRowsProps) {
  const rows = useMemo(() => {
    let state = false
    return lines.map((line) => {
      const scan = scanLine(line.text, lang, state)
      state = scan.inBlock
      return {
        line: line.line,
        nodes: tokensToNodes(scan.tokens),
      }
    })
  }, [lines, lang])
  return (
    <div className={css.rows}>
      {rows.map(row => (
        <div key={String(row.line)} className={css.row} data-kind="read">
          <span className={css.lineNo}>{String(row.line)}</span>
          <span className={css.text}>{row.nodes}</span>
        </div>
      ))}
    </div>
  )
}
