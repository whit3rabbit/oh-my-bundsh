import type { KeyboardEvent, MouseEvent, MutableRefObject, ReactNode } from 'react'
import type { RewriteAction, SelectionSettings } from '../../shared/selection-settings.ts'
import type { PendingReference } from '../sidechat/conversation-draft.ts'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import clsx from 'clsx'
/**
 * The menu over a text selection in the editor: insert into the conversation,
 * translate, or rewrite. The menu never touches the composer draft or the
 * document itself: inserting goes through the handler the page installs, and a
 * rewrite changes the editor only after the reader accepted its diff.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { selectionPrompt, selectionSettingsOf } from '../../shared/selection-settings.ts'
import { diffLines } from '../diff/rows.ts'
import { t } from '../locales/index.ts'
import { call } from '../shell/api.ts'
import { useViewportSize } from '../shell/breakpoints.ts'
import { isLikelyImeKey } from '../shell/ime-guard.ts'
import { arrowStep, Chip, LoadingIndicator, MenuSurface } from '../ui/index.ts'
import css from './selection-actions.module.css'

/** One insert decision, for the page to carry out. */
export interface SelectionInsertInput {
  readonly target: 'main' | 'side'
  readonly sessionId: string
  /** Compact chip metadata; full text is expanded only on send. */
  readonly reference: PendingReference
}

/** The page-installed insert callback; `false` means "refused". */
export type SelectionInsertHandler = (input: SelectionInsertInput) => boolean | Promise<boolean>

/** Core and lazy editor bundles inline this module independently; only the page owns bridge state. */
interface SelectionBridgeState {
  onInsert: SelectionInsertHandler | undefined
  /** Whether a side conversation can be started. */
  sideChat: (() => boolean) | undefined
  listeners: Set<() => void>
  settings: SelectionSettings
  language?: () => string
}
const SELECTION_BRIDGE_KEY = Symbol.for('@bundsh/sidebar.selection-bridge')

function selectionBridge(): SelectionBridgeState {
  const page = globalThis as typeof globalThis & { [SELECTION_BRIDGE_KEY]?: SelectionBridgeState }
  return page[SELECTION_BRIDGE_KEY] ??= {
    onInsert: undefined,
    sideChat: undefined,
    listeners: new Set(),
    settings: selectionSettingsOf({}),
  }
}

/** Install (or clear) what "insert" does. */
export function setSelectionInsertHandler(handler?: SelectionInsertHandler, sideChat?: () => boolean): void {
  const bridge = selectionBridge()
  bridge.onInsert = handler
  bridge.sideChat = sideChat
}

/** The live document is page-owned so lazy editor and core never diverge. */
export function setSelectionMenuSettings(settings: SelectionSettings, language: () => string): void {
  const bridge = selectionBridge()
  bridge.settings = settings
  bridge.language = language
  for (const listener of [...bridge.listeners]) listener()
}
function subscribeSettings(listener: () => void): () => void {
  const { listeners } = selectionBridge()
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function useSelectionMenuSettings(): SelectionSettings {
  return useSyncExternalStore(subscribeSettings, () => selectionBridge().settings, () => selectionBridge().settings)
}

/** A failure that can be retried from the compact error line. */
interface SelectionFailure {
  readonly message: string
  readonly retry?: () => void
}

/** One quick-edit chip derived from the persisted rewrite action list. */
interface RewriteChip {
  readonly id: string
  readonly label: string
  readonly prompt: string
}

type SelectionPanel = 'main' | 'edit' | 'translate' | 'diff'

function failureMessageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error)
}

const REWRITE_LABEL_KEYS = {
  expand: 'selectionExpand',
  humanize: 'selectionHumanize',
  shorten: 'selectionShorten',
  continue: 'selectionContinue',
} as const satisfies Record<RewriteAction, string>

function rewriteChipsOf(settings: SelectionSettings): RewriteChip[] {
  const chips: RewriteChip[] = []
  for (const id of settings.rewriteOrder) {
    if (settings.disabled[id] === true)
      continue
    const custom = settings.customActions.find(action => action.id === id)
    const prompt = selectionPrompt(settings, id).trim()
    if (prompt === '')
      continue
    const label = custom?.name ?? (id in REWRITE_LABEL_KEYS
      ? t(REWRITE_LABEL_KEYS[id as RewriteAction])
      : id)
    chips.push({ id, label, prompt })
  }
  return chips
}

/** One menu anchor (viewport coordinates, like `SelectionPopup`). */
interface SelectionActionMenuProps {
  readonly sessionId: string
  readonly selection: string
  /** What an insert puts in the conversation, with its source. */
  readonly reference: PendingReference
  readonly left: number
  readonly top: number
  /** Lower viewport edge of the selection band; prevents below-placement from covering multi-line selections. */
  readonly bottom?: number
  /** Apply an accepted rewrite. Absent where the document cannot be edited, which hides Rewrite. */
  readonly applyRewrite?: (text: string) => boolean
  /** Return focus to the owning editor when a result panel steps back. */
  readonly restoreFocus?: () => void
  onClose?: () => void
  /** The hook's whole-surface ref, so its outside-click guard keeps the menu. */
  readonly containerRef?: MutableRefObject<HTMLElement | null>
}

/** The menu, which the editor renders in a portal. */
export function SelectionActionMenu(props: SelectionActionMenuProps): ReactNode {
  const { sessionId, selection, reference, left, top, bottom } = props
  const settings = useSelectionMenuSettings()
  const viewport = useViewportSize()
  const [panel, setPanel] = useState<SelectionPanel>('main')
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<SelectionFailure | null>(null)
  const [translation, setTranslation] = useState<string | null>(null)
  const [diff, setDiff] = useState<{ readonly before: string, readonly after: string } | null>(null)
  const [instruction, setInstruction] = useState('')
  const [selectedChip, setSelectedChip] = useState<string | null>(null)
  const [measuredWidth, setMeasuredWidth] = useState(0)
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const barRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const busyRef = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const chips = useMemo(() => rewriteChipsOf(settings), [settings])
  const diffRows = useMemo(() => diff === null
    ? []
    : diffLines(diff.before, diff.after), [diff])

  useEffect(() => () => { controller.current?.abort() }, [])

  // Attach the portal surface ref the selection-popup hook's dismissal guards read.
  const attachRef = useCallback((element: HTMLDivElement | null): void => {
    surfaceRef.current = element
    if (props.containerRef !== undefined)
      props.containerRef.current = element
  }, [props.containerRef])

  // Focus the active surface once (never on an editor's initial selection,
  // where the document must keep focus for Backspace/Delete).
  useEffect(() => {
    const root = surfaceRef.current
    if (root === null)
      return
    if (panel === 'edit') {
      const input = inputRef.current ?? root.querySelector<HTMLInputElement>('input')
      input?.focus({ preventScroll: true })
      return
    }
    if (panel === 'translate' || panel === 'diff') {
      root.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [panel])

  // Measure the compact pill so viewport clamping centers the real width; a
  // result panel uses the fixed 320px card width.
  useLayoutEffect(() => {
    if (panel !== 'main')
      return
    const bar = barRef.current
    if (bar === null)
      return
    const width = bar.getBoundingClientRect().width || bar.offsetWidth || 0
    if (width > 0 && Math.abs(width - measuredWidth) > 0.5)
      setMeasuredWidth(width)
  }, [
    panel,
    viewport.width,
    busy,
    measuredWidth,
    chips,
    settings,
  ])

  const selTop = Math.max(8, Math.min(top, viewport.height - 56))
  const selBottom = Math.max(selTop, Math.min(bottom ?? top, viewport.height - 8))
  const aboveHeight = Math.max(0, selTop - 16)
  const belowHeight = Math.max(0, viewport.height - selBottom - 16)
  const desiredHeight = panel === 'translate' || panel === 'diff'
    ? 320
    : panel === 'edit'
      ? 140
      : 40
  const fullViewportSelection = aboveHeight < 64 && belowHeight < 64
  const placeBelow = fullViewportSelection
    || (aboveHeight < desiredHeight && (belowHeight >= desiredHeight || belowHeight > aboveHeight))
  const menuTop = fullViewportSelection
    ? Math.max(8, viewport.height - Math.min(desiredHeight, viewport.height - 16) - 8)
    : placeBelow
      ? Math.min(selBottom, viewport.height - 56)
      : selTop
  const availableHeight = Math.max(
    48,
    fullViewportSelection
      ? viewport.height - menuTop - 16
      : placeBelow
        ? belowHeight
        : aboveHeight,
  )
  const panelWidth = panel === 'edit'
    ? Math.min(400, Math.max(0, viewport.width - 16))
    : Math.min(320, Math.max(0, viewport.width - 16))
  const widthForClamp = panel === 'main'
    ? Math.min(measuredWidth > 0
        ? measuredWidth
        : 260, Math.max(0, viewport.width - 16))
    : panelWidth
  const half = widthForClamp / 2
  const menuLeft = Math.min(
    Math.max(left, half + 8),
    Math.max(half + 8, viewport.width - half - 8),
  )

  const translateEnabled = !settings.disabled.translate
  const editEnabled = !settings.disabled.rewrite && props.applyRewrite !== undefined
  const hasInsertMain = !settings.disabled.insertMain
  const hasInsertSide = !settings.disabled.insertSide && selectionBridge().sideChat?.() === true
  const visibleMid = settings.menuOrder.filter(id => (id === 'translate'
    ? translateEnabled
    : editEnabled))
  if (!settings.enabled || (!hasInsertMain && !hasInsertSide && visibleMid.length === 0))
    return null
  if (panel === 'edit' && !editEnabled)
    return null
  if (panel === 'translate' && (!translateEnabled || translation === null))
    return null

  const retryFailure = (): void => {
    const retry = failure?.retry
    setFailure(null)
    retry?.()
  }

  const runInsert = async (id: 'insertMain' | 'insertSide'): Promise<void> => {
    if (busyRef.current)
      return
    busyRef.current = true
    setBusy(id)
    setFailure(null)
    try {
      const result = await selectionBridge().onInsert?.({
        sessionId,
        reference,
        target: id === 'insertSide'
          ? 'side'
          : 'main',
      })
      if (result !== true)
        throw new Error(t('selectionInsertFailed'))
      props.onClose?.()
    }
    catch (error) {
      setFailure({
        message: failureMessageOf(error),
        retry: () => { void runInsert(id) },
      })
    }
    finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  const startTranslate = async (): Promise<void> => {
    if (busyRef.current)
      return
    busyRef.current = true
    setBusy('translate')
    setFailure(null)
    const abort = new AbortController()
    controller.current = abort
    try {
      const route = settings.translationModel
      const slash = route.indexOf('/')
      const result = await call<{ text: string }>('selection.translate', {
        sessionId,
        text: selection,
        language: settings.translationLanguage || selectionBridge().language?.() || navigator.language,
        ...(slash < 1
          ? {}
          : {
              model: {
                provider: route.slice(0, slash),
                model: route.slice(slash + 1),
              },
            }),
      }, abort.signal)
      if (!abort.signal.aborted) {
        setTranslation(result.text)
        setPanel('translate')
      }
    }
    catch (error) {
      if (!abort.signal.aborted) {
        setFailure({
          message: failureMessageOf(error),
          retry: () => { void startTranslate() },
        })
      }
    }
    finally {
      if (controller.current === abort)
        controller.current = null
      busyRef.current = false
      setBusy(null)
    }
  }

  const openEdit = (): void => {
    setFailure(null)
    setInstruction('')
    setSelectedChip(null)
    setPanel('edit')
  }

  const confirmEdit = async (): Promise<void> => {
    if (busyRef.current)
      return
    const typed = instruction.trim()
    const chip = selectedChip === null
      ? undefined
      : chips.find(item => item.id === selectedChip)
    if (selectedChip !== null && chip === undefined)
      return
    if (chip === undefined && typed === '')
      return
    const parts: string[] = []
    if (chip !== undefined)
      parts.push(chip.prompt)
    if (typed !== '')
      parts.push(typed)
    const prompt = parts.join('\n\n').slice(0, 8192)
    busyRef.current = true
    setBusy('rewrite')
    setFailure(null)
    const abort = new AbortController()
    controller.current = abort
    try {
      const result = await call<{ text: string }>('selection.rewrite', { sessionId, text: selection, instruction: prompt }, abort.signal)
      if (!abort.signal.aborted) {
        setDiff({ before: selection, after: result.text })
        setPanel('diff')
      }
    }
    catch (error) {
      if (!abort.signal.aborted) {
        setFailure({
          message: failureMessageOf(error),
          retry: () => { void confirmEdit() },
        })
      }
    }
    finally {
      if (controller.current === abort)
        controller.current = null
      busyRef.current = false
      setBusy(null)
    }
  }

  const backToMain = (): void => {
    setPanel('main')
    setTranslation(null)
    setDiff(null)
    setFailure(null)
    props.restoreFocus?.()
  }

  const acceptDiff = (): void => {
    if (diff === null || props.applyRewrite === undefined || busyRef.current)
      return
    if (!props.applyRewrite(diff.after)) {
      setFailure({
        message: t('selectionFailed'),
      })
      return
    }
    setDiff(null)
    props.onClose?.()
  }

  const rejectDiff = (): void => {
    setDiff(null)
    props.onClose?.()
  }

  const editKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || isLikelyImeKey(event.nativeEvent))
      return
    event.preventDefault()
    if (busy === null && (instruction.trim() !== '' || selectedChip !== null))
      void confirmEdit()
  }

  const errorNode = (className?: string): ReactNode => failure === null
    ? null
    : (
        <div className={clsx(css.error, className)} role="alert" data-selection-error>
          <span className={css.errorText}>{failure.message}</span>
          {failure.retry === undefined
            ? null
            : (
                <Button variant="outline" size="sm" onClick={retryFailure} data-selection-retry>{t('retry')}</Button>
              )}
        </div>
      )

  const pillButton = (id: string, label: string, onClick: () => void): ReactNode => {
    if (busy === id) {
      return (
        <Button
          key={id}
          variant="ghost"
          size="sm"
          className={css.pillLoading}
          data-selection-action={id}
          aria-busy={true}
          aria-disabled={true}
          onClick={onClick}
        >
          <LoadingIndicator inline size={12} label="" role="presentation" />
          <span>{label}</span>
        </Button>
      )
    }
    return (
      <button
        key={id}
        type="button"
        className={css.pillAction}
        data-selection-action={id}
        disabled={busy !== null}
        onClick={onClick}
      >
        <span>{label}</span>
      </button>
    )
  }

  const editCanConfirm = (instruction.trim() !== '' || selectedChip !== null) && busy === null

  return (
    <div
      ref={attachRef}
      className={clsx(css.floating, placeBelow ? css.below : css.above)}
      style={{ left: menuLeft, top: menuTop }}
      data-selection-menu=""
      data-selection-panel={panel}
      data-selection-placement={placeBelow ? 'below' : 'above'}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape' || isLikelyImeKey(event.nativeEvent))
          return
        event.preventDefault()
        props.onClose?.()
      }}
      onMouseDown={(event: MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement
        // Keep CodeMirror focused for Backspace/Delete when an action is
        // clicked; inputs still receive focus and result text stays selectable.
        if (target.closest('input') !== null)
          return
        if (target.closest('[data-selection-translation], [data-selection-diff]') !== null)
          return
        event.preventDefault()
      }}
    >
      {panel === 'main' && (
        <>
          <div
            ref={barRef}
            className={css.pillBar}
            role="toolbar"
            aria-label={t('selectionMenu')}
            aria-keyshortcuts="Alt+F10"
            onKeyDown={(event) => {
              const step = arrowStep(event, 'x')
              const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('button')]
              if (step !== undefined)
                buttons[(buttons.indexOf(document.activeElement as HTMLElement) + step + buttons.length) % buttons.length]?.focus()
            }}
          >
            {hasInsertMain && pillButton('insertMain', t('selectionInsertMain'), () => { void runInsert('insertMain') })}
            {hasInsertSide && pillButton('insertSide', t('selectionInsertSide'), () => { void runInsert('insertSide') })}
            {settings.menuOrder.map(id => id === 'translate'
              ? (translateEnabled
                  ? pillButton('translate', t('selectionTranslate'), () => { void startTranslate() })
                  : null)
              : (editEnabled
                  ? pillButton('rewrite', t('selectionRewrite'), openEdit)
                  : null))}
          </div>
          {errorNode(css.errorCard)}
        </>
      )}
      {panel === 'edit' && (
        <MenuSurface
          role="dialog"
          aria-label={t('selectionRewrite')}
          className={clsx(css.panel, css.editPanel)}
          style={{ width: panelWidth, maxHeight: availableHeight, borderRadius: 'var(--dsw-radius-lg)' }}
          data-selection-edit=""
        >
          <div className={css.editRow}>
            <Input
              ref={inputRef}
              className={css.editInput}
              value={instruction}
              onChange={(event) => {
                setInstruction(event.target.value); if (failure !== null)
                  setFailure(null)
              }}
              onKeyDown={editKeyDown}
              placeholder={t('selectionEditPlaceholder')}
              aria-label={t('selectionEditPlaceholder')}
              disabled={busy !== null}
              maxLength={8192}
              data-selection-edit-input=""
            />
            <Button
              variant="primary"
              size="sm"
              disabled={!editCanConfirm}
              aria-busy={busy === 'rewrite'
                ? true
                : undefined}
              onClick={() => { void confirmEdit() }}
              data-selection-edit-confirm=""
            >
              {busy === 'rewrite' && <LoadingIndicator inline size={12} label="" role="presentation" />}
              {t('selectionConfirm')}
            </Button>
          </div>
          {chips.length > 0 && (
            <div className={css.chips} role="group" aria-label={t('selectionMenu')}>
              {chips.map(chip => (
                <Chip
                  key={chip.id}
                  active={selectedChip === chip.id}
                  disabled={busy !== null}
                  title={chip.label}
                  data-selection-edit-chip={chip.id}
                  onClick={() => {
                    setSelectedChip(current => current === chip.id
                      ? null
                      : chip.id)
                    if (failure !== null)
                      setFailure(null)
                  }}
                >
                  {chip.label}
                </Chip>
              ))}
            </div>
          )}
          {errorNode()}
        </MenuSurface>
      )}
      {panel === 'translate' && translation !== null && (
        <MenuSurface
          role="dialog"
          aria-label={t('selectionTranslate')}
          className={clsx(css.panel, css.resultView)}
          style={{ width: panelWidth, maxHeight: availableHeight, borderRadius: 'var(--dsw-radius-lg)' }}
          data-selection-translation-view=""
        >
          <div className={css.translation} data-selection-translation tabIndex={0}>{translation}</div>
          <div className={css.resultFooter} data-selection-translation-footer>
            <Button variant="outline" size="sm" onClick={backToMain} data-selection-translation-back="">{t('selectionBack')}</Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(translation).catch((error) => {
                  setFailure({
                    message: failureMessageOf(error),
                  })
                })
              }}
              data-selection-translation-copy=""
            >
              {t('copy')}
            </Button>
          </div>
          {errorNode()}
        </MenuSurface>
      )}
      {panel === 'diff' && diff !== null && (
        <MenuSurface
          role="dialog"
          aria-label={t('selectionRewrite')}
          className={clsx(css.panel, css.resultView)}
          style={{ width: panelWidth, maxHeight: availableHeight, borderRadius: 'var(--dsw-radius-lg)' }}
          data-selection-diff-view=""
        >
          <div className={css.diff} data-selection-diff tabIndex={0}>
            {diffRows.map((row, index) => {
              const kind = row.kind === 'context'
                ? 'context'
                : row.kind === 'add' || (row.kind === 'mod' && row.oldLine === undefined)
                  ? 'add'
                  : 'del'
              return (
                <div key={index} className={clsx(css.diffRow, kind === 'del' && css.diffDel, kind === 'add' && css.diffAdd, kind === 'context' && css.diffContext)} data-diff-kind={kind}>
                  <span className={css.diffSign} aria-hidden="true">
                    {kind === 'del'
                      ? '-'
                      : kind === 'add'
                        ? '+'
                        : ' '}
                  </span>
                  <span className={css.diffText}>{row.text}</span>
                </div>
              )
            })}
          </div>
          <div className={css.resultFooter} data-selection-diff-footer>
            <Button variant="outline" size="sm" onClick={rejectDiff} data-selection-diff-reject="">{t('selectionReject')}</Button>
            <Button variant="primary" size="sm" onClick={acceptDiff} data-selection-diff-accept="">{t('selectionAccept')}</Button>
          </div>
          {errorNode()}
        </MenuSurface>
      )}
    </div>
  )
}
