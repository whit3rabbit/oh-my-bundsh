/** What was deleted in the Files tab of this project: each can go back, or be deleted for good. */
import type { ReactNode } from 'react'
import type { TrashItem } from '../shell/api.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { visible } from '../changes/visible-text.ts'
import { relativeTime, t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { ActionButton, Dialog, Notice } from '../ui/index.ts'
import css from './explorer.module.css'
import { baseName, relativeTo } from './paths.ts'

export function TrashDialog({ scope, onGone, onClose }: {
  /** Of the project that it was opened in. A switch closes it. */
  scope: { sessionId: string, cwd: string }
  /** One has left the trash: it is back, or deleted for good. */
  onGone: (item: TrashItem, restored: boolean) => void
  onClose: () => void
}): ReactNode {
  const [items, setItems] = useState<TrashItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState('')
  /** The item whose row asks whether to delete it for good. */
  const [asking, setAsking] = useState<string | null>(null)
  const running = useRef(false)
  const body = useRef<HTMLDivElement>(null)
  /** Where the focus goes once its button is gone: to what `data-trash-focus` names. */
  const wanted = useRef<string | null>(null)

  const fail = (reason: unknown): void => { setError(reason instanceof Error ? reason.message : String(reason)) }
  useEffect(() => {
    api.fsTrashList(scope).then(({ items }) => { setItems(items) }, fail)
  }, [scope])
  useLayoutEffect(() => {
    if (wanted.current === null)
      return
    const target = body.current?.querySelector<HTMLElement>(`[data-trash-focus="${wanted.current}"]`) ?? body.current
    wanted.current = null
    target?.focus()
  })

  const act = async (item: TrashItem, restored: boolean, text: string): Promise<void> => {
    // Not by disabling the buttons, which would drop the focus.
    if (running.current)
      return
    running.current = true
    setError(null)
    try {
      await (restored ? api.fsTrashRestore : api.fsTrashDelete)(scope, item.id)
      const at = items?.indexOf(item) ?? -1
      const left = items?.filter(other => other !== item) ?? []
      wanted.current = `restore ${left[Math.min(at, left.length - 1)]?.id}`
      setItems(left)
      setAsking(null)
      setDone(text)
      onGone(item, restored)
    }
    catch (reason) {
      fail(reason)
    }
    finally { running.current = false }
  }

  return (
    <Dialog
      open
      size="lg"
      title={t('trashTitle')}
      description={t('trashHint')}
      closeLabel={t('close')}
      onClose={onClose}
      footer={<ActionButton onClick={onClose}>{t('close')}</ActionButton>}
    >
      <div ref={body} className={css.trash} tabIndex={-1} role="group" aria-label={t('trashTitle')}>
        {error !== null && <Notice kind="error" role="alert">{error}</Notice>}
        <span role="status" className={css.trashStatus}>{done}</span>
        {items === null && error === null && <Notice kind="loading">{t('loading')}</Notice>}
        {items?.length === 0 && <Notice kind="empty">{t('trashEmpty')}</Notice>}
        {items !== null && items.length > 0 && (
          <ul className={css.trashList}>
            {items.map((item) => {
              const name = visible(baseName(item.path))
              const warning = `trash-warning-${item.id}`
              return (
                <li key={item.id} className={css.trashRow}>
                  <span className={css.trashName}>
                    <span>{visible(relativeTo(scope.cwd, item.path))}{item.isDir && '/'}</span>
                    <span className={css.trashTime} id={warning}>
                      {asking === item.id ? t('trashDeleteDesc') : relativeTime(new Date(item.deletedAt).toISOString())}
                    </span>
                  </span>
                  {asking === item.id
                    ? (
                        <>
                          <ActionButton
                            size="sm"
                            data-trash-focus={`cancel ${item.id}`}
                            aria-describedby={warning}
                            aria-label={`${t('cancel')}: ${name}`}
                            onClick={() => {
                              wanted.current = `delete ${item.id}`
                              setAsking(null)
                            }}
                          >
                            {t('cancel')}
                          </ActionButton>
                          <ActionButton
                            size="sm"
                            variant="primary"
                            danger
                            aria-describedby={warning}
                            aria-label={`${t('deleteForever')}: ${name}`}
                            onClick={() => { void act(item, false, t('trashDeleted', { name })) }}
                          >
                            {t('deleteForever')}
                          </ActionButton>
                        </>
                      )
                    : (
                        <>
                          <ActionButton
                            size="sm"
                            data-trash-focus={`restore ${item.id}`}
                            aria-label={`${t('restore')}: ${name}`}
                            onClick={() => { void act(item, true, t('restored', { name })) }}
                          >
                            {t('restore')}
                          </ActionButton>
                          <ActionButton
                            size="sm"
                            variant="ghost"
                            data-trash-focus={`delete ${item.id}`}
                            aria-label={`${t('deleteForever')}: ${name}`}
                            onClick={() => {
                              wanted.current = `cancel ${item.id}`
                              setAsking(item.id)
                            }}
                          >
                            {t('deleteForever')}
                          </ActionButton>
                        </>
                      )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
