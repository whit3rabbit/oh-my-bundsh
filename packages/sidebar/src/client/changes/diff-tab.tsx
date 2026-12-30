import type { Context } from '../../shared/context-types.ts'
import type { SessionScope } from '../shell/api.ts'
import type { SidebarDiffRef } from '../shell/state.ts'
/**
 * The diff tab: one change opened from the changes tab, like VSCode's diff
 * editor. A worktree ref loads the file's unified diff (`git diff`, staged or
 * not; untracked files — which git diff never covers — render as a full-file
 * addition from their content), a commit ref loads the commit's full patch
 * (`git.show`-style). The header carries a refresh button because the tab
 * stays mounted while the changes tab's staging/discard operations change the
 * very content it shows. Loading IS the shared `useGitDiffTarget` hook (the
 * changes tab's inline preview runs the same one, so the staged-side and
 * untracked fallbacks and the per-file fold cache cannot drift apart);
 * rendering goes through the shared {@link DiffFiles} renderer.
 */
import { IconRefreshOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { DiffCommentTray } from '../diff/diff-comment-tray.tsx'
import { gitCommentSource } from '../diff/diff-comments.ts'
import { DiffFiles } from '../diff/diff-files.tsx'
import css from '../diff/diff.module.css'
import { useHunkActions } from '../diff/hunk-actions.tsx'
import { useGitDiffTarget } from '../diff/use-git-diff.ts'
import { useDiffLayout } from '../diff/use-diff-layout.ts'
import { SplitToggle } from '../diff/split-toggle.tsx'
import { t } from '../locales/index.ts'
import { IconButton, Notice } from '../ui/index.ts'

export function DiffTab(props: { ctx: Context, scope: SessionScope, diff: SidebarDiffRef }) {
  const { ctx, scope, diff } = props
  const comment = { sessionId: scope.sessionId, sourceOf: (path: string) => gitCommentSource(diff, scope, path) }
  const loaded = useGitDiffTarget(diff, scope)
  const { loading, error, parsed, untracked, refresh, resolveFold } = loaded
  const hunks = useHunkActions(diff, scope, loaded)

  const layout = useDiffLayout()
  const title = diff.kind === 'commit'
    ? `${diff.hash} ${diff.subject}`
    : diff.path

  return (
    <div ref={layout.ref} className={css.tab}>
      <div className={css.tabHeader}>
        <span
          className={css.tabTitle}
          title={title}
        >
          {title}
        </span>
        <SplitToggle layout={layout} />
        <IconButton
          size="sm"
          icon={<IconRefreshOutlineRegular size={14} />}
          label={t('refresh')}
          disabled={loading}
          onClick={refresh}
        />
      </div>
      <div className={css.tabBody} aria-busy={loading}>
        {hunks.notice}
        {loading && <Notice kind="loading" tone="page">{t('loading')}</Notice>}
        {!loading && error !== null && (
          <Notice kind="error" tone="page" role="alert">
            {t('diffLoadError')}
            :
            {' '}
            {error}
          </Notice>
        )}
        {!loading && error === null && parsed !== null && (
          <>
            {untracked !== undefined
              ? (
                  <DiffFiles
                    parsed={null}
                    untrackedPath={diff.kind === 'commit'
                      ? ''
                      : diff.path}
                    untrackedContent={untracked}
                    comment={comment}
                  />
                )
              : <DiffFiles parsed={parsed} resolveFold={resolveFold} comment={comment} split={layout.split} hunkBar={hunks.bar} />}
            {parsed.files.length === 0 && untracked === undefined && (
              <Notice kind="empty" tone="page">{t('diffEmpty')}</Notice>
            )}
          </>
        )}
      </div>
      <DiffCommentTray ctx={ctx} sessionId={scope.sessionId} />
    </div>
  )
}
