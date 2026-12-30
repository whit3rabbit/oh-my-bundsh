import type { GitStash } from '../../shared/review-types.ts'
import type { SessionScope } from '../shell/api.ts'
/** The dialogs of the Git tab's menu that ask for more than a yes: a branch name, and what to do with stashes. */
import { useEffect, useState } from 'react'
import { relativeTime, t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { ActionButton, Checkbox, Dialog, Notice, TextInput } from '../ui/index.ts'
import css from './changes.module.css'

export interface NameRequest {
  title: string
  confirmLabel: string
  value: string
  description?: string
  /** A choice below the name, ticked at first. */
  option?: string
  onConfirm: (name: string, option: boolean) => void
}

export function NameDialog({ request, onClose }: { request: NameRequest, onClose: () => void }) {
  const [name, setName] = useState(request.value)
  const [option, setOption] = useState(true)
  const trimmed = name.trim()
  const usable = trimmed !== '' && trimmed !== request.value
  const confirm = (): void => {
    if (!usable)
      return
    onClose()
    request.onConfirm(trimmed, option)
  }
  return (
    <Dialog
      open
      size="sm"
      title={request.title}
      description={request.description}
      closeLabel={t('cancel')}
      onClose={onClose}
      footer={(
        <>
          <ActionButton onClick={onClose}>{t('cancel')}</ActionButton>
          <ActionButton variant="primary" disabled={!usable} onClick={confirm}>{request.confirmLabel}</ActionButton>
        </>
      )}
    >
      <TextInput
        autoFocus
        className={css.branchName}
        aria-label={t('gitBranchName')}
        placeholder={t('gitBranchName')}
        value={name}
        spellCheck={false}
        onChange={(event) => { setName(event.currentTarget.value) }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            confirm()
          }
        }}
      />
      {request.option !== undefined && (
        <label className={css.stashOption}>
          <Checkbox checked={option} onChange={(event) => { setOption(event.currentTarget.checked) }} />
          {request.option}
        </label>
      )}
    </Dialog>
  )
}

export function StashDialog(props: {
  scope: SessionScope
  worktree: string | undefined
  /** Whether there is anything to stash. */
  dirty: boolean
  onStash: (message: string | undefined, untracked: boolean) => void
  onApply: (stash: GitStash) => void
  onDrop: (stash: GitStash) => void
  onClose: () => void
}) {
  const { scope, worktree } = props
  const [message, setMessage] = useState('')
  const [untracked, setUntracked] = useState(true)
  const [stashes, setStashes] = useState<GitStash[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Read once: the dialog closes with every action.
  useEffect(() => {
    const controller = new AbortController()
    api.gitStashes(scope, worktree, controller.signal).then(setStashes, (reason: unknown) => {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => { controller.abort() }
  }, [])
  const save = (): void => { props.onStash(message.trim() || undefined, untracked) }
  return (
    <Dialog
      open
      size="md"
      title={t('gitStashes')}
      description={t('gitStashDesc')}
      closeLabel={t('close')}
      onClose={props.onClose}
      footer={<ActionButton onClick={props.onClose}>{t('settingsDone')}</ActionButton>}
    >
      <div className={css.stashForm}>
        <TextInput
          aria-label={t('gitStashMessage')}
          placeholder={t('gitStashMessage')}
          value={message}
          disabled={!props.dirty}
          onChange={(event) => { setMessage(event.currentTarget.value) }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && props.dirty)
              save()
          }}
        />
        <ActionButton variant="primary" disabled={!props.dirty} onClick={save}>{t('gitStashSave')}</ActionButton>
      </div>
      <label className={css.stashOption}>
        <Checkbox checked={untracked} disabled={!props.dirty} onChange={(event) => { setUntracked(event.currentTarget.checked) }} />
        {t('gitStashUntracked')}
      </label>
      {error !== null && <Notice kind="error" role="alert">{error}</Notice>}
      {stashes === null && error === null && <Notice kind="loading">{t('loading')}</Notice>}
      {stashes?.length === 0 && <Notice kind="empty">{t('gitStashNone')}</Notice>}
      {stashes !== null && stashes.length > 0 && (
        <ul className={css.stashList}>
          {stashes.map(stash => (
            <li key={stash.id} className={css.stashRow}>
              <span className={css.stashText} title={stash.message}>{stash.message}</span>
              <span className={css.stashTime}>{relativeTime(new Date(stash.time).toISOString())}</span>
              <ActionButton size="sm" aria-label={`${t('gitStashApply')}: ${stash.message}`} onClick={() => { props.onApply(stash) }}>{t('gitStashApply')}</ActionButton>
              <ActionButton size="sm" aria-label={`${t('gitStashDrop')}: ${stash.message}`} onClick={() => { props.onDrop(stash) }}>{t('gitStashDrop')}</ActionButton>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
