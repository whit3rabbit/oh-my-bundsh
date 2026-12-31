/** Runs the user's own `gt` (gitea-cli), or uses a direct HTTPS token from `bundshGitAuth` when configured. */
import type { ForgeActionFailure, ForgeFailure } from '@deepseek-ai/dsh-experimental-forge/types'
import { runner, type Ran, type Run, type TrustedPath } from '../forge-run.ts'

export type Gt = Run

/** Optional auth lookup which `auth.ts` offers as `bundshGitAuth`. */
export interface GitAuthLookup {
  tokenFor(kind: 'github' | 'gitlab' | 'gitea', host: string): Promise<{ token: string; source: 'pat' | 'env'; envVar?: string } | undefined>
  describe(kind: 'github' | 'gitlab' | 'gitea', host: string): Promise<{ hasPat: boolean; login?: string; envVar?: string; envAllowed: boolean }>
}

const API_TIMEOUT = 30_000
const API_MAX_BYTES = 8 * 1024 * 1024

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

/** Whether the server said that it changed nothing. After a 408 nobody knows, so it must not look safe to send again. */
const refusedBy = (status: number | undefined): boolean => status !== undefined && status >= 400 && status < 500 && status !== 408

export const isFailure = (value: unknown): value is ForgeFailure => typeof value === 'object' && value !== null && 'code' in value && 'message' in value

function httpFailure(status: number, body: string): ForgeFailure & { readonly status: number } {
  let message = `HTTP ${status}`
  try {
    const parsed = JSON.parse(body) as { message?: unknown; error?: unknown }
    if (typeof parsed.message === 'string' && parsed.message.trim()) message = parsed.message.trim()
    else if (typeof parsed.error === 'string' && parsed.error.trim()) message = parsed.error.trim()
  } catch { /* Plain text error page. */ }
  const code = status === 401 ? 'unauthenticated' : status === 404 ? 'not-found' : status === 413 ? 'too-large' : status === 429 ? 'rate-limited' : 'unavailable'
  return { code, message: message.slice(0, 500), status }
}

async function fetchGitea(
  host: string,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  token: string,
  signal: AbortSignal,
  body?: object,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; text: string; headers: Headers } | { ok: false; failure: ForgeFailure & { readonly status?: number } }> {
  const cleanPath = path.replace(/^\/+/u, '')
  const url = `https://${host}/api/v1/${cleanPath}`
  let response: Response
  let text: string
  try {
    response = await fetcher(url, {
      method,
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(API_TIMEOUT)]),
      headers: {
        authorization: `token ${token}`,
        accept: 'application/json',
        'user-agent': 'bundsh',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    // Here too, because a connection that breaks in the middle of the answer leaves a change as unclear as no answer.
    text = await response.text()
  } catch (error) {
    if (signal.aborted) throw signal.reason
    return { ok: false, failure: { code: 'unavailable', message: `${host} did not answer: ${error instanceof Error ? error.message : String(error)}` } }
  }
  if (Buffer.byteLength(text) > API_MAX_BYTES) {
    return { ok: false, failure: { code: 'too-large', message: `the answer has more than ${API_MAX_BYTES} bytes` } }
  }
  if (response.status >= 300 && response.status < 400) {
    return { ok: false, failure: { code: 'unavailable', message: `${host} redirected the request, which is refused to protect the token.`, status: response.status } }
  }
  if (!response.ok) return { ok: false, failure: httpFailure(response.status, text) }
  return { ok: true, text, headers: response.headers }
}

/** Asks one server at a time. Only `write()` can change something: `gt api` sends a GET unless it gets a method or a field. */
export class GiteaApi {
  readonly #gt: Gt
  readonly #auth: (() => GitAuthLookup | undefined) | undefined
  readonly #fetcher: typeof fetch
  constructor(gt: Gt, auth?: () => GitAuthLookup | undefined, fetcher: typeof fetch = fetch) {
    this.#gt = gt
    this.#auth = auth
    this.#fetcher = fetcher
  }

  async #token(host: string): Promise<string | undefined> {
    return (await this.#auth?.()?.tokenFor('gitea', host))?.token
  }

  async text(host: string, path: string, signal: AbortSignal, options: readonly string[] = []): Promise<string | ForgeFailure> {
    const token = await this.#token(host)
    if (token !== undefined && options.length === 0) {
      const answer = await fetchGitea(host, 'GET', path, token, signal, undefined, this.#fetcher)
      return answer.ok ? answer.text : answer.failure
    }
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
    const token = await this.#token(host)
    if (token !== undefined) {
      const answer = await fetchGitea(host, method, path, token, signal, body, this.#fetcher)
      if (!answer.ok) {
        const { code, message, status } = answer.failure
        return { code: code === 'unauthenticated' ? code : refusedBy(status) ? 'failed' : 'unknown', message, ...status !== undefined && { status } }
      }
      try {
        return { body: JSON.parse(answer.text) }
      } catch {
        return { body: undefined }
      }
    }
    const ran = await this.#gt(['--no-input', '--host', host, 'api', path, '-X', method, ...body ? ['--input', '-'] : []], signal, body && JSON.stringify(body))
    // Without an answer nobody knows whether it arrived.
    if ('message' in ran) return { code: ran.code === 'tool-missing' ? 'failed' : 'unknown', message: ran.message }
    if (ran.code !== 0) {
      const { code, message, status } = failureOf(ran)
      return { code: code === 'unauthenticated' ? code : refusedBy(status) ? 'failed' : 'unknown', message, ...status !== undefined && { status } }
    }
    try {
      return { body: JSON.parse(ran.stdout) }
    } catch {
      return { body: undefined }
    }
  }

  /** The pages of a list, one after the other. */
  async pages(host: string, path: string, max: number, signal: AbortSignal): Promise<readonly unknown[] | ForgeFailure> {
    const token = await this.#token(host)
    if (token !== undefined) {
      const results: unknown[] = []
      let seen = 0
      for (let page = 1; page <= max; page++) {
        const answer = await fetchGitea(host, 'GET', `${path}${path.includes('?') ? '&' : '?'}page=${page}`, token, signal, undefined, this.#fetcher)
        if (!answer.ok) return answer.failure
        let parsed: unknown
        try { parsed = JSON.parse(answer.text) } catch { return { code: 'unavailable', message: 'the server sent something that is not JSON' } }
        results.push(parsed)
        const items = Array.isArray(parsed) ? parsed : (parsed as { statuses?: unknown } | null)?.statuses
        const count = Array.isArray(items) ? items.length : 0
        seen += count
        // A server may give fewer than `limit` on each page, so a short one is not always the last.
        const [link, total] = [answer.headers.get('link'), answer.headers.get('x-total-count')]
        if (count === 0 || (link !== null && !link.includes('rel="next"')) || (total !== null && /^\d+$/u.test(total.trim()) && seen >= Number(total))) break
      }
      return results
    }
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
