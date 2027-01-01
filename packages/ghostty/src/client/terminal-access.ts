/**
 * Two commands for people who use a terminal with the keyboard or a screen reader. A terminal gives every Tab to its
 * program, so without the first one the keyboard could not leave it.
 *
 * `ghostty` and `sidebar` each draw terminals, each works without the other, and the engine takes a command only once. So both
 * have this same file and the same `locales.ts` (tests/terminal-access.test.ts compares them), and whichever comes first
 * registers for both.
 */
import { word } from './locales.ts'

/** The part of the engine's shortcuts service that is used here. */
export interface ShortcutsFace {
  readonly catalog: {
    getSnapshot(): readonly ShortcutRow[]
    subscribe(listener: () => void): () => void
  }
  register(command: Command): () => void
}
export interface ShortcutRow {
  readonly id: string
  readonly aria: string | undefined
}
interface Command {
  readonly id: string
  readonly label: () => string
  readonly aliases: readonly string[]
  readonly defaults: Readonly<Record<string, { code: string; modifiers: readonly ('primary' | 'shift')[] }>>
  readonly regions: readonly ('page' | 'editable' | 'terminal')[]
  readonly modals: readonly string[]
  resolve(context: { region: string; target: Element | null }): { status: 'handled'; run(): void } | { status: 'pass' }
}

const LEAVE = 'bundsh.terminal.leave'
const SPOKEN = 'bundsh.terminal.screen-reader'
const STORED = 'bundsh.terminal.screen-reader'
const CHANGED = 'bundsh-terminal-screen-reader'
/** Put on the element around a terminal of ours. The engine's own has no screen reader mode. */
export const TERMINAL = 'data-bundsh-terminal'

/** With Ctrl or Cmd and Shift, these are the only free keys that the engine allows in every browser, also on Linux. */
const keys = (code: string): Command['defaults'] => Object.fromEntries(
  ['desktop:macos', 'desktop:windows', 'desktop:linux', 'web:macos', 'web:windows', 'web:linux']
    .map(profile => [profile, { code, modifiers: ['primary', 'shift'] as const }]),
)

/** Off until the user turns it on: a screen reader then reads all that a program writes. */
export const screenReaderMode = {
  getSnapshot(): boolean {
    try {
      return localStorage.getItem(STORED) === 'on'
    } catch {
      // Some browsers refuse storage in private windows.
      return false
    }
  },
  subscribe(listener: () => void): () => void {
    window.addEventListener(CHANGED, listener)
    // Another window of the same app.
    window.addEventListener('storage', listener)
    return () => {
      window.removeEventListener(CHANGED, listener)
      window.removeEventListener('storage', listener)
    }
  },
  set(on: boolean): void {
    try {
      if (on) localStorage.setItem(STORED, 'on')
      else localStorage.removeItem(STORED)
    } catch {
      // `getSnapshot()` then goes on saying that it is off.
    }
    window.dispatchEvent(new Event(CHANGED))
  },
}

/** The name of a terminal, with the keys in effect: nothing on the screen shows how to get out. */
export function terminalLabel(title: string, rows: readonly ShortcutRow[]): string {
  const spoken = (id: string): string | undefined => rows.find(row => row.id === id)?.aria
    // Screen readers skip punctuation, and no Mac user knows a Meta key.
    ?.replace(/\.$/u, word('period')).replace(/,$/u, word('comma')).replace('Meta', /mac/iu.test(navigator.platform) ? 'Command' : 'Meta')
  const leave = spoken(LEAVE)
  const read = spoken(SPOKEN)
  return [title, leave && word('leaveWith').replace('{keys}', leave), read && word('readerWith').replace('{keys}', read)].filter(Boolean).join('. ')
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]'

/** Focus what Tab would reach from here if the terminal did not take it, or else what comes before. */
export function leaveTerminal(target: Element): void {
  const terminal = target.closest(`[${TERMINAL}], [data-shortcut-region="terminal"], .xterm`) ?? target
  const places = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element => element.tabIndex >= 0
    && !element.matches(':disabled') && !terminal.contains(element) && element.closest('[inert]') === null
    && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
  const next = places.find(element => terminal.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
    ?? places.at(-1)
  next?.focus()
}

export function registerTerminalAccess(shortcuts: ShortcutsFace): () => void {
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  status.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
  document.body.append(status)
  const commands: readonly Command[] = [{
    id: LEAVE,
    label: () => word('leave'),
    aliases: ['terminal focus', 'exit terminal'],
    defaults: keys('Period'),
    regions: ['terminal'],
    modals: [],
    resolve: ({ region, target }) => region !== 'terminal' || target === null ? { status: 'pass' }
      : { status: 'handled', run: () => { leaveTerminal(target) } },
  }, {
    id: SPOKEN,
    label: () => word('reader'),
    aliases: ['accessibility', 'voiceover', 'nvda', 'orca'],
    defaults: keys('Comma'),
    regions: ['terminal'],
    modals: [],
    resolve: ({ target }) => target?.closest(`[${TERMINAL}]`) == null ? { status: 'pass' }
      : { status: 'handled', run: () => {
        screenReaderMode.set(!screenReaderMode.getSnapshot())
        status.textContent = word(screenReaderMode.getSnapshot() ? 'readerOn' : 'readerOff')
      } },
  }]
  const own = new Map<string, () => void>()
  let disposed = false
  /** Also takes over when the other plugin is switched off. */
  const claim = (): void => {
    if (disposed) return
    for (const command of commands) {
      if (own.has(command.id) || shortcuts.catalog.getSnapshot().some(row => row.id === command.id)) continue
      try {
        own.set(command.id, shortcuts.register(command))
      } catch (error) {
        // Another plugin has these keys by default. The terminal must still work.
        console.warn('bundsh: no shortcut for', command.id, error)
        own.set(command.id, () => {})
      }
    }
  }
  claim()
  // The catalog reports a change while it is still making it.
  const unsubscribe = shortcuts.catalog.subscribe(() => { queueMicrotask(claim) })
  return () => {
    disposed = true
    unsubscribe()
    for (const dispose of own.values()) dispose()
    status.remove()
  }
}
