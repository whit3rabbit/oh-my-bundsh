import type { ReactNode } from 'react'
import type { Context, SidebarSessionSummary, SidebarSubagentAddress } from '../../shared/context-types.ts'
import type { GitStatusResult, GitWorktree, SessionScope } from '../shell/api.ts'
import type { SidebarStore } from '../shell/state.ts'
/**
 * Git in the engine's Session panel, below the folder under "Environment": the branch, what is not committed, what is
 * not pushed or not finished, and the repository's worktrees. The panel lays the rows out by their `data-row-part`.
 *
 * "GitHub, GitLab & Gitea" brings a branch row and a changes row of its own, which know more. Ours have the same ids and
 * a higher priority number, so the engine shows ours only while the others are not there.
 */
import {
  IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, IconFilesDiffOutlineRegular, IconFolderOpenOutlineRegular,
  IconGitBranchOutlineRegular, IconWarningTriangleOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { useSessionScope } from '../shell/session-scope.ts'
import { useSessionRoot } from '../shell/use-session-root.ts'
import { Tip, useGitStatus } from '../ui/index.ts'
import { lineCounts } from './line-counts.ts'
import css from './panel-rows.module.css'
import { sessionsByWorktree } from './worktree-sessions.ts'

const SLOT = 'conversation.session.panel.environment.row'
/** As the engine folds its own lists: five rows, and a fold only if it hides two or more. */
const SHOWN = 5

interface RowProps {
  sessionId: string
  useSession: <T>(select: (snapshot: { running: boolean }) => T) => T
  /** Closes the panel where it covers the chat. */
  dismissOverlay: () => void
}

interface ArchiveFace {
  list: { getSnapshot: () => { archivedSessionIds?: readonly string[] }, subscribe: (listener: () => void) => () => void }
}

interface RowView {
  scope: SessionScope
  snapshot: GitStatusResult
  refresh: () => void
  openGit: () => void
}

/** A row that does something, or only says something without `onClick`. */
function Row({ icon, label, hint, trailing, child, onClick, expanded, children }: {
  icon: ReactNode
  /** All that the row says and does, for screen readers. It starts with the visible text. */
  label?: string
  hint?: string
  trailing?: ReactNode
  child?: boolean
  onClick?: () => void
  expanded?: boolean
  children: ReactNode
}): ReactNode {
  const body = (
    <>
      <span data-row-part="icon" aria-hidden="true">{icon}</span>
      {children}
    </>
  )
  return (
    <div data-session-panel-row="" className={child ? css.child : undefined}>
      <Tip label={hint} row>
        {onClick === undefined
          ? <span data-row-part="body" className={css.still} tabIndex={0}>{body}</span>
          : <button type="button" data-row-part="body" aria-label={label} aria-expanded={expanded} onClick={onClick}>{body}</button>}
      </Tip>
      {trailing !== undefined && <span data-row-part="trailing" className={css.trailing} aria-hidden="true">{trailing}</span>}
    </div>
  )
}

export function registerPanelRows(ctx: Context, store: SidebarStore): () => void {
  /** The status that the whole sidebar shares, or undefined while there is nothing to show. */
  function useRow({ sessionId, dismissOverlay }: RowProps): RowView | undefined {
    const session = String(sessionId)
    const enabled = useSyncExternalStore(
      listener => store.subscribe(listener),
      () => ctx.get('betterSidebar')?.isTabEnabled('git') === true,
    )
    const cwd = useSessionRoot(ctx, session, { visible: false })
    const scope = useSessionScope(session, cwd)
    // The label by the message box reads again when the window comes to the front, for all of us.
    const { snapshot, refresh } = useGitStatus(scope, { visible: enabled, poll: false })
    if (!enabled || snapshot === null || !snapshot.isRepo)
      return undefined
    return {
      scope,
      snapshot,
      refresh,
      openGit: () => {
        ctx.get('betterSidebar')?.openTab({ type: 'git' }, { sessionId: session, cwd })
        dismissOverlay()
      },
    }
  }

  function BranchRow(props: RowProps): ReactNode {
    const view = useRow(props)
    if (view === undefined)
      return null
    const { snapshot, openGit } = view
    const branch = snapshot.branch ?? t('gitDetached')
    const kind = snapshot.checkout === 'linked' ? t('worktree') : undefined
    return (
      <Row
        icon={<IconGitBranchOutlineRegular size={16} />}
        label={[branch, ...(kind === undefined ? [] : [kind]), t('panelOpenGit')].join('. ')}
        hint={`${branch}\n${snapshot.root ?? ''}`}
        trailing={kind}
        onClick={openGit}
      >
        <span data-row-part="content">{branch}</span>
      </Row>
    )
  }

  function ChangesRow(props: RowProps): ReactNode {
    const view = useRow(props)
    if (view === undefined)
      return null
    const { snapshot, openGit } = view
    const { added, deleted } = lineCounts(snapshot.entries)
    const count = snapshot.entries.length
    const text = count === 0 ? t('panelNoChanges') : t('panelFiles', { count: `${count.toLocaleString()}${snapshot.truncated ? '+' : ''}` })
    const lines = added + deleted > 0
    return (
      <Row
        icon={<IconFilesDiffOutlineRegular size={16} />}
        label={[text, ...(lines ? [`+${added} -${deleted}`] : []), t('panelOpenGit')].join('. ')}
        hint={t('panelOpenGit')}
        trailing={lines
          ? (
              <>
                <span data-sign="add">{`+${added.toLocaleString()}`}</span>
                <span data-sign="del">{`\u2212${deleted.toLocaleString()}`}</span>
              </>
            )
          : undefined}
        onClick={openGit}
      >
        <span data-row-part="content">{text}</span>
      </Row>
    )
  }

  /** Only while there is something to push, to pull or to finish. */
  function SyncRow(props: RowProps): ReactNode {
    const view = useRow(props)
    if (view === undefined)
      return null
    const { snapshot: { operation, ahead = 0, behind = 0, upstream = '' }, openGit } = view
    if (operation === undefined && ahead + behind === 0)
      return null
    const meaning = operation === undefined ? t('panelSync', { ahead, behind }) : t('gitUnfinished', { operation })
    const text = operation === undefined ? [ahead > 0 && `\u2191${ahead}`, behind > 0 && `\u2193${behind}`, upstream].filter(Boolean).join(' ') : meaning
    return (
      <Row
        icon={operation === undefined ? <span className={css.arrows}>{'\u2191\u2193'}</span> : <IconWarningTriangleOutlineRegular size={16} />}
        label={`${text === meaning ? text : `${text}. ${meaning}`} ${t('panelOpenGit')}`}
        hint={text === meaning ? text : `${meaning}\n${upstream}`}
        onClick={openGit}
      >
        <span data-row-part="content">{text}</span>
      </Row>
    )
  }

  function WorktreesRow(props: RowProps): ReactNode {
    const view = useRow(props)
    const [open, setOpen] = useState(false)
    const [listed, setListed] = useState<{ scope: SessionScope, worktrees: readonly GitWorktree[] } | null>(null)
    const scope = view?.scope
    // When the panel opens and when a run ends, for all rows: the others come and go with "GitHub, GitLab & Gitea", and a
    // child agent's session has no message box with that label.
    const refresh = view?.refresh
    const running = props.useSession(state => state.running)
    useEffect(() => {
      if (!running)
        refresh?.()
    }, [refresh, running])
    if (view === undefined || scope === undefined || view.snapshot.checkout === undefined)
      return null
    const worktrees = listed?.scope === scope ? listed.worktrees : undefined
    return (
      <>
        <Row
          icon={<IconFolderOpenOutlineRegular size={16} />}
          label={open && worktrees !== undefined ? `${t('panelWorktrees')}: ${worktrees.length}` : t('panelWorktrees')}
          hint={t('panelWorktreesHint')}
          trailing={(
            <>
              {open && worktrees?.length.toLocaleString()}
              {open ? <IconChevronDownOutlineRegular size={14} /> : <IconChevronRightOutlineRegular size={14} />}
            </>
          )}
          expanded={open}
          onClick={() => { setOpen(!open) }}
        >
          <span data-row-part="content">{t('panelWorktrees')}</span>
        </Row>
        {open && <Worktrees {...props} view={view} worktrees={worktrees} onList={found => { setListed({ scope, worktrees: found }) }} />}
      </>
    )
  }

  /** Git looks at every worktree for this, so it is asked only while the list is open. */
  function Worktrees({ sessionId, useSession, dismissOverlay, view: { scope, snapshot }, worktrees, onList }: RowProps & {
    view: RowView
    worktrees: readonly GitWorktree[] | undefined
    onList: (worktrees: readonly GitWorktree[]) => void
  }): ReactNode {
    const running = useSession(state => state.running)
    const [focused, setFocused] = useState(0)
    const [failed, setFailed] = useState(false)
    const [all, setAll] = useState(false)
    useEffect(() => {
      const again = (): void => { setFocused(count => count + 1) }
      window.addEventListener('focus', again)
      return () => { window.removeEventListener('focus', again) }
    }, [])
    useEffect(() => {
      const abort = new AbortController()
      api.gitWorktrees(scope, abort.signal).then((found) => {
        if (abort.signal.aborted)
          return
        setFailed(false)
        onList(found)
      }, () => {
        if (!abort.signal.aborted)
          setFailed(true)
      })
      return () => { abort.abort() }
      // `onList` is new on every render. The others say when a worktree may have changed.
    }, [scope, snapshot, running, focused])

    const list = useSyncExternalStore(listener => ctx.sessions.list.subscribe(listener), () => ctx.sessions.list.getSnapshot())
    const archive = (ctx.get('workspaces') as unknown as ArchiveFace | undefined)?.list
    const archived = useSyncExternalStore(
      listener => archive?.subscribe(listener) ?? (() => {}),
      () => archive?.getSnapshot().archivedSessionIds,
    )
    const rows = useMemo(() => {
      const found = sessionsByWorktree(Object.values(list.byId), (worktrees ?? []).map(entry => entry.path), new Set([...archived ?? [], String(sessionId)]))
      return (worktrees ?? []).map(worktree => ({ worktree, sessions: found.get(worktree.path) ?? [] }))
        // The list can be folded, so what somebody works in comes first. The sort keeps the order of the others.
        .sort((a, b) => Number(b.worktree.current) - Number(a.worktree.current) || Number(b.sessions.length > 0) - Number(a.sessions.length > 0))
    }, [list, worktrees, archived, sessionId])

    const workspace = ctx.get('uiWorkspace') as unknown as { openSession?: (target: string | SidebarSubagentAddress) => void } | undefined
    const openSession = (session: SidebarSessionSummary): void => {
      workspace?.openSession?.(session.origin === 'subagent' && session.parentId !== undefined
        ? { parentSessionId: session.parentId, childSessionId: session.id, mode: 'unknown' }
        : session.id)
      dismissOverlay()
    }
    const foldable = rows.length > SHOWN + 1
    return (
      <>
        {(all || !foldable ? rows : rows.slice(0, SHOWN)).map(({ worktree, sessions }) => {
          const branch = worktree.branch || t('gitDetached')
          const [session] = sessions
          const detail = [
            worktree.current ? t('panelHere') : session?.displayTitle,
            // The row above says it for this one.
            worktree.current ? undefined : worktree.changes === 0 ? t('panelNoChanges') : t('panelChanges', { count: worktree.changes.toLocaleString() }),
          ].filter(part => part !== undefined).join(' \u00B7 ')
          return (
            <Row
              key={worktree.path}
              child
              icon={<IconGitBranchOutlineRegular size={16} />}
              label={session === undefined ? undefined : `${branch} ${detail}. ${t('panelOpenSession')}`}
              hint={[branch, worktree.path, ...sessions.map(entry => entry.displayTitle)].join('\n')}
              onClick={session === undefined || worktree.current || workspace?.openSession === undefined ? undefined : () => { openSession(session) }}
            >
              <span data-row-part="lines">
                <span data-row-part="content">{branch}</span>
                {' '}
                <span data-row-part="detail" className={css.detail}>{detail}</span>
              </span>
            </Row>
          )
        })}
        {foldable && (
          <Row
            child
            icon={all ? <IconChevronDownOutlineRegular size={14} /> : <IconChevronRightOutlineRegular size={14} />}
            expanded={all}
            onClick={() => { setAll(!all) }}
          >
            <span data-row-part="content" className={css.quiet}>{all ? t('panelLess') : t('panelMore', { count: rows.length - SHOWN })}</span>
          </Row>
        )}
        <div role="status" className={css.status}>{failed ? t('panelWorktreesError') : worktrees === undefined ? t('loading') : ''}</div>
      </>
    )
  }

  return ctx.slots.inject(SLOT, () => {
    const rows = [
      // After the folder (0), where the rows of "GitHub, GitLab & Gitea" are.
      ctx.slots.register({ name: SLOT, id: 'forge.checkout', priority: 1, order: 20, registrant: 'bundsh-sidebar' }, BranchRow),
      ctx.slots.register({ name: SLOT, id: 'forge.local', priority: 1, order: 30, registrant: 'bundsh-sidebar' }, ChangesRow),
      ctx.slots.register({ name: SLOT, id: 'bundsh-sidebar:sync', order: 32, registrant: 'bundsh-sidebar' }, SyncRow),
      ctx.slots.register({ name: SLOT, id: 'bundsh-sidebar:worktrees', order: 34, registrant: 'bundsh-sidebar' }, WorktreesRow),
    ]
    return () => { for (const dispose of rows) dispose() }
  })
}
