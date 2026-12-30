/** Runs the user's own `gt` (gitea-cli), and turns what it says into the engine's failures. */
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { parse } from 'node:path'
import type { ForgeActionFailure, ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'

export interface Ran { readonly code: number | null; readonly stdout: string; readonly stderr: string }
/** Rejects only when `signal` ends it. `input` is what the program reads. */
export type Gt = (args: readonly string[], signal: AbortSignal, input?: string) => Promise<Ran | ForgeFailure>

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
  return async (args, signal, input) => {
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
      // It may have ended without reading.
      child.stdin.on('error', () => {})
      child.stdin.end(input ?? '')
      child.on('error', (error) => { finish(); resolve({ code: 'unavailable', message: `gt could not start: ${error.message}` }) })
      child.on('close', (code) => { finish(); resolve({ code, stdout: text('stdout'), stderr: text('stderr') }) })
    })
  }
}

/** Why a request failed, from the JSON that `gt` writes to its error output, with the status that the server answered. */
export function failureOf({ code, stderr }: Ran): ForgeFailure & { readonly status?: number } {
  for (const line of stderr.trimEnd().split('\n').reverse()) {
    if (!line.startsWith('{')) continue
    try {
      const { error } = JSON.parse(line) as { error?: { kind?: unknown; message?: unknown; status?: unknown } }
      if (typeof error?.message !== 'string') continue
      const { kind, message } = error
      const status = typeof error.status === 'number' ? error.status : undefined
      const why = status === 401 || kind === 'authentication' ? 'unauthenticated' : ({ 404: 'not-found', 413: 'too-large', 429: 'rate-limited' } as const)[status ?? 0] ?? 'unavailable'
      return { code: why, message, ...status !== undefined && { status } }
    } catch { /* Another line may hold it. */ }
  }
  return { code: 'unavailable', message: stderr.trim().split('\n').at(-1)?.slice(0, 500) || `gt ended with status ${code}` }
}

export const isFailure = (value: unknown): value is ForgeFailure => typeof value === 'object' && value !== null && 'code' in value && 'message' in value

/** Asks one server at a time. Only `write()` can change something: `gt api` sends a GET unless it gets a method or a field. */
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

  /**
   * Sends a change once. `gt` repeats only requests that read. `body` goes through standard input, because everyone on the
   * computer can see the arguments of a program.
   */
  async write(host: string, method: 'POST' | 'PATCH', path: string, body: object | undefined, signal: AbortSignal): Promise<{ readonly body: unknown } | ForgeActionFailure & { readonly status?: number }> {
    const ran = await this.#gt(['--no-input', '--host', host, 'api', path, '-X', method, ...body ? ['--input', '-'] : []], signal, body && JSON.stringify(body))
    // Without an answer nobody knows whether it arrived.
    if ('message' in ran) return { code: ran.code === 'tool-missing' ? 'failed' : 'unknown', message: ran.message }
    if (ran.code !== 0) {
      const { code, message, status } = failureOf(ran)
      const refused = status !== undefined && status >= 400 && status < 500
      return { code: code === 'unauthenticated' ? code : refused ? 'failed' : 'unknown', message, ...status !== undefined && { status } }
    }
    try {
      return { body: JSON.parse(ran.stdout) }
    } catch {
      return { body: undefined }
    }
  }

  /** The pages of a list, one after the other. */
  async pages(host: string, path: string, max: number, signal: AbortSignal): Promise<readonly unknown[] | ForgeFailure> {
    const answer = await this.json(host, path, signal, ['--paginate', '--slurp', '--max-pages', String(max)])
    if ('code' in answer) return answer
    return Array.isArray(answer.body) ? answer.body : { code: 'unavailable', message: 'the server sent an unexpected answer' }
  }
}

/** Runs `task` on every item, at most `limit` at a time, and ends only when all have. */
export async function pool<T>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<void>): Promise<void> {
  const queue = [...items.entries()]
  const work = async (): Promise<void> => { for (let next = queue.shift(); next; next = queue.shift()) await task(next[1], next[0]) }
  const ended = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, work))
  const failed = ended.find(result => result.status === 'rejected')
  if (failed) throw failed.reason
}
