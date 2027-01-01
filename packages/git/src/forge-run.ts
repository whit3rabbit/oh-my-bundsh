/** Runs a program that the user installed and signed in to: `gh`, `glab` or `gt`. */
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { parse } from 'node:path'
import type { ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'

export interface Ran { readonly code: number | null; readonly stdout: string; readonly stderr: string }
/** Rejects only when `signal` ends it. `input` is what the program reads. */
export type Run = (args: readonly string[], signal: AbortSignal, input?: string) => Promise<Ran | ForgeFailure>

const TIMEOUT = 30_000
const MAX_BYTES = 8 * 1024 * 1024
const SECRET = /TOKEN|SECRET|PASSWORD|API_?KEY/iu

export interface Tool {
  readonly name: string
  /** Variables that would choose another server, account or repository than the one that a request names. */
  readonly redirecting: RegExp
  readonly env: Readonly<Record<string, string>>
}

export type TrustedPath = () => Promise<string>

/**
 * @param trustedPath - `PATH` without the folders that a repository can fill. Asked at each start.
 * @param limits - for tests.
 */
export function runner({ name, redirecting, env: own }: Tool, trustedPath: TrustedPath, { timeout = TIMEOUT, maxBytes = MAX_BYTES } = {}): Run {
  let cached: { PATH: string; file: string; expires: number } | undefined
  return async (args, signal, input) => {
    const PATH = await trustedPath()
    const now = Date.now()
    const file = cached !== undefined && cached.PATH === PATH && cached.expires > now
      ? cached.file
      : Bun.which(name, { PATH })
    if (file === null) {
      cached = undefined
      return { code: 'tool-missing', message: `${name} was not found` }
    }
    cached = { PATH, file, expires: now + 5_000 }
    signal.throwIfAborted()
    const env = {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !redirecting.test(key) && !SECRET.test(key) && key.toUpperCase() !== 'PATH')),
      PATH, NO_COLOR: '1', ...own,
    }
    return new Promise((resolve, reject) => {
      // In the root folder, so that no checkout chooses the server. A group of its own, to stop its helpers with it.
      const group = process.platform !== 'win32'
      const child = spawn(file, args, { cwd: parse(homedir()).root, env, detached: group, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      const chunks = { stdout: [] as Buffer[], stderr: [] as Buffer[] }
      const text = (stream: keyof typeof chunks): string => Buffer.concat(chunks[stream]).toString('utf8')
      let bytes = 0
      const finish = (): void => {
        clearTimeout(timer)
        signal.removeEventListener('abort', aborted)
      }
      const stop = (): void => {
        finish()
        try { if (group) process.kill(-child.pid!, 'SIGKILL'); else child.kill() } catch { /* It just ended. */ }
        child.stdout.destroy()
        child.stderr.destroy()
      }
      const aborted = (): void => { stop(); reject(signal.reason) }
      // They try again when a server is slow, which can take minutes.
      const timer = setTimeout(() => { stop(); resolve({ code: 'unavailable', message: `${name} did not finish within ${timeout / 1000} seconds` }) }, timeout)
      signal.addEventListener('abort', aborted, { once: true })
      for (const stream of ['stdout', 'stderr'] as const) {
        child[stream].on('data', (chunk: Buffer) => {
          chunks[stream].push(chunk)
          bytes += chunk.length
          if (bytes > maxBytes) { stop(); resolve({ code: 'too-large', message: `the answer has more than ${maxBytes} bytes` }) }
        })
      }
      // It may have ended without reading.
      child.stdin.on('error', () => {})
      child.stdin.end(input ?? '')
      child.on('error', (error) => { finish(); resolve({ code: 'unavailable', message: `${name} could not start: ${error.message}` }) })
      child.on('close', (code) => { finish(); resolve({ code, stdout: text('stdout'), stderr: text('stderr') }) })
    })
  }
}
