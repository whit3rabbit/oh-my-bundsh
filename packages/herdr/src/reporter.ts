export type State = 'idle' | 'working' | 'blocked'

/** A Herdr that shows our state. Undefined takes it away. Resolves to whether it arrived, and never rejects. */
export type Display = (state: State | undefined) => Promise<boolean>

/**
 * Herdr notifies the user when an agent becomes idle or blocked. This skips the moment between a child agent's end and
 * its parent's next turn, and questions that a plugin answers at once.
 */
const SETTLE_MS = 100

/** After this time a state that did not arrive is sent again. Nothing else would correct it before the next change. */
const RETRY_MS = 5000
const RETRY_MAX_MS = 60_000

/** Sends the latest state to one display, in the background. */
export class Reporter {
  private wanted: State | undefined
  private shown: State | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private sending = Promise.resolve()
  private released = false
  private retries = 0

  constructor(private readonly display: Display) {}

  /** Never throws and never waits. */
  report(state: State): void {
    if (this.released || state === this.wanted) return
    this.wanted = state
    this.retries = 0
    this.sendIn(SETTLE_MS)
  }

  private sendIn(delay: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.sending = this.sending.then(() => this.send(), () => this.send())
    }, delay)
  }

  /** Takes a few seconds at most, when Herdr does not answer. */
  async release(): Promise<void> {
    this.released = true
    clearTimeout(this.timer)
    await this.sending
    await this.tryDisplay(undefined)
  }

  private async tryDisplay(state: State | undefined): Promise<boolean> {
    try {
      return await this.display(state)
    } catch {
      return false
    }
  }

  private async send(): Promise<void> {
    const state = this.wanted
    if (this.released || state === this.shown) return
    if (await this.tryDisplay(state) || (!this.released && this.wanted === state && await this.tryDisplay(state))) {
      this.shown = state
      this.retries = 0
    }
    // A newer state that waits to be sent takes its place.
    else if (!this.released && this.timer === undefined) {
      const delay = Math.min(RETRY_MS * 2 ** this.retries, RETRY_MAX_MS)
      this.retries = Math.min(this.retries + 1, 10)
      this.sendIn(delay)
    }
  }
}
