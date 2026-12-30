/**
 * @bundsh/git-settings: Settings > Git, for the name, SSH keys, tokens and a few settings of Git. It starts no program
 * until the user opens the page, and writes only what the page showed before a click. The model gets no tool.
 */
import { basename, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { readEffective, readFile, RefusedError, repositoryFile, userFile, write } from './git-config.ts'
import { programs, type Programs } from './run.ts'
import { CONFIG_ROUTE, HOSTS_ROUTE, KEY_ROUTE, KEYS, STATE_ROUTE, TEST_ROUTE, TOKEN_ROUTE, type Changes, type HostKey, type State, type Values } from './shared.ts'
import { createKey, hosts, keys, saveHosts, test } from './ssh.ts'
import { signIn, storeOf } from './token.ts'

export const name = 'bundsh-git-settings'

interface Services {
  connection: { fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void } }
  subprocess: { trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>> }
}
interface Registry {
  list?(): Iterable<{ defaultEnvironmentId?: string; path?: unknown; title?: unknown }>
  environments?: { mainDirectory?(id: string): unknown }
}

const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const isText = (value: unknown): value is string => typeof value === 'string'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The folders that the user opened in the app. */
function workspaces(ctx: Context): State['repositories'] {
  const registry = ctx.get('workspaceRegistry' as never) as Registry | undefined
  const found = new Map<string, string>()
  for (const { defaultEnvironmentId, path, title } of registry?.list?.() ?? []) {
    let folder = path
    try { if (defaultEnvironmentId) folder = registry?.environments?.mainDirectory?.(defaultEnvironmentId) ?? path } catch { /* Its folder is gone. */ }
    if (isText(folder) && folder !== '') found.set(resolve(folder), isText(title) && title.trim() !== '' ? title.trim() : basename(folder))
  }
  return [...found].map(([path, label]) => ({ path, label }))
}

/** Only settings that the page offers. */
function settingsIn(value: unknown, removable: boolean): Record<string, string | null> | undefined {
  if (!isRecord(value)) return undefined
  const fine = Object.entries(value).every(([key, entry]) => (KEYS as readonly string[]).includes(key) && (isText(entry) || (removable && entry === null)))
  return fine ? value as Record<string, string | null> : undefined
}

export function apply(ctx: Context): void {
  // Only the signed-in owner gets through `connection.fetch`. A profile without a Web UI has none.
  ctx.inject(['connection', 'subprocess'] as never, (scope) => {
    const { connection, subprocess } = scope as unknown as Services
    const run: Programs = programs(async () => (await subprocess.trustedPathEnv([])).PATH ?? '')

    /** The file that a change goes to. `folder` must be one that the user opened. */
    const target = async (folder: string | undefined): Promise<string> => {
      if (folder === undefined) return userFile(run)
      if (!workspaces(ctx).some(({ path }) => path === folder)) throw new RefusedError('This folder is not open in bundsh.')
      return repositoryFile(run, folder)
    }

    async function state(folder?: string): Promise<State> {
      const [git, ssh, gh, glab] = await Promise.all((['git', 'ssh', 'gh', 'glab'] as const).map(async program => await run.find(program) !== undefined)) as [boolean, boolean, boolean, boolean]
      const file = git ? await target(folder) : ''
      const [own, effective, store] = git ? await Promise.all([readFile(run, file), readEffective(run, folder), storeOf(run)]) : [{}, {}, null]
      return { git, ssh, gh, glab, file, own, effective, store, repositories: workspaces(ctx), keys: keys(run.home), ...hosts(run.home) }
    }

    /** One change after the other, because two pages can be open. */
    let work: Promise<unknown> = Promise.resolve()
    const answer = (task: () => Promise<object>): Promise<Response> =>
      task().then(body => reply(200, body), (error: unknown) => reply(error instanceof RefusedError ? 400 : 500, { error: error instanceof Error ? error.message : String(error) }))
    const inTurn = (task: () => Promise<object>): Promise<Response> => {
      const done = work.then(() => answer(task))
      work = done
      return done
    }
    const route = (method: 'GET' | 'POST', path: string, fetch: (request: Request) => Promise<Response>): void => {
      scope.effect(() => connection.fetch.register({ path, methods: [method], requestBody: 'buffered', fetch }), `bundsh-git-settings: ${path}`)
    }
    const post = (path: string, task: (body: Record<string, unknown>) => Promise<object>, start = inTurn): void => {
      route('POST', path, async (request) => {
        // Another site can only send this type after a preflight, which the engine does not answer.
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        const body = await request.json().catch(() => undefined) as unknown
        return isRecord(body) ? start(() => task(body)) : reply(400, { error: 'Expected an object.' })
      })
    }
    const wrong = (): never => { throw new RefusedError('The page sent something unexpected. Reload it.') }

    route('GET', STATE_ROUTE, async request => answer(() => state(new URL(request.url).searchParams.get('folder') ?? undefined)))
    post(CONFIG_ROUTE, async ({ folder, file, changes, seen }) => {
      const [wanted, before] = [settingsIn(changes, true), settingsIn(seen, false)]
      if (!(folder === undefined || isText(folder)) || !wanted || !before) return wrong()
      const now = await target(folder)
      if (now !== file) throw new RefusedError(`The settings are in ${now} now, so nothing was saved. Try again.`)
      await write(run, now, wanted as Changes, before as Values)
      return state(folder)
    })
    post(KEY_ROUTE, async ({ name: key, comment }) => {
      if (!isText(key) || !isText(comment)) return wrong()
      await createKey(run, key, comment)
      return { keys: keys(run.home) }
    })
    post(HOSTS_ROUTE, async ({ hosts: wanted, revision }) => {
      if (!Array.isArray(wanted) || !wanted.every(entry => isRecord(entry) && isText(entry.host) && isText(entry.key)) || !isText(revision)) return wrong()
      saveHosts(run.home, wanted as HostKey[], revision)
      return hosts(run.home)
    })
    post(TEST_ROUTE, async ({ host }) => isText(host) ? test(run, host) : wrong(), answer)
    post(TOKEN_ROUTE, async ({ kind, host, username, token, git }) => {
      if (!(kind === 'github' || kind === 'gitlab' || kind === 'other') || !isText(host) || !isText(username) || !isText(token) || typeof git !== 'boolean') return wrong()
      return { message: await signIn(run, { kind, host, username, token, git }) }
    })
  })
}
