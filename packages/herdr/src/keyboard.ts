/**
 * Turns what arrives on a terminal in raw mode into messages. Raw mode, because a terminal otherwise cuts lines at about
 * 1000 bytes and would make a message of every line. Both Herdrs mark a paste as one piece when the program asks for it.
 */
export const START = '\u001B[?2004h'
export const STOP = '\u001B[?2004l'

const PASTE_START = '\u001B[200~'
const PASTE_END = '\u001B[201~'
/**
 * A key sequence, the start of one that was cut off, one control character, or text. An unfinished sequence matches nothing
 * and waits for its rest, unless what follows cannot belong to it: Escape or Alt+[ must not swallow the next Enter or Ctrl+C.
 */
const KEY = /\u001B\[[0-?]*[ -/]*[@-~]|\u001BO[ -~]|\u001B[^[O\0-\u001F\u007F]|\u001B(?:O|\[[0-?]*[ -/]*)?(?=[^ -~])|[\0-\u001A\u001C-\u001F\u007F]|[^\0-\u001F\u007F]+/uy

export interface KeyboardEvents {
  submit(message: string): void
  /** Show this on the terminal. */
  echo(text: string): void
  /** Ctrl+C, which no longer sends a signal by itself. */
  interrupt(): void
}

const MAX_BUFFER = 1024 * 1024

export class Keyboard {
  private draft = ''
  private unread = ''
  private pasting = false

  constructor(private readonly on: KeyboardEvents) {}

  feed(chunk: string): void {
    // A paste that never ends must not take away Ctrl+C. Inside a paste it does not come as a piece of its own.
    if (this.pasting && chunk === '\u0003') {
      this.pasting = false
      this.unread = ''
    }
    this.unread += chunk
    if (this.unread.length > MAX_BUFFER) this.unread = this.unread.slice(-MAX_BUFFER)
    while (this.pasting ? this.paste() : this.key()) { /* until nothing complete is left */ }
  }

  private paste(): boolean {
    const end = this.unread.indexOf(PASTE_END)
    if (end < 0) return false
    this.type(this.unread.slice(0, end).replaceAll(/\r\n?/gu, '\n'))
    this.unread = this.unread.slice(end + PASTE_END.length)
    this.pasting = false
    return true
  }

  private key(): boolean {
    KEY.lastIndex = 0
    const key = KEY.exec(this.unread)?.[0]
    if (key === undefined) return false
    this.unread = this.unread.slice(key.length)
    if (key === PASTE_START) this.pasting = true
    else if (key === '\r' || key === '\n') this.submit()
    else if (key === '\u0003') this.on.interrupt()
    else if (key === '\u007F' || key === '\b') this.erase()
    else if (!/^[\0-\u001F]/u.test(key)) this.type(key)
    return true
  }

  private type(text: string): void {
    const room = MAX_BUFFER - this.draft.length
    if (room <= 0) return
    const kept = text.length > room ? text.slice(0, room) : text
    this.draft += kept
    this.on.echo(printable(kept))
  }

  private erase(): void {
    if (this.draft === '') return
    this.draft = this.draft.slice(0, /[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(this.draft.slice(-2)) ? -2 : -1)
    this.on.echo('\b \b')
  }

  private submit(): void {
    const message = this.draft.trim()
    this.draft = ''
    this.on.echo('\n')
    if (message) this.on.submit(message)
  }
}

/** Without control characters, with which a message or a model could change the terminal or report a false state. */
export function printable(text: string): string {
  return text.replaceAll(/[\0-\u0008\u000B-\u001F\u007F-\u009F]/gu, '')
}
