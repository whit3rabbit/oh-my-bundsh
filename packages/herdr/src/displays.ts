/** The two products called Herdr. They share no protocol. */
import { createConnection } from 'node:net'
import type { Display } from './reporter.ts'

const TIMEOUT_MS = 1000

/**
 * The terminal program `herdr`, over its socket: https://herdr.dev/docs/add-herdr-support/
 * @param resume - what to type into the pane after a restart of Herdr's server.
 */
export function herdrPane(socket: string, pane: string, resume: string[] | undefined): Display {
  /** Herdr ignores numbers that are not higher than the last one, also from an earlier process in this pane. */
  let sequence = Date.now() * 1000
  return (state) => {
    sequence += 1
    const request = {
      id: `bundsh:${sequence}`,
      method: state ? 'pane.report_agent' : 'pane.release_agent',
      params: { pane_id: pane, source: 'bundsh', agent: 'bundsh', seq: sequence, ...state && { state, resume_argv: resume } },
    }
    return new Promise((resolve) => {
      const target = process.platform === 'win32' && !socket.startsWith('\\\\.\\pipe\\') ? `\\\\.\\pipe\\${socket}` : socket
      let connection: ReturnType<typeof createConnection>
      try {
        connection = createConnection(target)
      } catch {
        resolve(false)
        return
      }
      let settled = false
      let raw = ''
      const finish = (answered: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        connection.destroy()
        resolve(answered)
      }
      const timeout = setTimeout(finish, TIMEOUT_MS, false)
      connection.once('connect', () => {
        try {
          connection.write(`${JSON.stringify(request)}\n`)
        } catch {
          finish(false)
        }
      })
      connection.on('data', (chunk) => {
        raw += chunk.toString('utf8')
        if (raw.length > 65_536) {
          finish(false)
          return
        }
        const end = raw.indexOf('\n')
        if (end < 0) return
        try {
          const parsed = JSON.parse(raw.slice(0, end)) as { error?: unknown } | null
          finish(parsed !== null && typeof parsed === 'object' && parsed.error == null)
        } catch {
          finish(false)
        }
      })
      connection.once('close', () => { finish(false) })
      connection.on('error', () => { finish(false) })
    })
  }
}

/** The desktop app, whose core `hc` reads the state from the terminal's output (OSC 7501, the Program Status Protocol). */
export function desktopTerminal(): Display {
  return (state) => {
    try {
      process.stdout.write(`\u001B]7501;state=${state ?? 'clear'}:app=bundsh\u001B\\`)
      return Promise.resolve(true)
    } catch {
      return Promise.resolve(false)
    }
  }
}
