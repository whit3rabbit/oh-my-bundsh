/** Creates a gespenst terminal and corrects where it differs from xterm.js, which the Web UI is written for. */
import type { GespenstTerminal } from '@gespenst/core'
import { Terminal, type GespenstTerminalOptions } from '@gespenst/xterm'
import ghostty from '@gespenst/core/ghostty-vt.wasm'
import callbacks from '@gespenst/core/ghostty-callbacks.wasm'
import css from './emulator.module.css'
import { keyOwner } from './keys.ts'

// gespenst compiles a buffer once and reuses the result, as long as it gets the same object.
let modules: { wasm: ArrayBuffer; callbacksWasm: ArrayBuffer } | undefined
function decode(base64: string): ArrayBuffer {
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0)).buffer
}

/** Built from bytes in this bundle: by default gespenst would download them from an address it computes. */
export function createTerminal(options: GespenstTerminalOptions): Terminal {
  modules ??= { wasm: decode(ghostty), callbacksWasm: decode(callbacks) }
  // Text is always drawn with Canvas 2D. A GPU would only fill the cell backgrounds, and browsers limit GPU contexts per page.
  return new Terminal({ ...options, gespenst: { ...modules, renderer: 'canvas2d' } })
}

/**
 * gespenst goes back to the size it was created with whenever its element changes size, which cuts off what a full-screen
 * program has drawn. The Web UI sets every size itself, so ignore the sizes gespenst picks.
 */
export async function keepSize(terminal: Terminal): Promise<GespenstTerminal> {
  const native = await terminal.native
  const [resize, fit] = [native.resize.bind(native), native.fit.bind(native)]
  native.resize = (cols?: number, rows?: number) => { if (cols !== undefined && rows !== undefined) resize(cols, rows) }
  // It also fits itself after a font change. A hidden tab has no size to fit.
  native.fit = () => { if (native.element.clientWidth > 0 && native.element.clientHeight > 0) fit() }
  return native
}

/** Name the input element for screen readers. gespenst writes its own label there whenever an option changes. */
export function setLabel(terminal: Terminal, label: string): void {
  Terminal.strings = { ...Terminal.strings, promptLabel: label }
  terminal.textarea?.setAttribute('aria-label', label)
}

/**
 * Give the browser, the app and input methods the keys that xterm.js leaves to them. gespenst would claim them all.
 * @param container - the element the terminal was opened in, so this runs before gespenst's own listeners.
 */
export function shareInput(terminal: Terminal, container: HTMLElement): () => void {
  const previousRegion = container.dataset.shortcutRegion
  container.dataset.shortcutRegion = 'terminal'
  let forwarded: KeyboardEvent | undefined
  const keydown = (event: KeyboardEvent): void => {
    if (event === forwarded) return
    const owner = keyOwner(event, /mac/iu.test(navigator.platform))
    if (owner === 'terminal') return
    event.stopPropagation()
    if (owner === 'selectAll') {
      event.preventDefault()
      terminal.selectAll()
    } else if (owner === 'app') {
      // The app listens on the window, where an event that was stopped for gespenst no longer arrives.
      // Dispatch on `container` rather than `terminal.element` so @gespenst/xterm's capture-phase
      // listener does not cancel shortcuts when disableStdin is true.
      forwarded = new KeyboardEvent('keydown', event)
      if (container.dispatchEvent(forwarded) === false) event.preventDefault()
      forwarded = undefined
    }
  }
  // gespenst copies with an API that browsers refuse on a page served over plain HTTP from another machine.
  const copy = (event: ClipboardEvent): void => {
    const text = terminal.getSelection()
    if (text === '' || event.clipboardData === null) return
    event.clipboardData.setData('text/plain', text)
    event.preventDefault()
  }
  // gespenst hides what is being composed, so with an input method you would type blind.
  const compose = (event: CompositionEvent): void => {
    if (event.target instanceof Element) event.target.classList.toggle(css.composing as string, event.type === 'compositionstart')
  }
  container.addEventListener('keydown', keydown, { capture: true })
  container.addEventListener('copy', copy, { capture: true })
  container.addEventListener('compositionstart', compose)
  container.addEventListener('compositionend', compose)
  return () => {
    if (previousRegion === undefined) delete container.dataset.shortcutRegion
    else container.dataset.shortcutRegion = previousRegion
    container.removeEventListener('compositionstart', compose)
    container.removeEventListener('compositionend', compose)
    container.removeEventListener('keydown', keydown, { capture: true })
    container.removeEventListener('copy', copy, { capture: true })
  }
}
