import type { ReactNode } from 'react'
import type { SessionScope } from '../shell/api.ts'
import type { SidebarDiffRef } from '../shell/state.ts'
import type { GitDiffTarget } from './use-git-diff.ts'
/** Stage, Unstage and Discard on each hunk of a file's uncommitted changes, for every panel that shows them. */
import { useEffect, useRef, useState } from 'react'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { ActionButton, ConfirmDialog, invalidateGitStatus, Notice } from '../ui/index.ts'
import css from './diff.module.css'

type HunkAction = 'stage' | 'unstage' | 'discard'

/** What `DiffFiles` draws above each hunk. */
export type HunkBar = (index: number) => ReactNode

export function useHunkActions(ref: SidebarDiffRef | null, scope: SessionScope, { hunks, reloading, reload }: GitDiffTarget): { bar: HunkBar | undefined, notice: ReactNode } {
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The version is kept, so that a diff that changes behind the dialog is not the one that gets discarded.
  const [asked, setAsked] = useState<{ index: number, version: string } | null>(null)
  const current = useRef(ref)
  current.current = ref
  useEffect(() => { setError(null); setAsked(null) }, [ref])

  const run = async (action: HunkAction, index: number, version: string): Promise<void> => {
    if (ref?.kind !== 'worktree' || running)
      return
    setRunning(true)
    setError(null)
    try {
      await api.gitHunk({ ...scope, ...(ref.repoRoot === undefined ? {} : { repoRoot: ref.repoRoot }) }, { path: ref.path, action, index, version }, ref.worktree)
    }
    catch (reason) {
      if (current.current === ref)
        setError(reason instanceof Error ? reason.message : String(reason))
    }
    finally {
      setRunning(false)
      setAsked(null)
      invalidateGitStatus(scope.sessionId)
      if (current.current === ref)
        reload()
    }
  }

  const busy = running || reloading
  const button = (action: HunkAction, label: string, index: number, onClick: () => void): ReactNode => (
    <ActionButton size="sm" disabled={busy} data-hunk-action={action} aria-label={`${label} ${String(index + 1)}`} onClick={onClick}>{label}</ActionButton>
  )
  return {
    bar: hunks === undefined
      ? undefined
      : index => (
          <div className={css.hunkBar}>
            {hunks.staged
              ? button('unstage', t('hunkUnstage'), index, () => { void run('unstage', index, hunks.version) })
              : (
                  <>
                    {button('discard', t('hunkDiscard'), index, () => { setAsked({ index, version: hunks.version }) })}
                    {button('stage', t('hunkStage'), index, () => { void run('stage', index, hunks.version) })}
                  </>
                )}
          </div>
        ),
    notice: (
      <>
        {error !== null && <Notice kind="error" tone="inline" role="alert">{error}</Notice>}
        <ConfirmDialog
          open={asked !== null}
          title={t('hunkDiscard')}
          description={t('hunkDiscardDesc', { path: ref?.kind === 'worktree' ? ref.path : '' })}
          confirmLabel={t('hunkDiscard')}
          cancelLabel={t('cancel')}
          danger
          busy={running}
          onConfirm={() => {
            if (asked !== null)
              void run('discard', asked.index, asked.version)
          }}
          onClose={() => { setAsked(null) }}
        />
      </>
    ),
  }
}
