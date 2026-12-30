import type { SessionScope } from '../shell/api.ts'
import type { SidebarDiffRef } from '../shell/state.ts'
import type { DiffFile, DiffRow, FoldSegment, ParsedDiff } from './rows.ts'
/**
 * The ONE loader behind every git diff surface: the changes tab's inline
 * preview pane (`changes/diff-pane.tsx`) and the dedicated diff tab
 * (`diff-tab.tsx`) used to carry byte-identical copies of three behaviors —
 * the staged-side fallback (an empty requested side retries the other one),
 * the untracked full-addition fallback (`git diff` never lists an untracked
 * file, so its content is read through the media route), and the per-file
 * fold-content cache the on-demand hunk expansion shares between sibling
 * folds. They live here once so a fix in one surface cannot miss the other.
 *
 * The hook is inert (`loading:false`, no fetch) for a `null` ref, which is
 * how the preview pane hosts non-git (session-op) targets.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { resolveSidebarPath } from '../explorer/paths.ts'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { diffRootOf } from '../shell/state.ts'
import { displayPath, foldRowsFromContents, parseUnifiedDiff, turnDiffFile } from './rows.ts'

/** The loaded state of one git diff target. */
export interface GitDiffTarget {
  /** A fetch is in flight (true only while nothing has loaded yet, or after a refresh drops the data). */
  loading: boolean
  error: string | null
  /** The changed files, parsed once for every reader. Null until loaded; no files = no text change. */
  parsed: ParsedDiff | null
  /** Untracked-file content rendered as a full addition (undefined otherwise). */
  untracked: string | undefined
  /** The side that is shown, which is the other one if the requested side has no changes. Null until loaded. */
  staged: boolean | null
  /** Re-read the diff (and drop the fold cache) with the next tick. */
  refresh: () => void
  /** Like `refresh`, but the old diff stays in place until the new one is there, so the reader keeps the position. */
  reload: () => void
  /** A `reload` is under way. */
  reloading: boolean
  /** The diff whose hunks can be staged (or unstaged) one by one, or undefined where they cannot. */
  hunks: { staged: boolean, version: string } | undefined
  /** The on-demand fold loader `DiffFiles` forwards to its rows (undefined without a ref). */
  resolveFold: ((file: DiffFile, segment: FoldSegment) => Promise<readonly DiffRow[]>) | undefined
}

/**
 * Load one git diff target (worktree change or commit patch) and expose its
 * on-demand fold expansion. `ref === null` keeps every value inert.
 */
export function useGitDiffTarget(ref: SidebarDiffRef | null, scope: SessionScope): GitDiffTarget {
  const [tick, setTick] = useState(0)
  const [loading, setLoading] = useState(ref !== null)
  const [error, setError] = useState<string | null>(null)
  const [parsed, setParsed] = useState<ParsedDiff | null>(null)
  const [hunks, setHunks] = useState<GitDiffTarget['hunks']>(undefined)
  const [reloading, setReloading] = useState(false)
  const quiet = useRef(false)
  const [untracked, setUntracked] = useState<string | undefined>(undefined)
  // The staged flag of the side ACTUALLY rendered: when the requested side's
  // diff came back empty the load falls back to the other side, and the fold
  // expansion must read that side's revisions (else the sliced line numbers
  // land on the wrong contents).
  const [effectiveStaged, setEffectiveStaged] = useState<boolean | null>(null)

  // Granular scope fields: only these three gate the target (this hook also
  // accepts a caller-assembled scope).
  const sessionId = scope.sessionId
  const cwd = scope.cwd
  const repoRoot = ref === null || ref.kind === 'turn'
    ? undefined
    : ref.repoRoot
  const gitScope = useMemo<SessionScope>(
    () => ({
      sessionId,
      cwd,
      ...(repoRoot !== undefined
        ? { repoRoot }
        : {}),
    }),
    [sessionId, cwd, repoRoot],
  )

  useEffect(() => {
    if (ref === null)
      return
    let cancelled = false
    const paneScope: SessionScope = {
      sessionId,
      cwd,
      ...(repoRoot !== undefined
        ? { repoRoot }
        : {}),
    }
    const clear = (): void => {
      setError(null)
      setParsed(null)
      setUntracked(undefined)
      setEffectiveStaged(null)
      setHunks(undefined)
    }
    // A reload stays on the side that the reader is looking at.
    const side = quiet.current ? effectiveStaged : null
    if (quiet.current) {
      setReloading(true)
    }
    else {
      setLoading(true)
      // The target may have changed in the middle of a reload, whose end then never comes.
      setReloading(false)
      clear()
    }
    quiet.current = false
    const loadUntracked = async (file: SidebarDiffRef & { path: string }): Promise<void> => {
      const text = await api.fsRead(paneScope, resolveSidebarPath(diffRootOf(file, cwd), file.path))
      if (cancelled)
        return
      setParsed({ files: [] })
      if (text.kind === 'text')
        setUntracked(text.content)
    }
    const load = async (): Promise<void> => {
      try {
        if (ref.kind === 'commit') {
          const result = await api.gitCommitDiff(paneScope, ref.hashFull, ref.worktree)
          if (!cancelled)
            setParsed(parseUnifiedDiff(result.diff))
          return
        }
        if (ref.kind === 'turn') {
          const diff = await api.turnDiff(paneScope, ref.seq, ref.index)
          if (diff.kind === 'oversized')
            throw new Error(t('diffTooLarge'))
          if (!cancelled)
            setParsed({ files: diff.kind === 'text' && diff.hunks.length === 0 ? [] : [turnDiffFile(diff)] })
          return
        }
        if (ref.kind === 'branch') {
          if (ref.untracked === true) {
            await loadUntracked(ref)
            return
          }
          const result = await api.gitBranchDiff(paneScope, {
            mergeBase: ref.mergeBase,
            path: ref.path,
            ...(ref.oldPath === undefined ? {} : { oldPath: ref.oldPath }),
          }, ref.worktree)
          if (!cancelled)
            setParsed(parseUnifiedDiff(result.diff))
          return
        }
        let staged = side ?? ref.staged
        let result = await api.gitDiff(paneScope, ref.path, staged, ref.worktree)
        if (result.diff === '') {
          // The requested side is empty — try the OTHER side once (the change
          // may have moved sides after the preview target was minted).
          const other = await api.gitDiff(paneScope, ref.path, !staged, ref.worktree)
          if (other.diff !== '') {
            result = other
            staged = !staged
          }
        }
        if (cancelled)
          return
        // After a reload, the state is still that of the old diff.
        setError(null)
        setUntracked(undefined)
        setEffectiveStaged(staged)
        setHunks(result.version === undefined ? undefined : { staged, version: result.version })
        if (result.diff !== '') {
          setParsed(parseUnifiedDiff(result.diff))
          return
        }
        // Empty diff: an untracked file (git diff never lists it) falls back
        // to a full-file addition from its content. A child-repo path is
        // relative to ref.repoRoot, not the session cwd or the linked-worktree
        // root, so the read resolves against whichever the ref carries.
        if (ref.untracked === true && !ref.staged) {
          await loadUntracked(ref)
          return
        }
        if (!cancelled)
          setParsed({ files: [] })
      }
      catch (reason) {
        if (!cancelled) {
          clear()
          setError(reason instanceof Error
            ? reason.message
            : String(reason))
        }
      }
      finally {
        if (!cancelled) {
          setLoading(false)
          setReloading(false)
        }
      }
    }
    void load()
    return () => { cancelled = true }
  }, [ref, sessionId, cwd, repoRoot, tick])

  // ── On-demand git fold expansion: a fold's hidden rows come from both
  //    sides' full contents (git.show / fsRead), fetched ONCE per file so
  //    sibling folds share the request, then sliced by each fold's line
  //    ranges. The cache dies with the target or a refresh tick. ────────────
  const foldContents = useRef(new Map<string, Promise<{ old: string, new: string }>>())
  useEffect(() => { foldContents.current = new Map() }, [ref, tick])
  const resolveFold = useMemo(() => {
    if (ref === null)
      return undefined
    const sidesOf = (file: DiffFile): Promise<{ old: string, new: string }> => {
      // Both sides empty cannot cover a non-empty fold — treat it as a failed
      // fetch so the fold degrades to the unavailable marker instead of
      // silently expanding to nothing (the symptom of a bad rev or path
      // reading null on both sides).
      const ofSides = (oldContent: string | null, newContent: string | null): { old: string, new: string } => {
        if ((oldContent ?? '') === '' && (newContent ?? '') === '')
          throw new Error('no content on either side')
        return { old: oldContent ?? '', new: newContent ?? '' }
      }
      const fetchSides = async (): Promise<{ old: string, new: string }> => {
        if (ref.kind === 'commit') {
          // The patch's -m --first-parent shape: old side from the parent,
          // new side from the commit (a root commit's parent read fails → '').
          const [oldSide, newSide] = await Promise.all([
            file.oldPath === '/dev/null'
              ? Promise.resolve({ content: null })
              : api.gitShow(gitScope, `${ref.hashFull}^`, displayPath(file.oldPath), ref.worktree),
            file.newPath === '/dev/null'
              ? Promise.resolve({ content: null })
              : api.gitShow(gitScope, ref.hashFull, displayPath(file.newPath), ref.worktree),
          ])
          return ofSides(oldSide.content, newSide.content)
        }
        if (ref.kind === 'turn') {
          const { before, after } = await api.turnContents(gitScope, ref.seq, ref.index)
          return ofSides(before, after)
        }
        // Worktree change: staged is HEAD vs index, unstaged is index vs
        // worktree (the worktree side reads the live file).
        const staged = ref.kind === 'worktree' && (effectiveStaged ?? ref.staged)
        if (staged) {
          const [oldSide, newSide] = await Promise.all([
            file.oldPath === '/dev/null'
              ? Promise.resolve({ content: null })
              : api.gitShow(gitScope, 'HEAD', displayPath(file.oldPath), ref.worktree),
            file.newPath === '/dev/null'
              ? Promise.resolve({ content: null })
              : api.gitShow(gitScope, ':0', displayPath(file.newPath), ref.worktree),
          ])
          return ofSides(oldSide.content, newSide.content)
        }
        const [oldSide, worktree] = await Promise.all([
          file.oldPath === '/dev/null'
            ? Promise.resolve({ content: null })
            : api.gitShow(gitScope, ref.kind === 'branch' ? ref.mergeBase : ':0', displayPath(file.oldPath), ref.worktree),
          api.fsRead(gitScope, resolveSidebarPath(diffRootOf(ref, cwd), displayPath(file.newPath))).catch(() => null),
        ])
        return ofSides(oldSide.content, worktree !== null && worktree.kind === 'text'
          ? worktree.content
          : null)
      }
      const path = displayPath(file.newPath === '/dev/null'
        ? file.oldPath
        : file.newPath)
      let promise = foldContents.current.get(path)
      if (promise === undefined) {
        promise = fetchSides()
        foldContents.current.set(path, promise)
      }
      return promise
    }
    return (file: DiffFile, segment: FoldSegment): Promise<readonly DiffRow[]> =>
      sidesOf(file).then(sides => foldRowsFromContents(segment, sides.old, sides.new))
  }, [ref, gitScope, effectiveStaged, cwd])

  const refresh = useCallback((): void => { setTick(value => value + 1) }, [])
  const reload = useCallback((): void => {
    quiet.current = true
    setTick(value => value + 1)
  }, [])

  return {
    loading,
    error,
    parsed,
    untracked,
    staged: effectiveStaged,
    refresh,
    reload,
    reloading,
    hunks,
    resolveFold,
  }
}
