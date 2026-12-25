/** One Herdr pane, over Herdr's socket: https://herdr.dev/docs/add-herdr-support/ */
import { createConnection } from 'node:net'

export type State = 'idle' | 'working' | 'blocked'

/**
 * Herdr notifies the user when an agent becomes idle or blocked. This skips the moment between a child agent's end and
 * its parent's next turn, and questions that a plugin answers at once.
 */
const SETTLE_MS = 100
const TIMEOUT_MS = 1000

export class Pane {
  private wanted: State | undefined
  private shown: State | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private sending = Promise.resolve()
  private released = false
  /** Herdr ignores numbers that are not higher than the last one, also from an earlier process in this pane. */
  private sequence = Date.now() * 1000

  constructor(private readonly socket: string, private readonly id: string, private readonly resume: string[] | undefined) {}

  /** Never throws and never waits. Only the latest state is sent. */
  report(state: State): void {
    if (this.released || state === this.wanted) return
    this.wanted = state
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.sending = this.sending.then(() => this.send()) }, SETTLE_MS)
  }

  /** Give the pane back. Takes a few seconds at most, when Herdr does not answer. */
  async release(): Promise<void> {
    this.released = true
    clearTimeout(this.timer)
    await this.sending
    await this.request('pane.release_agent')
  }

  private async send(): Promise<void> {
    const state = this.wanted
    if (this.released || state === this.shown) return
    const report = { state, resume_argv: this.resume }
    if (await this.request('pane.report_agent', report) || await this.request('pane.report_agent', report)) this.shown = state
  }

  /** Resolves to whether Herdr answered. */
  private request(method: string, params: object = {}): Promise<boolean> {
    const request = {
      id: `bundsh:${++this.sequence}`,
      method,
      params: { pane_id: this.id, source: 'bundsh', agent: 'bundsh', seq: this.sequence, ...params },
    }
    return new Promise((resolve) => {
      const connection = createConnection(process.platform === 'win32' ? `\\\\.\\pipe\\${this.socket}` : this.socket)
      const finish = (answered: boolean): void => {
        clearTimeout(timeout)
        connection.destroy()
        resolve(answered)
      }
      const timeout = setTimeout(finish, TIMEOUT_MS, false)
      connection.once('connect', () => { connection.write(`${JSON.stringify(request)}\n`) })
      connection.once('data', () => { finish(true) })
      connection.once('close', () => { finish(false) })
      connection.on('error', () => { finish(false) })
    })
  }
}
