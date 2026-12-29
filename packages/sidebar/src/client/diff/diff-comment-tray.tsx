import type { Context } from '../../shared/context-types.ts'
/**
 * The comments of a session, under the diff they were made in. Every diff view
 * of the session shows all of them, so none is forgotten in a closed tab.
 */
import { IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useState } from 'react'
import { t } from '../locales/index.ts'
import { focusComposer, insertReferenceOrText } from '../sidechat/conversation-draft.ts'
import { ActionButton, IconButton, Notice, TextArea } from '../ui/index.ts'
import { buildCommentsInsert, linesOf, removeComments, updateComment, useDiffComments } from './diff-comments.ts'
import css from './diff.module.css'

export function DiffCommentTray({ ctx, sessionId }: { ctx: Context, sessionId: string }) {
  const comments = useDiffComments(sessionId)
  const [failed, setFailed] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const newest = comments.at(-1)
  const seen = useRef(newest)
  // Only lines picked while this tray is open take the focus: opening another diff, or removing a comment, must not.
  useEffect(() => {
    if (newest === undefined)
      return
    const before = seen.current
    if (before !== undefined && newest.id < before.id)
      return
    seen.current = newest
    if (newest.rows !== before?.rows)
      list.current?.querySelector<HTMLTextAreaElement>('[data-comment]:last-child textarea')?.focus()
  }, [newest])

  if (comments.length === 0)
    return null
  const written = comments.filter(comment => comment.text.trim() !== '')
  const insert = (): void => {
    const done = insertReferenceOrText(ctx, sessionId, buildCommentsInsert(written, t('diffComments', { count: written.length })))
    setFailed(!done)
    if (!done)
      return
    removeComments(sessionId, written.map(comment => comment.id))
    focusComposer(ctx, sessionId)
  }
  return (
    <section className={css.comments} aria-label={t('diffComments', { count: comments.length })}>
      <div className={css.commentList} ref={list}>
        {comments.map((comment) => {
          const lines = linesOf(comment)
          const place = `${comment.path}${lines === '' ? '' : `:${lines}`}${comment.commit === undefined ? '' : ` @ ${comment.commit}`}`
          return (
            <div key={comment.id} className={css.comment} data-comment="">
              <div className={css.commentHead}>
                <span className={css.commentPlace} title={place}>{place}</span>
                <IconButton
                  size="sm"
                  icon={<IconCloseOutlineRegular size={12} />}
                  label={t('diffCommentRemove')}
                  onClick={() => { removeComments(sessionId, [comment.id]) }}
                />
              </div>
              <div className={css.commentQuote}>{comment.rows.map(row => row.text.slice(0, 200)).slice(0, 3).join('\n')}</div>
              <TextArea
                noDrag
                className={css.commentText}
                rows={2}
                value={comment.text}
                aria-label={`${t('diffCommentPlaceholder')} ${place}`}
                placeholder={t('diffCommentPlaceholder')}
                onChange={(event) => { updateComment(sessionId, comment.id, { text: event.target.value }) }}
              />
            </div>
          )
        })}
      </div>
      {failed && <Notice kind="error" tone="inline" role="alert">{t('diffCommentFailed')}</Notice>}
      <ActionButton size="sm" variant="primary" disabled={written.length === 0} onClick={insert}>{t('diffCommentInsert')}</ActionButton>
    </section>
  )
}
