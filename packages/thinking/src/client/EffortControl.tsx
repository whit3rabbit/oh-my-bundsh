/**
 * Inline thinking-effort selector in `conversation.input.right`.
 * Shares `ctx.modelDirectories` with built-in `/model` and `ModelSelect`.
 */
import {
  useCallback, useEffect, useId, useRef, useState, useSyncExternalStore,
  type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent,
} from 'react'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelCatalogModel } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconThinkOutlineRegular,
  IconWarningOutlineRegular,
  MenuSurface,
  StateDot,
  Toast,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  buildEffortChoices,
  cycleEffortChoice,
  effectiveEffortOf,
  effortLabelOf,
  type EffortChoice,
} from '../effort.ts'
import css from './EffortControl.module.css'

export interface EffortControlInjected {
  readonly available: boolean
  readonly directory: SnapshotStore<ModelDirectoryState>
  readonly load: () => void
  readonly select: (selection: ModelSelection) => Promise<RemoteResult<void> | undefined>
}

export type EffortControlProps =
  EffortControlInjected
  & Pick<PropsRuntime<'conversation.input.right'>, 'useDocumentPortal'>

export function findCurrentModel(state: ModelDirectoryState): ModelCatalogModel | undefined {
  if (state.current === null) return undefined
  for (const group of state.groups) {
    if (group.id !== state.current.provider) continue
    const match = group.models.find(model => model.id === state.current?.model)
    if (match !== undefined) return match
  }
  return undefined
}

function joinClasses(...names: readonly (string | false | undefined)[]): string {
  return names.filter(Boolean).join(' ')
}

export function EffortControl({
  available,
  directory,
  load,
  select,
  useDocumentPortal,
}: EffortControlProps) {
  const state = useSyncExternalStore(
    fn => directory.subscribe(fn),
    () => directory.getSnapshot(),
  )
  const Portal = useDocumentPortal()
  const [open, setOpen] = useState(false)
  const [selectionFocus, setSelectionFocus] = useState(false)
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  const toastSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const id = useId()
  const anchorStyle = {
    '--bundsh-thinking-anchor': `--bundsh-thinking-${id.replace(/[^\w-]/g, '')}`,
  } as CSSProperties

  const dismissToast = useCallback((): void => { setToast(null) }, [])

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: globalThis.MouseEvent): void => {
      if (rootRef.current?.contains(event.target as Node) === true) return
      if (menuRef.current?.contains(event.target as Node) === true) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('mousedown', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('mousedown', closeOutside)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const checked = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
    const target = checked ?? itemRefs.current.find(item => item !== null && !item.disabled)
    ;(target ?? triggerRef.current)?.focus()
  }, [open])

  const current = state.current
  const model = findCurrentModel(state)
  const choices = buildEffortChoices(model?.reasoning, current?.provider)
  if (!available || current === null || choices.length === 0) return null

  const effective = effectiveEffortOf(current.reasoningEffort, model?.reasoning)
  const label = effortLabelOf(choices, effective)
  const busy = state.pending !== null

  const close = (restoreFocus = false): void => {
    setOpen(false)
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const submitChoice = (choice: EffortChoice): void => {
    if (choice.effort === effective) {
      setSelectionFocus(true)
      close(true)
      return
    }
    setSelectionFocus(true)
    triggerRef.current?.focus()
    const selection: ModelSelection = {
      provider: current.provider,
      model: current.model,
      ...(choice.effort === undefined ? {} : { reasoningEffort: choice.effort }),
    }
    void select(selection).then((result) => {
      if (result === undefined) return
      if (result.ok) {
        if (rootRef.current !== null) close(true)
        return
      }
      toastSeq.current += 1
      setToast({
        seq: toastSeq.current,
        text: `${result.error.code}: ${result.error.message}`,
      })
    })
  }

  const onTriggerClick = (event: MouseEvent<HTMLButtonElement>): void => {
    if (event.shiftKey) {
      const next = cycleEffortChoice(choices, effective, 1)
      if (next !== undefined) submitChoice(next)
      return
    }
    if (open) {
      close(true)
    } else {
      setSelectionFocus(false)
      load()
      setOpen(true)
    }
  }

  const moveFocus = (offset: number): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitemradio"]:not([disabled])') ?? [])
    if (items.length === 0) return
    const active = items.findIndex(item => item === document.activeElement)
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing || !open) return
    if (event.key === 'Escape' || (event.key === 'Tab' && event.shiftKey)) {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      const focused = document.activeElement
      const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitemradio"]:not([disabled])') ?? [])
      const row = rows.find(item => item === focused)
      if (row !== undefined) {
        event.preventDefault()
        row.click()
        return
      }
      if (focused === triggerRef.current) {
        event.preventDefault()
        const checked = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
        ;(checked ?? rows[0])?.focus()
      }
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (rootRef.current?.contains(event.relatedTarget) === true
      || menuRef.current?.contains(event.relatedTarget) === true) return
    close()
  }

  return (
    <div
      ref={rootRef}
      className={css.root}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      onMouseDown={(event) => {
        const target = event.target as Partial<Element>
        if (target.closest?.('button') != null
          || (menuRef.current?.contains(event.target as Node) === true
            && target.closest?.('a[href], input, select, textarea, [role="button"], [contenteditable], [tabindex]') === null)
        ) event.preventDefault()
      }}
    >
      <Tooltip label="Thinking effort (Shift+click or Ctrl+Shift+E to cycle)" side="top" delayMs={500} portal>
        <button
          ref={triggerRef}
          type="button"
          className={css.trigger}
          style={anchorStyle}
          aria-label={`Thinking effort: ${label}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          aria-busy={busy}
          data-selection-focus={selectionFocus ? '' : undefined}
          onBlur={() => { setSelectionFocus(false) }}
          onClick={onTriggerClick}
        >
          <IconThinkOutlineRegular size={14} className={css.icon} />
          <span className={css.label}>{label}</span>
          {busy
            ? <StateDot state="ongoing" />
            : <IconChevronDownOutlineRegular className={joinClasses(css.chevron, open && css.chevronOpen)} />}
        </button>
      </Tooltip>

      {open && (
        <Portal>
          <MenuSurface
            ref={menuRef}
            id={`${id}-menu`}
            className={css.menu}
            style={anchorStyle}
            role="menu"
            aria-label="Thinking effort"
            aria-busy={state.status === 'loading' || busy}
          >
            <div className={css.list}>
              {choices.map((choice, index) => {
                const selected = choice.effort === effective
                const isPending = state.pending !== null
                  && state.pending.provider === current.provider
                  && state.pending.model === current.model
                  && state.pending.reasoningEffort === choice.effort
                return (
                  <button
                    ref={(node) => { itemRefs.current[index] = node }}
                    key={choice.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    title={choice.description}
                    className={joinClasses(css.option, selected && css.selected)}
                    disabled={busy}
                    onClick={() => { submitChoice(choice) }}
                  >
                    <span className={css.optionLabel}>{choice.label}</span>
                    <span className={css.check}>
                      {isPending
                        ? <StateDot state="ongoing" />
                        : selected ? <IconCheckOutlineRegular /> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </MenuSurface>
        </Portal>
      )}

      {toast !== null && (
        <Toast
          key={toast.seq}
          text={toast.text}
          icon={<IconWarningOutlineRegular />}
          anchor={rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
          onDone={dismissToast}
        />
      )}
    </div>
  )
}
