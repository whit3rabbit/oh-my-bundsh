import type { GitHookFile, GitHooks } from '../../shared/review-types.ts'
import type { SessionScope } from '../shell/api.ts'
/** Shows every hook file of a repository before any of them may run. */
import { useEffect, useState } from 'react'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { ActionButton, Dialog, Notice } from '../ui/index.ts'
import css from './changes.module.css'
import { visible } from './visible-text.ts'

export interface HooksRequest {
  scope: SessionScope
  worktree: string | undefined
  /** What stopped at the hooks, to run once they are allowed. */
  retry?: () => void
}

function File({ file }: { file: GitHookFile }) {
  return (
    <details className={css.hookFile} open={file.runs}>
      <summary>
        {visible(file.path)}
        {file.link !== undefined && ` → ${visible(file.link)}`}
      </summary>
      <pre>{visible(file.text)}</pre>
    </details>
  )
}

export function HooksDialog({ request, onClose }: { request: HooksRequest, onClose: () => void }) {
  const { scope, worktree, retry } = request
  const [hooks, setHooks] = useState<GitHooks | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const failed = (reason: unknown): void => { setError(reason instanceof Error ? reason.message : String(reason)) }
  useEffect(() => {
    const controller = new AbortController()
    api.gitHooks(scope, worktree, controller.signal).then(setHooks, (reason: unknown) => {
      if (!controller.signal.aborted)
        failed(reason)
    })
    return () => { controller.abort() }
  }, [])
  const change = async (action: () => Promise<unknown>, then?: () => void): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await action()
      onClose()
      then?.()
    }
    catch (reason) {
      failed(reason)
      // They may have changed. Show what is there now, so that the next click is about that.
      await api.gitHooks(scope, worktree).then(setHooks, () => { setHooks(null) })
    }
    finally { setBusy(false) }
  }
  const started = hooks?.files.filter(file => file.runs) ?? []
  const others = hooks?.files.filter(file => !file.runs) ?? []
  return (
    <Dialog
      open
      size="lg"
      title={t('gitHooks')}
      description={t('gitHooksDesc')}
      closeLabel={t('close')}
      busy={busy}
      onClose={onClose}
      footer={(
        <>
          <ActionButton disabled={busy} onClick={onClose}>{t(hooks?.allowed === false && started.length > 0 ? 'cancel' : 'close')}</ActionButton>
          {hooks?.allowed === true && (
            <ActionButton disabled={busy} onClick={() => { void change(() => api.gitHooksForget(scope, worktree)) }}>{t('gitHooksForget')}</ActionButton>
          )}
          {hooks?.allowed === false && started.length > 0 && (
            <ActionButton variant="primary" disabled={busy} onClick={() => { void change(() => api.gitHooksAllow(scope, hooks.fingerprint, worktree), retry) }}>
              {t(retry === undefined ? 'gitHooksAllow' : 'gitHooksAllowRun')}
            </ActionButton>
          )}
        </>
      )}
    >
      {error !== null && <Notice kind="error" role="alert">{error}</Notice>}
      {hooks === null && error === null && <Notice kind="loading">{t('loading')}</Notice>}
      {hooks !== null && started.length === 0 && <Notice kind="empty">{t('gitHooksNone')}</Notice>}
      {hooks !== null && started.length > 0 && (
        <>
          <Notice kind="warn">{t('gitHooksWarning')}</Notice>
          {!hooks.confined && <Notice kind="error">{t('gitHooksUnconfined')}</Notice>}
          {hooks.allowed && <p className={css.hookFolder}>{t('gitHooksAllowed')}</p>}
          <p className={css.hookFolder}>{visible(hooks.folder)}</p>
          <div className={css.hookList}>
            {started.map(file => <File key={file.path} file={file} />)}
            {others.length > 0 && <p className={css.hookFolder}>{t('gitHooksOthers')}</p>}
            {others.map(file => <File key={file.path} file={file} />)}
          </div>
        </>
      )}
    </Dialog>
  )
}
