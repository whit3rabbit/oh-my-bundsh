/**
 * Sidebar terminal screen and connection recovery: the engine's `ui-sidebar-terminal/src/client/terminal.tsx`, with gespenst in
 * place of xterm.js. gespenst starts asynchronously, so all that needs a measured cell or the input element waits for it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Terminal } from '@gespenst/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Button, IconPlusOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TerminalViewState, TerminalView } from '@deepseek-ai/dsh-api-terminal-controller/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '../engine/locales.ts'
import '@gespenst/core/style.css'
import css from '../engine/terminal.module.css'
import { TerminalTheme } from '../engine/terminal-theme.ts'
import { TerminalHandBack } from '../engine/TerminalHandBack.tsx'
import { observeImeCommits } from '../engine/terminal-ime.ts'
import { createTerminal, keepSize, setLabel, shareInput } from './emulator.ts'
import emulatorCss from './emulator.module.css'
import { screenReaderMode, TERMINAL, terminalLabel } from './terminal-access.ts'
import type { GhosttyInjected } from './index.ts'

/** Standard sidebar owner share plus terminal model and localized copy. */
export type TerminalBodyProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'sidebarTerminal'> & InjectFace<GhosttyInjected>

/**
 * Render the retained terminal with the application theme.
 * @param props - sidebar occurrence, model lookup and translated copy.
 * @returns the terminal screen and any pending or exceptional state.
 */
export function TerminalBody({ useTabInfo, useTerminal, useTheme, useShortcuts, view, failed, t }: TerminalBodyProps): ReactNode {
  const { tab } = useTabInfo()
  const theme = useTheme(value => value)
  const model = view(tab.id)
  const state = useTerminal(tab.id)
  const label = useShortcuts(rows => terminalLabel(t('title'), rows))
  useEffect(() => model.mount(), [model])
  const openTerminalTab = useCallback(() => {
    tab.actions.openTab('terminal', { replaceTab: true })
  }, [tab.actions])
  const connectTerminal = useCallback(() => { model.connect() }, [model])
  const refreshTerminal = useCallback((): void => { void model.refresh() }, [model])
  if (state === undefined) return null
  const newTerminal = <Button variant="primary" size={state.issue === 'missingTerminal' ? 'md' : 'sm'}
    icon={<span className={css.actionIcon} aria-hidden="true"><IconPlusOutlineRegular /></span>}
    onClick={openTerminalTab}>
    {t('new')}
  </Button>
  if (state.issue === 'missingTerminal') return <section className={css.root} data-sidebar-terminal>
    <div className={css.empty}>
      <svg width="36" height="36" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="22" height="19" rx="3" fill="#17191d" />
        <path d="m8 10 4 4-4 4M15 18h5" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p className={css.emptyMessage} role="alert">{t('missingTerminal')}</p>
      {newTerminal}
    </div>
  </section>
  const error = state.phase === 'disconnected' ? undefined : state.issue === undefined ? state.error ?? state.info?.error : t(state.issue)
  let status: string | undefined
  if (state.phase === 'idle' || state.phase === 'loading') status = t('loading')
  else if (state.phase === 'creating' || state.phase === 'connecting' || state.phase === 'disconnected') status = t(state.phase)
  else if (state.info?.state === 'exited') status = t('exited', { code: String(state.info.exitCode ?? '—') })
  else if (state.info?.state === 'failed') status = t('unavailable')
  else if (state.phase === 'closed') status = t('closed')
  const ended = state.info?.state === 'exited' || state.phase === 'closed'
  const retry = !ended && (state.phase === 'failed' || state.phase === 'disconnected')
  const readOnly = state.phase === 'connected' && state.info?.state === 'running' && !state.writable
  // An Agent terminal the person took over can go back to its Agent until that Agent gives the terminal up.
  const returnable = state.phase === 'connected' && state.info?.state === 'running' && state.info.origin === 'agent'
    && state.info.control === 'user' && state.info.agentReleased !== true
  let retryKey: 'reconnect' | 'retry' = 'retry'
  if (state.phase === 'disconnected') retryKey = 'reconnect'
  return (
    <section className={css.root} data-sidebar-terminal>
      {(status !== undefined || retry || readOnly) && <div className={css.status} role="status">
        {status}
        {readOnly && <>{t('readonly')} <Button variant="outline" size="sm" onClick={connectTerminal}>{t('control')}</Button></>}
        {retry && (state.info === undefined
          ? <Button variant="outline" size="sm" onClick={refreshTerminal}>{t(retryKey)}</Button>
          : <Button variant="outline" size="sm" onClick={connectTerminal}>{t('reconnect')}</Button>)}
        {ended && newTerminal}
      </div>}
      {returnable && <TerminalHandBack model={model} t={t} />}
      {state.info !== undefined && <TerminalScreen state={state} model={model} visible={tab.visible} label={label} theme={theme} failed={failed} />}
      {error !== undefined && <p className={css.error} role="alert">{t('failed', { message: error })}</p>}
    </section>
  )
}

function TerminalScreen({ state, model, visible, label, theme, failed }: {
  state: TerminalViewState
  model: TerminalView
  visible: boolean
  label: string
  theme: ThemeSnapshot
  failed: (error: unknown) => void
}): ReactNode {
  const element = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal>(undefined)
  const layout = useRef<() => void>(undefined)
  const colors = useRef<TerminalTheme>(undefined)
  const lastRevision = useRef(0)
  /** The terminal that has started and is in the page. */
  const [started, setStarted] = useState<Terminal>()
  const spoken = useSyncExternalStore(screenReaderMode.subscribe, screenReaderMode.getSnapshot)
  const fontFamily = terminalFontFamily(theme.fontFamilies.terminal)
  const fontSize = theme.fontSizes.terminal
  const current = useRef({ state, visible, fontFamily, fontSize, label, failed })
  current.current = { state, visible, fontFamily, fontSize, label, failed }

  useLayoutEffect(() => {
    const node = element.current
    if (node === null) return
    setStarted(undefined)
    let measured = { fontFamily: current.current.fontFamily, fontSize: current.current.fontSize, ratio: devicePixelRatio }
    let xterm: Terminal | undefined
    let palette: TerminalTheme | undefined
    let releaseInput: (() => void) | undefined
    let ime: { dispose(): void } | undefined
    let input: { dispose(): void } | undefined
    let font: { dispose(): void } | undefined
    let inputElement: HTMLTextAreaElement | null = null
    let observer: ResizeObserver | undefined
    let disposed = false
    // Gespenst sends mouse reports synchronously. Hovering and scrolling must leave the agent in control.
    let pressing = false
    /** Whether the program got the report of the last press. Not read from the reports: their format can change in between. */
    let held = false
    const press = (): void => { pressing = true; held = false }
    const release = (): void => { pressing = false }
    let selectAll: (() => void) | undefined
    const cleanup = (): void => {
      disposed = true
      releaseInput?.()
      ime?.dispose()
      observer?.disconnect()
      node.removeEventListener('pointerdown', press, true)
      node.removeEventListener('pointerdown', release)
      if (selectAll) inputElement?.removeEventListener('dsh-terminal-select-all', selectAll)
      inputElement = null
      font?.dispose()
      input?.dispose()
      palette?.dispose()
      xterm?.dispose()
      colors.current = undefined
      terminal.current = undefined
      layout.current = undefined
    }
    try {
      xterm = createTerminal({
        minimumContrastRatio: 4.5, cursorBlink: true, fontSize: measured.fontSize, fontFamily: measured.fontFamily,
        // gespenst makes rows exactly this high, where xterm.js asks the font: this gives the same 15px at the default 13px.
        lineHeight: 1.15,
        scrollback: current.current.state.environment?.scrollback ?? 0,
        // gespenst can turn this on later only if it was on at the start. Turned off below, unless the user wants it.
        screenReaderMode: true,
      })
      const activeTerm = xterm
      const addon = new FitAddon()
      activeTerm.loadAddon(addon)
      setLabel(activeTerm, current.current.label)
      const starting = Promise.all([keepSize(activeTerm), activeTerm.ready])
      activeTerm.open(node)
      palette = new TerminalTheme(activeTerm)
      colors.current = palette
      terminal.current = activeTerm
      lastRevision.current = 0
      releaseInput = shareInput(activeTerm, node)
      node.addEventListener('pointerdown', press, true)
      node.addEventListener('pointerdown', release)
      ime = observeImeCommits({
        onData: activeTerm.onData,
        input: text => { if (current.current.state.writable) native?.sendText(text) },
      }, node)

      let native: Awaited<Terminal['native']> | undefined
      const place = (): void => {
        const { state: live, visible: shown, fontFamily, fontSize } = current.current
        // Before the start, gespenst reports a made-up cell size, which would give the shell a wrong grid.
        if (native === undefined) return
        if (!live.writable) {
          if (live.info !== undefined) activeTerm.resize(live.info.cols, live.info.rows)
          return
        }
        if (!shown || node.clientWidth === 0 || node.clientHeight === 0) return
        if (measured.fontFamily !== fontFamily || measured.fontSize !== fontSize || measured.ratio !== devicePixelRatio) {
          // gespenst measures its cells again only when it is given a font, and then reports `font`, which leads back here.
          measured = { fontFamily, fontSize, ratio: devicePixelRatio }
          activeTerm.options = { fontFamily, fontSize }
          return
        }
        fitScreen(activeTerm, addon, live, model)
      }
      layout.current = place
      selectAll = (): void => { activeTerm.selectAll() }
      starting.then(([emulator]) => {
        if (disposed) return
        native = emulator
        const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
        input = native.on('input', ({ data, source }) => {
          const typed = source === 'key' || source === 'text' || source === 'paste' || (source === 'mouse' && pressing)
          // Older engines only transport text. Replacing a non-UTF-8 coordinate would send a different click.
          // A longer report is from mode 1005, where a large coordinate is a UTF-8 character. That is text already.
          if (source === 'mouse' && data.length === 6 && data[0] === 27 && data[1] === 91 && data[2] === 77) {
            const sink: TerminalView & { writeBinary?: (bytes: Uint8Array, typed: boolean) => void } = model
            if (sink.writeBinary !== undefined) return sink.writeBinary(data, typed)
            // Bit 64 is the wheel, 32 a movement, and 3 in the lowest two a release.
            const button = (data[3] as number - 32) & 99
            if (data.some(byte => byte > 127)) {
              // Without its release, the program would go on dragging. So that one is sent from the last column that fits.
              if (held && button === 3) model.write(decoder.decode(data.map(byte => Math.min(byte, 127))), typed)
              return
            }
          }
          if (source === 'mouse' && pressing) held = true
          model.write(decoder.decode(data), typed)
        })
        font = native.on('font', place)
        inputElement = native.element.querySelector('textarea')
        inputElement?.setAttribute('data-terminal-input', '')
        inputElement?.addEventListener('dsh-terminal-select-all', selectAll!)
        setStarted(activeTerm)
      }).catch((error: unknown) => { if (!disposed) current.current.failed(error) })
      observer = new ResizeObserver(place)
      observer.observe(node)
    } catch (error: unknown) {
      cleanup()
      current.current.failed(error)
      return
    }
    return cleanup
  }, [model])

  useLayoutEffect(() => {
    const node = element.current
    if (node === null || colors.current === undefined) return
    const style = getComputedStyle(node)
    colors.current.update(style.backgroundColor, style.color)
  }, [theme, model])

  useLayoutEffect(() => {
    const xterm = terminal.current
    if (xterm === undefined) return
    const render = state.render
    if (render === undefined || render.revision <= lastRevision.current) return
    lastRevision.current = render.revision
    if (render.frame.type === 'snapshot') {
      xterm.reset()
      xterm.resize(render.frame.info.cols, render.frame.info.rows)
    }
    xterm.write(render.frame.type === 'snapshot' ? render.frame.screen : render.frame.data, () => { model.acknowledge(render.revision) })
  }, [state.render, model])

  useLayoutEffect(() => {
    if (terminal.current === undefined) return
    terminal.current.options.disableStdin = !state.writable
    layout.current?.()
  }, [started, visible, state.writable, state.info?.cols, state.info?.rows, fontFamily, fontSize, model])
  useEffect(() => {
    if (started === undefined || started !== terminal.current) return
    started.options.screenReaderMode = spoken
    // gespenst fills in the text only when it draws, which an idle program does not cause. Terminals ignore this character.
    if (spoken) started.write('\0')
  }, [spoken, started, model])
  // After the mode, because gespenst then writes its own label again.
  useEffect(() => { if (terminal.current !== undefined) setLabel(terminal.current, label) }, [label, spoken, started, model])
  useEffect(() => { if (started !== undefined && started === terminal.current && visible && state.writable) started.focus() }, [started, visible, state.writable, model])
  return <div className={`${css.screen} ${emulatorCss.terminal}`} {...{ [TERMINAL]: '' }} ref={element} />
}

/** Built-in terminal stack placed after the user's normalized list. */
const TERMINAL_FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

function terminalFontFamily(list: string): string {
  return list === '' ? TERMINAL_FONT_STACK : `${list}, ${TERMINAL_FONT_STACK}`
}

function fitScreen(xterm: Terminal, fit: FitAddon, state: TerminalViewState, model: TerminalView): void {
  const dimensions = fit.proposeDimensions()
  const environment = state.environment
  if (dimensions === undefined || environment === undefined) return
  const cols = Math.min(dimensions.cols, environment.maxCols)
  const rows = Math.min(dimensions.rows, environment.maxRows)
  if (cols < 2 || rows < 1) return
  xterm.resize(cols, rows)
  model.resize(cols, rows)
}
