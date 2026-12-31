/** Runs the user's own `gt` (gitea-cli), and turns what it says into the engine's failures. */
import type { ForgeActionFailure, ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'
import { runner, type Ran, type Run, type TrustedPath } from '../run.ts'

export type Gt = Run

/** @param limits - for tests. */
export const gtRunner = (trustedPath: TrustedPath, limits: { timeout?: number; maxBytes?: number } = {}): Gt => runner({
  name: 'gt',
  redirecting: /^GITEA_(?!CLI_CONFIG_DIR$)/iu,
  // It may not look for a new version of itself, nor run programs that others wrote for it.
  env: { GITEA_CLI_ERROR_FORMAT: 'json', GITEA_CLI_NO_UPDATE_NOTIFIER: '1', GITEA_CLI_NO_EXTENSIONS: '1' },
}, trustedPath, limits)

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
      const refused = status !== undefined && status >= 400 && status < 500 && status !== 408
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
