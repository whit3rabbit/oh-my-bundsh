/**
 * Compact model catalog picker used in Settings and the plan review panel.
 */

import {
  useEffect, useId, useMemo, useRef, useState,
  type FocusEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent,
} from 'react'
import type { SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelSelectionConfig } from '../shared.ts'
import type { LocaleKey } from './locales.ts'
import { IconCheck, IconChevronDown, IconChevronRight } from './UiGlyphs.tsx'
import {
  filterModelGroups,
  type ModelEffortLike,
  type ModelEntryLike,
  type ModelGroupLike,
} from './picker-filter.ts'
import css from './ModelPicker.module.css'

export {
  filterModelGroups,
  type ModelEffortLike,
  type ModelEntryLike,
  type ModelGroupLike,
}

export interface ModelCatalogLike {
  readonly default?: ModelSelectionConfig
  readonly groups: readonly ModelGroupLike[]
}

/** Catalog and current-selection access supplied by the plugin entry. */
export interface ModelCatalogAccess {
  loadCatalog: () => Promise<ModelCatalogLike>
  currentSelection: (sessionId: SessionId) => ModelSelectionConfig | undefined
}

export interface ModelPickerProps {
  sessionId: SessionId | undefined
  access: ModelCatalogAccess
  value: ModelSelectionConfig | undefined
  onChange: (next: ModelSelectionConfig) => void
  t: (key: LocaleKey, params?: Record<string, string>) => string
  disabled?: boolean
  className?: string
  placement?: 'top' | 'bottom'
  /** What the model is for, when several pickers are on a page. */
  purpose?: string
}

type Pane = 'root' | 'model' | 'effort'

interface EffortChoice {
  key: string
  effort: string | undefined
  label: string
  description?: string
}

export function ModelPicker({
  sessionId, access, value, onChange, t, disabled, className,
  placement = 'bottom', purpose,
}: ModelPickerProps) {
  const [catalog, setCatalog] = useState<ModelCatalogLike | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<Pane>('root')
  const [searchQuery, setSearchQuery] = useState('')
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const disabledRef = useRef(disabled)
  const id = useId()

  valueRef.current = value
  onChangeRef.current = onChange
  disabledRef.current = disabled

  const seedFromCurrent = (current: ModelSelectionConfig | undefined): void => {
    if (disabledRef.current) return
    if (valueRef.current !== undefined) return
    if (current === undefined || !current.provider || !current.model) return
    onChangeRef.current({
      provider: current.provider,
      model: current.model,
      ...(current.reasoningEffort === undefined ? {} : { reasoningEffort: current.reasoningEffort }),
    })
  }

  const loadSeqRef = useRef(0)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const load = (): void => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    setError(null)
    void access.loadCatalog().then((next) => {
      if (!mountedRef.current || seq !== loadSeqRef.current) return
      setCatalog(next)
      setLoading(false)
      const current = sessionId === undefined ? undefined : access.currentSelection(sessionId)
      seedFromCurrent(current ?? next.default)
    }).catch((cause: unknown) => {
      if (!mountedRef.current || seq !== loadSeqRef.current) return
      setLoading(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  useEffect(() => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    setError(null)
    void access.loadCatalog().then((next) => {
      if (!mountedRef.current || seq !== loadSeqRef.current) return
      setLoading(false)
      setCatalog(next)
      const current = sessionId === undefined ? undefined : access.currentSelection(sessionId)
      seedFromCurrent(current ?? next.default)
    }).catch((cause: unknown) => {
      if (!mountedRef.current || seq !== loadSeqRef.current) return
      setLoading(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }, [sessionId, access])

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setPane('root')
      }
    }
    document.addEventListener('mousedown', closeOutside)
    return () => { document.removeEventListener('mousedown', closeOutside) }
  }, [open])

  const choices = useMemo(() => {
    if (catalog === null) return []
    return catalog.groups.flatMap(group => group.models.map(model => ({
      provider: group.id,
      providerName: group.name,
      model: model.id,
      modelName: model.name,
      description: model.description,
      reasoning: model.reasoning,
    })))
  }, [catalog])

  const groups = catalog?.groups ?? []
  const filteredGroups = useMemo(
    () => filterModelGroups(groups, searchQuery),
    [groups, searchQuery],
  )
  const filteredModelCount = filteredGroups.reduce((count, group) => count + group.models.length, 0)
  const selected = choices.find(choice => choice.provider === value?.provider && choice.model === value?.model)
  const reasoning = selected?.reasoning
  const effectiveEffort = value?.reasoningEffort ?? reasoning?.defaultEffort
  const effortLabel = reasoning === undefined
    ? undefined
    : effectiveEffort === undefined
      ? t('effortDefault')
      : reasoning.efforts.find(level => level.id === effectiveEffort)?.name ?? effectiveEffort

  // Not memoized: `t` stays the same function when the language changes.
  const effortChoices: readonly EffortChoice[] = reasoning === undefined ? [] : [
    ...(reasoning.defaultEffort === undefined
      ? [{ key: 'provider-default', effort: undefined, label: t('effortDefault') }]
      : []),
    ...reasoning.efforts.map(effort => ({
      key: `effort:${effort.id}`,
      effort: effort.id,
      label: effort.name,
      ...(effort.description === undefined ? {} : { description: effort.description }),
    })),
  ]

  const close = (restoreFocus = false): void => {
    setOpen(false)
    setPane('root')
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const show = (): void => {
    setPane('root')
    setOpen(true)
    load()
  }

  /** The row that had the focus is gone with its pane, and without the focus in here no key reaches the menu. */
  const shownPane = useRef<Pane>('root')
  useEffect(() => {
    const before = shownPane.current
    shownPane.current = pane
    // The list of models puts the focus in its search box.
    if (!open || pane === before || pane === 'model') return
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null)
    const wanted = pane === 'effort' ? items.find(item => item.getAttribute('aria-checked') === 'true') : items[before === 'effort' ? 1 : 0]
    ;(wanted ?? items[0])?.focus()
  }, [open, pane])

  const moveFocus = (offset: number): void => {
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null)
    if (items.length === 0) return
    const active = items.findIndex(item => item === document.activeElement)
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      if (pane !== 'root') setPane('root')
      else close(true)
      return
    }
    if (!open) return
    // Down leaves the search box for the list. Its other keys belong to the text.
    if (event.target instanceof HTMLInputElement && event.key !== 'ArrowDown') return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return
    close()
  }

  /**
   * WebKit does not focus a button on click, and a press on plain menu content focuses the body.
   * Either one would close the menu through onBlur, before the click lands.
   */
  const onMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (open && (event.target as Partial<Element>).closest?.('input') == null) event.preventDefault()
  }

  const chooseModel = (provider: string, model: string): void => {
    const row = choices.find(choice => choice.provider === provider && choice.model === model)
    const defaultEffort = row?.reasoning?.defaultEffort
    onChange({
      provider,
      model,
      ...(defaultEffort === undefined ? {} : { reasoningEffort: defaultEffort }),
    })
    close(true)
  }

  const chooseEffort = (effort: string | undefined): void => {
    if (value === undefined) return
    onChange({
      provider: value.provider,
      model: value.model,
      ...(effort === undefined ? {} : { reasoningEffort: effort }),
    })
    close(true)
  }

  const modelLabel = selected?.modelName ?? (value !== undefined ? `${value.provider}/${value.model}` : t('triggerFallback'))
  const triggerAria = selected === undefined && value === undefined
    ? t('triggerSelectAria')
    : effortLabel === undefined
      ? modelLabel
      : `${modelLabel} · ${effortLabel}`

  itemRefs.current = []
  let itemIndex = 0
  const itemRef = () => {
    const at = itemIndex++
    return (node: HTMLButtonElement | null) => { itemRefs.current[at] = node }
  }

  const menuClass = placement === 'top'
    ? `${css.menu} ${css.menuTop}`
    : `${css.menu} ${css.menuBottom}`

  return (
    <div
      ref={rootRef}
      className={[css.root, placement === 'top' && css.rootTop, className].filter(Boolean).join(' ')}
      onKeyDown={onRootKeyDown}
      onBlur={onBlur}
      onMouseDown={onMouseDown}
    >
      <button
        ref={triggerRef}
        type="button"
        className={css.trigger}
        aria-label={purpose === undefined ? triggerAria : `${purpose}: ${triggerAria}`}
        aria-haspopup={pane === 'model' ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        title={triggerAria}
        disabled={disabled}
        onClick={() => {
          if (open) close()
          else show()
        }}
      >
        <span className={css.triggerLabel}>{modelLabel}</span>
        {effortLabel !== undefined && <span className={css.triggerEffort}>{effortLabel}</span>}
        <IconChevronDown className={[css.chevron, open ? css.chevronOpen : ''].filter(Boolean).join(' ')} />
      </button>

      {open && (
        <div
          id={`${id}-menu`}
          className={menuClass}
          role={pane === 'model' ? 'dialog' : 'menu'}
          aria-label={pane === 'model' ? t('modelLabel') : t('menuAria')}
          aria-busy={loading}
        >
          {pane === 'root' && (
            <>
              <button
                ref={itemRef()}
                type="button"
                role="menuitem"
                className={css.cell}
                onClick={() => { setSearchQuery(''); setPane('model') }}
              >
                <span className={css.cellLabel}>{t('modelLabel')}</span>
                <span className={css.cellValue}>{modelLabel}</span>
                <IconChevronRight className={css.cellChevron} />
              </button>
              {reasoning !== undefined && (
                <button
                  ref={itemRef()}
                  type="button"
                  role="menuitem"
                  className={css.cell}
                  onClick={() => { setPane('effort') }}
                >
                  <span className={css.cellLabel}>{t('effortLabel')}</span>
                  <span className={css.cellValue}>{effortLabel}</span>
                  <IconChevronRight className={css.cellChevron} />
                </button>
              )}
            </>
          )}

          {pane === 'model' && (
            <>
              <input
                autoFocus
                className={css.searchInput}
                type="search"
                disabled={disabled}
                aria-label={t('searchModels')}
                placeholder={t('searchModels')}
                value={searchQuery}
                onChange={(event) => { setSearchQuery(event.currentTarget.value) }}
              />
              {loading && <div className={css.status}>{t('statusLoading')}</div>}
              {error !== null && (
                <div className={css.error}>
                  <span>{t('loadError', { reason: error })}</span>
                  <button type="button" className={css.retry} onClick={load}>{t('retry')}</button>
                </div>
              )}
              <div className={`${css.groups} scrollable`} role="menu" aria-label={t('modelLabel')}>
                {filteredGroups.map((group) => {
                  const headingId = `${id}-${group.id}`
                  return (
                    <section role="group" aria-labelledby={headingId} className={css.group} key={group.id}>
                      <div className={css.groupTitle} id={headingId}>{group.name}</div>
                      {group.models.map((model) => {
                        const isSelected = value?.provider === group.id && value.model === model.id
                        return (
                          <button
                            ref={itemRef()}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            className={css.option}
                            key={model.id}
                            disabled={disabled}
                            onClick={() => { chooseModel(group.id, model.id) }}
                          >
                            <span className={css.optionCopy}>
                              <span className={css.modelName}>{model.name}</span>
                              {model.description !== undefined && (
                                <span className={css.description}>{model.description}</span>
                              )}
                            </span>
                            <span className={css.check}>
                              {isSelected ? <IconCheck /> : null}
                            </span>
                          </button>
                        )
                      })}
                    </section>
                  )
                })}
              </div>
              {!loading && error === null && filteredModelCount === 0 && (
                <div className={css.empty} role="status" aria-live="polite">
                  {searchQuery.trim().length > 0 ? t('noSearchResults') : t('emptyModels')}
                </div>
              )}
            </>
          )}

          {pane === 'effort' && (
            effortChoices.length === 0
              ? <div className={css.empty}>{t('emptyEfforts')}</div>
              : effortChoices.map(level => (
                <button
                  ref={itemRef()}
                  type="button"
                  role="menuitemradio"
                  aria-checked={effectiveEffort === level.effort}
                  className={css.option}
                  key={level.key}
                  disabled={disabled}
                  onClick={() => { chooseEffort(level.effort) }}
                >
                  <span className={css.optionCopy}>
                    <span className={css.modelName}>{level.label}</span>
                    {level.description !== undefined && (
                      <span className={css.description}>{level.description}</span>
                    )}
                  </span>
                  <span className={css.check}>
                    {effectiveEffort === level.effort ? <IconCheck /> : null}
                  </span>
                </button>
              ))
          )}
        </div>
      )}
    </div>
  )
}
