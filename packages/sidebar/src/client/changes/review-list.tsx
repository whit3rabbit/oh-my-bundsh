import type { ReactNode } from 'react'
import type { BranchChanges, ReviewCounts, TurnChanges } from '../../shared/review-types.ts'
import type { GitStatusEntry, GitStatusResult, SessionScope } from '../shell/api.ts'
import type { SidebarDiffRef } from '../shell/state.ts'
import type { ChangeDir, ChangeFile, ChangeNode } from './change-tree.ts'
/**
 * The files that the branch, or the last turn, changed. They are for reading: what stages, discards and commits belongs
 * to the working tree, and its view stays the only place for it.
 */
import { IconChevronRightOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { shortRef } from '../shell/state.ts'
import { usePolling } from '../shell/use-polling.ts'
import { gitToneLabel, Notice, SelectMenu, StatusBadge, Tip } from '../ui/index.ts'
import { BADGE_TONE, IndentGuides, LineCounts, PlusMinus } from './change-row-parts.tsx'
import { buildChangeTree, sumLineCounts } from './change-tree.ts'
import css from './changes.module.css'

export type ReviewView = 'branch' | 'turn'

export interface ReviewListProps {
  view: ReviewView
  sessionId: string
  cwd: string | undefined
  /** The repository, where the folder holds several. */
  repoRoot: string | undefined
  worktree: string | undefined
  /** On screen. Nothing is read otherwise. */
  active: boolean
  /** The working tree as last seen. A new one means that the branch may have changed too. */
  status: GitStatusResult | null
  refresh: number
  fileGlyph: (path: string) => ReactNode
  folderGlyph: (path: string, open: boolean) => ReactNode
  selectedRef: SidebarDiffRef | null
  onPreview: (ref: SidebarDiffRef) => void
}

type Loaded = { view: 'branch', changes: BranchChanges } | { view: 'turn', changes: TurnChanges | null }

/** The engine answers from memory, so asking often costs little. */
const TURN_POLL_MS = 3_000

/** The shape that the tree of the working tree is built from. */
function entryOf(path: string, letter: string, counts: ReviewCounts | undefined): GitStatusEntry {
  return { path, xy: letter === '?' ? '??' : `${letter} `, ...counts === undefined ? {} : { staged: counts } }
}

export function ReviewList(props: ReviewListProps): ReactNode {
  const { view, sessionId, cwd, repoRoot, worktree, active, status, refresh, onPreview } = props
  const [base, setBase] = useState<string | undefined>(undefined)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())

  const requestGenRef = useRef(0)
  const load = useCallback(async (signal: AbortSignal): Promise<void> => {
    const gen = ++requestGenRef.current
    const scope: SessionScope = { sessionId, cwd, ...repoRoot === undefined ? {} : { repoRoot } }
    try {
      const next: Loaded = view === 'branch'
        ? { view, changes: await api.gitBranchChanges(scope, base, worktree, signal) }
        : { view, changes: await api.lastTurn(scope, signal) }
      if (signal.aborted || gen !== requestGenRef.current)
        return
      setError(null)
      // The same answer keeps its identity, so that nothing is drawn again.
      setLoaded(before => JSON.stringify(before) === JSON.stringify(next) ? before : next)
    }
    catch (reason) {
      if (!signal.aborted && gen === requestGenRef.current)
        setError(reason instanceof Error ? reason.message : String(reason))
    }
  }, [view, sessionId, cwd, repoRoot, worktree, base])

  useEffect(() => {
    if (!active)
      return
    const controller = new AbortController()
    void load(controller.signal)
    return () => { controller.abort() }
  }, [active, load, status, refresh])
  usePolling(active && view === 'turn', load, { intervalMs: TURN_POLL_MS, mode: 'self-scheduling' })

  const nodes = useMemo((): ChangeNode[] => {
    if (loaded === null || loaded.changes === null)
      return []
    return buildChangeTree(loaded.view === 'branch'
      ? loaded.changes.files.map(file => entryOf(file.path, file.letter, file.counts))
      : loaded.changes.files.map(file => entryOf(file.path, 'M', file.counts)), 'staged')
  }, [loaded])
  const totals = useMemo(() => sumLineCounts(nodes), [nodes])

  const open = (path: string): void => {
    if (loaded === null || loaded.changes === null)
      return
    if (loaded.view === 'turn') {
      const { seq, turn, cwd: folder, files } = loaded.changes
      const file = files.find(entry => entry.path === path)
      if (file !== undefined)
        onPreview({ kind: 'turn', path, seq, index: file.index, turn, cwd: folder })
      return
    }
    const { base: against, mergeBase, root, files } = loaded.changes
    const file = files.find(entry => entry.path === path)
    if (file === undefined || against === undefined || mergeBase === undefined)
      return
    onPreview({
      kind: 'branch',
      path,
      ...file.oldPath === undefined ? {} : { oldPath: file.oldPath },
      base: against,
      mergeBase,
      untracked: file.letter === '?',
      worktree,
      repoRoot: root,
    })
  }

  const renderFile = (node: ChangeFile, depth: number): ReactNode => (
    <div
      key={node.path}
      className={css.row}
      style={{ paddingLeft: depth * 12 + 8 }}
      data-row={node.path}
      data-selected={props.selectedRef?.kind === view && props.selectedRef.path === node.path ? 'true' : undefined}
    >
      <IndentGuides depth={depth} />
      <Tip row label={view === 'branch' ? `${node.path}\n${gitToneLabel(node.status.tone)}` : node.path}>
        <button type="button" className={css.rowMain} data-path={node.path} onClick={() => { open(node.path) }}>
          <span className={css.rowIcon} aria-hidden="true">{props.fileGlyph(node.path)}</span>
          <span className={css.rowName}>{node.name}</span>
          {/* The engine does not say whether a turn added a file or changed it. */}
          {view === 'branch' && <StatusBadge tone={BADGE_TONE[node.status.tone]} word={gitToneLabel(node.status.tone)}>{node.status.letter}</StatusBadge>}
          <LineCounts counts={node.counts} />
        </button>
      </Tip>
    </div>
  )
  const renderDir = (node: ChangeDir, depth: number): ReactNode => {
    const expanded = !closed.has(node.path)
    return (
      <div key={`dir:${node.path}`}>
        <div className={css.row} style={{ paddingLeft: depth * 12 + 8 }} data-row={node.path}>
          <IndentGuides depth={depth} />
          <Tip row label={node.path}>
            <button
              type="button"
              className={css.dirRow}
              data-dir={node.path}
              aria-expanded={expanded}
              onClick={() => {
                setClosed((before) => {
                  const next = new Set(before)
                  if (!next.delete(node.path))
                    next.add(node.path)
                  return next
                })
              }}
            >
              <span className={css.chevron} data-open={expanded ? 'true' : undefined} aria-hidden="true">
                <IconChevronRightOutlineRegular size={12} />
              </span>
              <span className={css.rowIcon} aria-hidden="true">{props.folderGlyph(node.path, expanded)}</span>
              <span className={css.dirLabel}><span className={css.dirName}>{node.name}</span></span>
            </button>
          </Tip>
        </div>
        {expanded && node.children.map(child => renderNode(child, depth + 1))}
      </div>
    )
  }
  const renderNode = (node: ChangeNode, depth: number): ReactNode => node.kind === 'dir'
    ? renderDir(node, depth)
    : renderFile(node, depth)

  const branch = loaded?.view === 'branch' ? loaded.changes : undefined
  const turn = loaded?.view === 'turn' ? loaded.changes : undefined
  const against = branch?.base === undefined ? undefined : shortRef(branch.base)
  const shown = branch?.files.length ?? turn?.files.length ?? 0
  const empty = turn === null
    ? t('changesTurnEmpty')
    : branch === undefined
      ? undefined
      : against === undefined
        ? t('changesBranchNoBase')
        : branch.mergeBase === undefined
          ? t('changesBranchNoCommon', { base: against })
          : shown === 0 ? t('changesBranchEmpty', { base: against }) : undefined
  return (
    <div data-review={view}>
      <div className={css.reviewHead}>
        {branch?.base !== undefined && (
          <span className={css.reviewAgainst}>
            {t('changesViewAgainst')}
            <SelectMenu
              size="sm"
              className={css.reviewBase}
              ariaLabel={t('changesViewAgainst')}
              title={t('changesBranchHint', { base: against ?? '' })}
              value={branch.base}
              options={branch.bases.map(value => ({ value, label: shortRef(value), title: value }))}
              onChange={setBase}
            />
          </span>
        )}
        {turn !== undefined && turn !== null && <span className={css.reviewAgainst}>{t('changesTurn', { turn: turn.turn })}</span>}
        {totals.files > 0 && <PlusMinus additions={totals.additions} deletions={totals.deletions} note="review" />}
      </div>
      {view === 'turn' && <Notice kind="hint">{t('changesTurnHint')}</Notice>}
      {error !== null && <Notice kind="error" role="alert">{error}</Notice>}
      {loaded === null && error === null && <Notice kind="loading">{t('loading')}</Notice>}
      {empty !== undefined && <Notice kind="empty">{empty}</Notice>}
      {nodes.length > 0 && <div className={css.tree}>{nodes.map(node => renderNode(node, 0))}</div>}
      {(branch?.truncated === true || (turn !== undefined && turn !== null && turn.total > shown)) && (
        <Notice kind="hint">{t('changesTruncated', { count: shown })}</Notice>
      )}
    </div>
  )
}
