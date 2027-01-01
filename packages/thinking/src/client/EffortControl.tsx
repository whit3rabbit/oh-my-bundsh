/**
 * Inline Codex-style thinking-effort slider in `conversation.input.right`.
 * Shares `ctx.modelDirectories` with built-in `/model` and `ModelSelect`.
 * Slider visuals and detent math adapted from `dsh-model-switcher-pro` (MIT).
 */
import {
  useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent,
} from 'react'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelCatalogModel } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import {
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
} from '../effort.ts'
import { en, type Key } from './locales.ts'
import {
  indexFromPos,
  magneticDetent,
  tierAlpha,
  tierBurst,
  tierColor,
  tierInk,
  tierLightInk,
  tierMid,
} from './tiers.ts'
import css from './EffortControl.module.css'

export interface EffortControlInjected {
  readonly available: boolean
  readonly directory: SnapshotStore<ModelDirectoryState>
  readonly shortcuts: Pick<SnapshotStore<unknown>, 'subscribe'>
  /** The keys that cycle the effort now, or '' when they are unbound. The user can change them. */
  readonly shortcutKeys: () => string
  readonly load: () => void
  readonly select: (selection: ModelSelection) => Promise<RemoteResult<void> | undefined>
  /** Set by the client apply. A composition without one (the tests) reads English. */
  readonly t?: (key: Key, params?: Record<string, string | number>) => string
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

function tierVarsFor(t: number): CSSProperties {
  const tier = tierColor(t)
  return {
    '--bundsh-tier': tier,
    '--bundsh-tier-mid': tierMid(tier),
    '--bundsh-tier-soft': tierAlpha(tier, 0.32),
    '--bundsh-tier-glow': tierAlpha(tier, 0.55),
    '--bundsh-tier-ink': tierInk(tier),
    '--bundsh-tier-light-ink': tierLightInk(tier),
    '--bundsh-burst': tierBurst(t),
  } as CSSProperties
}

export function EffortControl({
  available,
  directory,
  shortcuts,
  shortcutKeys,
  load,
  select,
  t,
  useDocumentPortal,
}: EffortControlProps) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const state = useSyncExternalStore(
    fn => directory.subscribe(fn),
    () => directory.getSnapshot(),
  )
  const keys = useSyncExternalStore(fn => shortcuts.subscribe(fn), shortcutKeys)
  const Portal = useDocumentPortal()
  const [open, setOpen] = useState(false)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [dragPos, setDragPos] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [selectionFocus, setSelectionFocus] = useState(false)
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  const toastSeq = useRef(0)
  const commitSeq = useRef(0)
  /** The preview is newer than anything sent, so a reply to an earlier commit must not clear it. */
  const uncommitted = useRef(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const sliderWrapRef = useRef<HTMLDivElement | null>(null)
  const rangeRef = useRef<HTMLInputElement | null>(null)
  const id = useId()
  const anchorStyle = {
    '--bundsh-thinking-anchor': `--bundsh-thinking-${id.replace(/[^\w-]/g, '')}`,
  } as CSSProperties

  const current = state.current
  const model = findCurrentModel(state)
  const choices = buildEffortChoices(model?.reasoning, current?.provider, tr('providerDefault'))
  const effective = effectiveEffortOf(current?.reasoningEffort, model?.reasoning)
  const currentKey = current === null ? undefined : `${current.provider}/${current.model}`

  const dismissToast = useCallback((): void => { setToast(null) }, [])

  useEffect(() => {
    if (state.pending === null && !uncommitted.current) setPreviewIndex(null)
  }, [effective, currentKey, state.pending])

  useEffect(() => {
    if (!open) {
      if (uncommitted.current) {
        uncommitted.current = false
        setPreviewIndex(null)
      }
      setDragPos(null)
      return
    }
    rangeRef.current?.focus()
  }, [open])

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
    if (choices.length === 0) setOpen(false)
  }, [choices.length])

  if (!available || current === null || choices.length === 0) return null

  const matchIndex = choices.findIndex(choice => choice.effort === effective)
  const selectedIndex = Math.max(0, matchIndex)
  const valueIndex = Math.max(0, Math.min(previewIndex ?? selectedIndex, choices.length - 1))
  const valueT = choices.length > 1 ? valueIndex / (choices.length - 1) : 0
  const pos = dragPos ?? valueT
  const activeChoice = choices[valueIndex]
  // An effort that is not on the scale (hidden, or gone from the catalog) must not read as the first one.
  const displayLabel = previewIndex === null && matchIndex < 0
    ? effortLabelOf(choices, effective, tr('providerDefault'))
    : activeChoice?.label ?? effortLabelOf(choices, effective, tr('providerDefault'))
  const tierVars = tierVarsFor(valueT)
  const busy = state.pending !== null || state.status === 'selecting' || submitting
  const isMax = dragPos === null && choices.length > 1 && valueIndex === choices.length - 1

  const close = (restoreFocus = false): void => {
    setOpen(false)
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const commitIndex = (index: number): void => {
    const choice = choices[index]
    if (choice === undefined) return
    uncommitted.current = false
    // While another effort is on its way, the current one still has to be sent to win over it.
    if (choice.effort === effective && !busy) {
      setPreviewIndex(null)
      return
    }
    const seq = ++commitSeq.current
    setPreviewIndex(index)
    setSubmitting(true)
    const selection: ModelSelection = {
      provider: current.provider,
      model: current.model,
      ...(choice.effort === undefined ? {} : { reasoningEffort: choice.effort }),
    }
    void select(selection)
      .then((result) => {
        if (seq !== commitSeq.current) return
        if (result === undefined) {
          setPreviewIndex(null)
          return
        }
        if (!result.ok) {
          setPreviewIndex(null)
          toastSeq.current += 1
          setToast({
            seq: toastSeq.current,
            text: `${result.error.code}: ${result.error.message}`,
          })
        }
      })
      .catch((cause: unknown) => {
        if (seq !== commitSeq.current) return
        setPreviewIndex(null)
        toastSeq.current += 1
        setToast({
          seq: toastSeq.current,
          text: cause instanceof Error ? cause.message : String(cause),
        })
      })
      .finally(() => {
        if (seq === commitSeq.current) setSubmitting(false)
      })
  }

  const posFromPointer = (clientX: number): number | null => {
    const wrap = sliderWrapRef.current
    if (wrap === null) return null
    const rect = wrap.getBoundingClientRect()
    const usable = rect.width - 24
    if (usable <= 0) return null
    return magneticDetent((clientX - rect.left - 12) / usable, choices.length)
  }

  const onTriggerClick = (event: MouseEvent<HTMLButtonElement>): void => {
    if (event.shiftKey) {
      if (choices.length <= 1) return
      if (state.pending !== null && (state.pending.provider !== current.provider || state.pending.model !== current.model)) return
      const baseEffort = previewIndex !== null
        ? choices[valueIndex]?.effort
        : state.pending !== null
          ? state.pending.reasoningEffort
          : effective
      const next = cycleEffortChoice(choices, baseEffort, 1)
      if (next !== undefined) {
        const nextIndex = choices.indexOf(next)
        if (nextIndex >= 0) {
          setSelectionFocus(true)
          commitIndex(nextIndex)
        }
      }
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

  const onRangePointerDown = (event: PointerEvent<HTMLInputElement>): void => {
    if (choices.length <= 1) return
    uncommitted.current = true
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* pointer already released */ }
    const nextPos = posFromPointer(event.clientX) ?? valueT
    setDragPos(nextPos)
    setPreviewIndex(indexFromPos(nextPos, choices.length))
  }

  const onRangePointerMove = (event: PointerEvent<HTMLInputElement>): void => {
    if (dragPos === null) return
    const nextPos = posFromPointer(event.clientX)
    if (nextPos === null) return
    setDragPos(nextPos)
    setPreviewIndex(indexFromPos(nextPos, choices.length))
  }

  const onRangePointerUp = (event: PointerEvent<HTMLInputElement>): void => {
    if (dragPos === null) return
    try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch { /* pointer already released */ }
    const finalPos = posFromPointer(event.clientX) ?? dragPos
    setDragPos(null)
    commitIndex(indexFromPos(finalPos, choices.length))
  }

  const onRangePointerCancel = (): void => {
    uncommitted.current = false
    setDragPos(null)
    setPreviewIndex(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing || !open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (rootRef.current?.contains(event.relatedTarget) === true
      || menuRef.current?.contains(event.relatedTarget) === true) return
    close()
  }

  /**
   * WebKit does not focus a button on click, and a press on plain popover content focuses the body.
   * Either one would close the popover through onBlur, before the click lands.
   */
  const onMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target as Partial<Element>
    if (open && target.closest?.('input') == null) event.preventDefault()
  }

  const showEndsOnly = choices.length > 6
  const scaleItems = showEndsOnly
    ? [
        { choice: choices[0]!, index: 0, edge: 'start' as const },
        { choice: choices[choices.length - 1]!, index: choices.length - 1, edge: 'end' as const },
      ]
    : choices.map((choice, index) => ({
        choice,
        index,
        edge: index === 0 ? 'start' as const : index === choices.length - 1 ? 'end' as const : undefined,
      }))

  return (
    <div
      ref={rootRef}
      className={css.root}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      onMouseDown={onMouseDown}
    >
      <Tooltip label={keys === '' ? tr('tooltip') : tr('tooltipKeys', { keys })} side="top" delayMs={500} portal>
        <button
          ref={triggerRef}
          type="button"
          className={css.trigger}
          style={{ ...anchorStyle, ...tierVars }}
          aria-label={tr('ariaLabel', { label: displayLabel })}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          aria-busy={busy}
          data-open={open ? '' : undefined}
          data-selection-focus={selectionFocus ? '' : undefined}
          onBlur={() => { setSelectionFocus(false) }}
          onClick={onTriggerClick}
        >
          <IconThinkOutlineRegular size={14} className={css.icon} />
          <span className={css.label}>{displayLabel}</span>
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
            style={{ ...anchorStyle, ...tierVars }}
            role="dialog"
            aria-label={tr('title')}
            aria-busy={state.status === 'loading' || busy}
          >
            <div className={css.head}>
              <span className={css.headMain}>
                <IconThinkOutlineRegular size={15} className={css.headIcon} />
                <span className={css.title}>{tr('title')}</span>
              </span>
              <span key={displayLabel} className={css.valuePill}>{displayLabel}</span>
            </div>

            <div
              ref={sliderWrapRef}
              className={css.slider}
              data-dragging={dragPos !== null ? '' : undefined}
              data-disabled={choices.length <= 1 ? '' : undefined}
              data-max={isMax ? '' : undefined}
              style={{ '--bundsh-effort-pos': pos } as CSSProperties}
            >
              <div className={css.track} aria-hidden="true" />
              {choices.map((choice, index) => {
                const tickT = choices.length > 1 ? index / (choices.length - 1) : 0
                return (
                  <span
                    key={choice.key}
                    className={css.tick}
                    data-passed={index <= valueIndex ? '' : undefined}
                    data-current={index === valueIndex ? '' : undefined}
                    style={{
                      '--bundsh-tick': tickT,
                      '--bundsh-tick-color': tierColor(tickT),
                    } as CSSProperties}
                    aria-hidden="true"
                  />
                )
              })}
              <div className={css.thumb} aria-hidden="true">
                <span key={valueIndex} className={css.thumbCore} />
              </div>
              <span key={`burst-${valueIndex}`} className={css.burst} aria-hidden="true" />
              <input
                ref={rangeRef}
                type="range"
                className={css.range}
                aria-label={tr('title')}
                min={0}
                max={Math.max(0, choices.length - 1)}
                step={1}
                value={valueIndex}
                aria-valuetext={displayLabel}
                aria-description={choices[valueIndex]?.description}
                disabled={choices.length <= 1}
                onChange={(event) => {
                  if (dragPos !== null) return
                  uncommitted.current = true
                  setPreviewIndex(Number(event.currentTarget.value))
                }}
                onBlur={(event) => {
                  if (uncommitted.current) commitIndex(Number(event.currentTarget.value))
                }}
                onPointerDown={onRangePointerDown}
                onPointerMove={onRangePointerMove}
                onPointerUp={onRangePointerUp}
                onPointerCancel={onRangePointerCancel}
                onKeyUp={(event) => {
                  if (
                    event.key === 'ArrowLeft'
                    || event.key === 'ArrowRight'
                    || event.key === 'ArrowUp'
                    || event.key === 'ArrowDown'
                    || event.key === 'Home'
                    || event.key === 'End'
                    || event.key === 'PageUp'
                    || event.key === 'PageDown'
                  ) {
                    commitIndex(Number(event.currentTarget.value))
                  }
                }}
              />
            </div>

            <div className={css.scale} data-many={showEndsOnly ? '' : undefined}>
              {scaleItems.map(({ choice, index, edge }) => {
                const tickT = choices.length > 1 ? index / (choices.length - 1) : 0
                return (
                  <Tooltip key={choice.key} label={choice.description ?? ''} disabled={!choice.description} side="top" delayMs={500} maxWidth={320} portal>
                  <button
                    type="button"
                    className={css.scaleLabel}
                    aria-description={choice.description}
                    data-current={index === valueIndex ? '' : undefined}
                    data-edge={edge}
                    data-below={choice.effort === undefined && choices.length > 4 ? '' : undefined}
                    style={{ '--bundsh-tick': tickT } as CSSProperties}
                    disabled={choices.length <= 1}
                    onClick={() => { commitIndex(index) }}
                  >
                    {choice.label}
                  </button>
                  </Tooltip>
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
