/** Who a pressed key belongs to, by the rules of xterm.js 6 (`evaluateKeyboardEvent` and `_keyDown`). */

type Key = Pick<KeyboardEvent, 'key' | 'code' | 'keyCode' | 'isComposing' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/** Ctrl with one of these sends a control character. With any other printable key it sends nothing. */
const CONTROL = /^[a-z2-8 [\]\\/]$/iu

/**
 * - `terminal`: the program in the terminal gets it.
 * - `app`: a shortcut of the Web UI, or else of the browser.
 * - `compose`: part of a character that an input method or dead key is still composing. The text arrives by itself.
 */
export function keyOwner(event: Key, mac: boolean): 'terminal' | 'app' | 'compose' | 'selectAll' | 'copy' {
  // 229 is what browsers report for every key an input method takes, also before it says that it is composing.
  if (event.isComposing || event.keyCode === 229) return 'compose'
  if (event.metaKey) return mac && event.code === 'KeyA' && !event.ctrlKey && !event.altKey && !event.shiftKey ? 'selectAll' : 'app'
  if (event.key === 'Dead') return 'compose'
  if (event.ctrlKey && !event.altKey && event.key.length === 1) {
    // Dvorak has another letter where QWERTY has C. Only a layout without Latin letters needs the position.
    if (event.shiftKey && (/\p{Script=Latin}/u.test(event.key) ? event.key.toLowerCase() === 'c' : event.code === 'KeyC')) return 'copy'
    if (event.shiftKey) return /^[v_@^?]$/iu.test(event.key) ? 'terminal' : 'app'
    return CONTROL.test(event.key) ? 'terminal' : 'app'
  }
  return 'terminal'
}
