/** Runs the user's own `gt` (gitea-cli), and turns what it says into the engine's failures. */
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { parse } from 'node:path'
import type { ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'

export interface Ran { readonly code: number | null; readonly stdout: string; readonly stderr: string }
/** Rejects only when `signal` ends it. */
export type Gt = (args: readonly string[], signal: AbortSignal) => Promise<Ran | ForgeFailure>

const TIMEOUT = 30_000
const MAX_BYTES = 8 * 1024 * 1024
/** They would choose another server, account or repository than the one that a request names. */
const REDIRECTING = /^GITEA_(?!CLI_CONFIG_DIR$)/iu
const SECRET = /TOKEN|SECRET|PASSWORD|API_?KEY/iu

/**
 * @param trustedPath - `PATH` without the folders that a repository can fill. Asked at each start.
 * @param limits - for tests.
 */
export function gtRunner(trustedPath: () => Promise<string>, { timeout = TIMEOUT, maxBytes = MAX_BYTES } = {}): Gt {
  return async (args, signal) => {
    const PATH = await trustedPath()
    const file = Bun.which('gt', { PATH })
    if (file === null) return { code: 'tool-missing', message: 'gt was not found' }
    signal.throwIfAborted()
    const env = {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !REDIRECTING.test(key) && !SECRET.test(key) && key.toUpperCase() !== 'PATH')),
      PATH, NO_COLOR: '1', GITEA_CLI_ERROR_FORMAT: 'json',
      // It may not look for a new version of itself, nor run programs that others wrote for it.
      GITEA_CLI_NO_UPDATE_NOTIFIER: '1', GITEA_CLI_NO_EXTENSIONS: '1',
    }
    return new Promise((resolve, reject) => {
      // In the root folder, so that no checkout chooses the server. A group of its own, to stop its helpers with it.
      const group = process.platform !== 'win32'
      const child = spawn(file, args, { cwd: parse(homedir()).root, env, detached: group, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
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
      // `gt` tries again when a server is slow, which can take minutes.
      const timer = setTimeout(() => { stop(); resolve({ code: 'unavailable', message: `gt did not finish within ${timeout / 1000} seconds` }) }, timeout)
      signal.addEventListener('abort', aborted, { once: true })
      for (const stream of ['stdout', 'stderr'] as const) {
        child[stream].on('data', (chunk: Buffer) => {
          chunks[stream].push(chunk)
          bytes += chunk.length
          if (bytes > maxBytes) { stop(); resolve({ code: 'too-large', message: `the answer has more than ${maxBytes} bytes` }) }
        })
      }
      child.on('error', (error) => { finish(); resolve({ code: 'unavailable', message: `gt could not start: ${error.message}` }) })
      child.on('close', (code) => { finish(); resolve({ code, stdout: text('stdout'), stderr: text('stderr') }) })
    })
  }
}

/** Why a request failed, from the JSON that `gt` writes to its error output. */
export function failureOf({ code, stderr }: Ran): ForgeFailure {
  for (const line of stderr.trimEnd().split('\n').reverse()) {
    if (!line.startsWith('{')) continue
    try {
      const { error } = JSON.parse(line) as { error?: { kind?: unknown; message?: unknown; status?: unknown } }
      if (typeof error?.message !== 'string') continue
      const { kind, message, status } = error
      if (status === 401 || kind === 'authentication') return { code: 'unauthenticated', message }
      if (status === 404) return { code: 'not-found', message }
      if (status === 413) return { code: 'too-large', message }
      if (status === 429) return { code: 'rate-limited', message }
      return { code: 'unavailable', message }
    } catch { /* Another line may hold it. */ }
  }
  return { code: 'unavailable', message: stderr.trim().split('\n').at(-1)?.slice(0, 500) || `gt ended with status ${code}` }
}

export const isFailure = (value: unknown): value is ForgeFailure => typeof value === 'object' && value !== null && 'code' in value && 'message' in value

/** Reads from one server at a time. Nothing here can write: `gt api` sends a GET unless it gets a method or a field. */
export class GiteaApi {
  readonly #gt: Gt
  constructor(gt: Gt) { this.#gt = gt }

  async text(host: string, path: string, signal: AbortSignal, options: readonly string[] = []): Promise<string | ForgeFailure> {
    const ran = await this.#gt(['--no-input', '--host', host, 'api', path, ...options], signal)
    if ('message' in ran) return ran
    return ran.code === 0 ? ran.stdout : failureOf(ran)
  }

  /** @returns the answer in a field, since an answer can look like a failure. */
  async json(host: string, path: string, signal: AbortSignal, options: readonly string[] = []): Promise<{ readonly body: unknown } | ForgeFailure> {
    const text = await this.text(host, path, signal, options)
    if (typeof text !== 'string') return text
    try {
      return { body: JSON.parse(text) }
    } catch {
      return { code: 'unavailable', message: 'the server sent something that is not JSON' }
    }
  }

  /** The pages of a list, one after the other. */
  async pages(host: string, path: string, max: number, signal: AbortSignal): Promise<readonly unknown[] | ForgeFailure> {
    const answer = await this.json(host, path, signal, ['--paginate', '--slurp', '--max-pages', String(max)])
    if ('code' in answer) return answer
    return Array.isArray(answer.body) ? answer.body : { code: 'unavailable', message: 'the server sent an unexpected answer' }
  }
}
