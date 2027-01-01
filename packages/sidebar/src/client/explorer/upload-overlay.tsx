import type { ReactNode } from 'react'
/**
 * Full-window upload progress over the files tree: a flat scrim (same mask
 * token as the repo's Modal primitive) with a card showing the target
 * directory, file-level progress, and a cancel button. Esc cancels too —
 * clicking the scrim does not, so a stray click can never abort an upload.
 * Rendered inside TreePanel (absolute inset-0), so it covers only the file
 * window and never the conversation column.
 */
import { useEffect, useRef } from 'react'
import { t } from '../locales/index.ts'
import { IconUploadOutline16 } from '../shell/icons.tsx'
import { useOwnFocus } from '../shell/own-focus.ts'
import { ActionButton } from '../ui/index.ts'
import css from './explorer.module.css'
import { uploadHintText } from './upload.ts'

export function UploadOverlay(props: {
  /** Absolute upload directory (the session workspace or a tree directory). */
  dir: string
  done: number
  total: number
  /** Relative path of the file being uploaded ('' when none is in flight). */
  current: string
  onCancel: () => void
  /** True while cancellation is in flight (disables the cancel button). */
  cancelling?: boolean
}): ReactNode {
  const { dir, done, total, current, onCancel, cancelling } = props
  const overlay = useRef<HTMLDivElement>(null)
  useOwnFocus(overlay, true, 'button')
  // Esc cancels, but not while the user is in another part of the page, such
  // as the message box: the overlay covers only the files.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const at = document.activeElement
      if (event.key === 'Escape' && (at === null || at === document.body || overlay.current?.contains(at) === true))
        onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [onCancel])

  const percent = total === 0
    ? 0
    : Math.min(100, Math.round((done / total) * 100))
  return (
    <div className={css.uploadOverlay} ref={overlay} tabIndex={-1} role="dialog" aria-label={t('uploadingTo', { dir })}>
      <div className={css.uploadOverlayCard}>
        <div className={css.uploadOverlayTitle} title={dir}>
          <IconUploadOutline16 size={14} />
          <span>{t('uploadingTo', { dir })}</span>
        </div>
        <div
          className={css.uploadOverlayProgress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={t('uploadProgress', { done, total, name: current })}
        >
          <div className={css.uploadOverlayProgressFill} style={{ width: `${percent}%` }} />
        </div>
        <div className={css.uploadOverlayStatus} role="status">{uploadHintText(done, total, current, dir, t)}</div>
        <ActionButton className={css.uploadOverlayCancel} busy={cancelling} onClick={onCancel}>
          {t('cancel')}
        </ActionButton>
      </div>
    </div>
  )
}
