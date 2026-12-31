import type { Context } from '../../shared/context-types.ts'
/**
 * The branch of a new session, as a menu that switches it. It stands in the row above the message box, left of the
 * engine's "New worktree", whose own label only shows the branch. The style below hides whichever of the two says less:
 * that label while this menu is there, and this menu once a worktree is wanted, because the branch chosen then is
 * where the worktree starts, and the engine has a menu for it.
 */
import {
  IconChevronDownOutlineRegular, IconGitBranchOutlineRegular, Menu, Toast, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../locales/index.ts'
import { api } from '../shell/api.ts'
import { useSessionRoot } from '../shell/use-session-root.ts'
import { invalidateGitStatus, useGitStatus } from '../ui/index.ts'
import css from './branch-switch.module.css'

/** The engine's worktree control, which is there only while the plugin that starts it is on. */
interface WorktreeUi { revisit: (sessionId: string) => Promise<unknown> }

/** Git names the files that a switch would overwrite, which takes a while to read. */
const FAILURE_MS = 8_000
const OPTION = 'data-bundsh-branch-switch'
// Each control is in a box of its own, side by side in the row.
const HIDE = `
div:has(> * > [${OPTION}]) > * [data-forge-current-branch] { display: none; }
div:has(> * [data-forge-base-branch]) > * > [${OPTION}] { display: none; }`

export function registerBranchSwitch(ctx: Context): () => void {
  // After a switch the engine must look again, or "New worktree" would still start from the branch before.
  let reread: ((sessionId: string) => void) | undefined
  ctx.inject(['remote:worktreeUi' as never], (scope) => {
    const { worktreeUi } = (scope as unknown as { remote: { worktreeUi: WorktreeUi } }).remote
    const own = (sessionId: string): void => { void worktreeUi.revisit(sessionId).catch(() => {}) }
    reread = own
    scope.effect(() => () => {
      if (reread === own)
        reread = undefined
    }, 'bundsh-sidebar: worktree control')
  })

  function BranchSwitch({ sessionId }: { sessionId: string }) {
    const session = String(sessionId)
    const cwd = useSessionRoot(ctx, session, { visible: false })
    const { snapshot, refresh } = useGitStatus({ sessionId: session, cwd }, { visible: true, poll: false })
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [names, setNames] = useState<readonly string[] | null>(null)
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<{ seq: number, text: string } | null>(null)
    const seq = useRef(0)
    const fail = (reason: unknown): void => { setFailure({ seq: ++seq.current, text: `${t('checkoutError')}: ${reason instanceof Error ? reason.message : String(reason)}` }) }
    const dismiss = useCallback(() => { setFailure(null) }, [])

    useEffect(() => {
      refresh()
      window.addEventListener('focus', refresh)
      return () => { window.removeEventListener('focus', refresh) }
    }, [refresh])
    useEffect(() => {
      if (!open)
        return
      const reading = new AbortController()
      api.gitBranch({ sessionId: session, cwd }, undefined, reading.signal).then(
        (answer) => { setNames(answer.names) },
        (reason: unknown) => {
          if (reading.signal.aborted)
            return
          setOpen(false)
          fail(reason)
        },
      )
      return () => { reading.abort() }
    }, [open, session, cwd])

    if (snapshot === null || !snapshot.isRepo)
      return null
    const current = snapshot.branch
    const label = current ?? t('gitDetached')
    const close = (): void => {
      setOpen(false)
      setQuery('')
    }
    const choose = async (branch: string): Promise<void> => {
      close()
      if (branch === current || busy)
        return
      setBusy(true)
      try {
        await api.gitCheckout({ sessionId: session, cwd }, branch)
      }
      catch (reason) { fail(reason) }
      finally {
        invalidateGitStatus(session)
        reread?.(session)
        setBusy(false)
      }
    }
    const needle = query.trim().toLowerCase()
    const shown = (names ?? []).filter(name => name.toLowerCase().includes(needle))
    return (
      <span className={css.root} {...{ [OPTION]: '' }}>
        <style>{HIDE}</style>
        <Menu
          open={open && names !== null}
          portal
          dense
          align="end"
          items={shown.map(name => ({ id: name, label: name, icon: <IconGitBranchOutlineRegular size={14} /> }))}
          selectedId={current}
          maxVisibleRows={8}
          search={{ label: t('graphBranchSearch'), value: query, onChange: setQuery, emptyMessage: t('gitBranchesUnavailable'), skipAutoFocusOnTouch: true }}
          onSelect={(branch) => { void choose(branch) }}
          onClose={close}
          anchor={(
            <Tooltip label={t('branchSwitch', { branch: label })} side="bottom" portal delayMs={500}>
              <button
                type="button"
                className={css.chip}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={t('branchSwitch', { branch: label })}
                disabled={busy}
                onClick={() => {
                  if (open)
                    close()
                  else
                    setOpen(true)
                }}
              >
                <IconGitBranchOutlineRegular size={14} />
                <span className={css.name}>{label}</span>
                <IconChevronDownOutlineRegular size={12} />
              </button>
            </Tooltip>
          )}
        />
        {failure !== null && <Toast key={failure.seq} text={failure.text} holdMs={FAILURE_MS} onDone={dismiss} />}
      </span>
    )
  }
  return ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
    name: 'conversation.hero.options',
    id: 'bundsh-sidebar:branch',
    // Left of the engine's worktree control (0).
    order: -5,
    registrant: 'bundsh-sidebar',
  }, BranchSwitch))
}
