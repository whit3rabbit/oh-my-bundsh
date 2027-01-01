import type { Context } from '../../shared/context-types.ts'
import type { SidebarStore } from '../shell/state.ts'
/**
 * `main +12 -4` by the message box: the branch and what is not committed yet. A click opens the Git tab.
 *
 * It starts no timer of its own, because it is on screen all the time. It reads when a run ends, when the window comes
 * back to the front and when the pointer reaches it, and gets every newer answer that another view asked for.
 */
import { IconBranchOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from '../locales/index.ts'
import { useSessionRoot } from '../shell/use-session-root.ts'
import { Tip, useGitStatus } from '../ui/index.ts'
import css from './changes.module.css'

interface ChipProps {
  sessionId: string
  useSession: <T>(select: (snapshot: { running: boolean }) => T) => T
}

export function registerChangesChip(ctx: Context, store: SidebarStore): () => void {
  function ChangesChip({ sessionId, useSession }: ChipProps) {
    const session = String(sessionId)
    const enabled = useSyncExternalStore(
      listener => store.subscribe(listener),
      () => ctx.get('betterSidebar')?.isTabEnabled('git') === true,
    )
    const running = useSession(snapshot => snapshot.running)
    const cwd = useSessionRoot(ctx, session, { visible: false })
    const { snapshot, refresh } = useGitStatus({ sessionId: session, cwd }, { visible: enabled, poll: false })
    const wasRunningRef = useRef(running)
    const lastHoverRefreshRef = useRef(0)
    useEffect(() => {
      const wasRunning = wasRunningRef.current
      wasRunningRef.current = running
      if (enabled && wasRunning && !running)
        refresh()
    }, [enabled, running, refresh])
    const refreshOnHover = (): void => {
      const now = Date.now()
      if (now - lastHoverRefreshRef.current < 5_000)
        return
      lastHoverRefreshRef.current = now
      refresh()
    }
    if (!enabled || snapshot === null || !snapshot.isRepo)
      return null
    let added = 0
    let deleted = 0
    for (const { staged, unstaged } of snapshot.entries) {
      for (const side of [staged, unstaged]) {
        if (side !== undefined && 'additions' in side) {
          added += side.additions
          deleted += side.deletions
        }
      }
    }
    const hint = t('changesChip', { root: snapshot.root ?? cwd ?? '' })
    const branch = snapshot.branch ?? t('gitDetached')
    return (
      <Tip label={`${branch}. ${hint}`}>
        <button
          type="button"
          className={css.composerChip}
          data-changes-chip=""
          aria-label={`${branch} +${added} -${deleted}. ${hint}`}
          onPointerEnter={refreshOnHover}
          onClick={() => { ctx.get('betterSidebar')?.openTab({ type: 'git' }, { sessionId: session, cwd }) }}
        >
          <IconBranchOutlineRegular size={12} />
          <span className={css.composerBranch}>{branch}</span>
          {added > 0 && <span data-sign="add">{`+${added.toLocaleString()}`}</span>}
          {deleted > 0 && <span data-sign="del">{`\u2212${deleted.toLocaleString()}`}</span>}
        </button>
      </Tip>
    )
  }
  return ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right',
    id: 'bundsh-sidebar:changes',
    // After the speed (-10), before the context gauge (10).
    order: 0,
    registrant: 'bundsh-sidebar',
  }, ChangesChip))
}
