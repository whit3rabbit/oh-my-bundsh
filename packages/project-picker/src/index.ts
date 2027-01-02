/**
 * @bundsh/project-picker: where a new session works. It starts the engine's worktrees with their control in the row
 * above the message box, and makes the folder for work without a project. `src/client` has the button for that. The menu
 * that switches the branch is part of @bundsh/sidebar, which has the guard for Git.
 */
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Worktrees from '@deepseek-ai/dsh-experimental-worktree'
import { findGit } from './git.ts'
import { NO_PROJECT_FOLDER, NO_PROJECT_ROUTE, type NoProject } from './shared.ts'

/** The part of the engine's loader that we use. */
interface Loader {
  create(entry: { name: string }): Promise<string>
  resolve(id: string): { fiber?: unknown }
  remove(id: string): void
  store: Record<string, unknown>
}

interface Services {
  connection: { fetch: { register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void } }
  loader: Loader
  subprocess: { trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>> }
}

const CONTROL = '@deepseek-ai/dsh-client-ui-worktree'

export const name = 'bundsh-project-picker'
export const inject = ['loader', 'subprocess']

export async function apply(ctx: Context): Promise<void> {
  const { loader, subprocess } = ctx as unknown as Services

  ctx.inject(['connection'] as never, (scope) => {
    const { connection } = scope as unknown as Services
    scope.effect(() => connection.fetch.register({
      path: NO_PROJECT_ROUTE, methods: ['POST'], requestBody: 'buffered',
      // Only on a click, so that nobody who does not want it finds a folder in their home.
      fetch: async () => {
        const path = join(homedir(), 'bundsh', NO_PROJECT_FOLDER)
        try {
          await mkdir(path, { recursive: true })
        } catch (error) {
          return new Response(error instanceof Error ? error.message : String(error), { status: 500 })
        }
        return Response.json({ path } satisfies NoProject, { headers: { 'cache-control': 'no-store' } })
      },
    }), 'bundsh-project-picker: no project')
  })

  if ((ctx.get as (key: string) => unknown)('worktrees') !== undefined) {
    ctx.logger.warn("bundsh-project-picker: another worktrees service (such as the engine's built-in Git worktrees plugin) is already active; disable it so archive cleanup stays off.")
    return
  }
  const { PATH = '' } = await subprocess.trustedPathEnv([])
  const git = await findGit(PATH)
  // Without Git there is no branch to show either. The sidebar's Git tab says how to get it.
  if (git === undefined) return
  if ((ctx.get as (key: string) => unknown)('worktrees') !== undefined) {
    ctx.logger.warn("bundsh-project-picker: another worktrees service (such as the engine's built-in Git worktrees plugin) is already active; disable it so archive cleanup stays off.")
    return
  }
  // The engine would remove a clean worktree when its session is archived, with files that Git ignores, such as .env.
  // That Git also runs filters from the repository's configuration, though in a sandbox.
  await ctx.use(Worktrees, { retainOnArchive: true, gitCommand: git })
  // The engine sends the browser half of a package only if the package has a loader entry, so `ctx.use()` is not
  // enough. An entry made here is kept in memory and never written to a configuration file.
  await ctx.effect(async () => {
    const id = await loader.create({ name: CONTROL })
    const remove = (): void => { if (loader.store[id]) loader.remove(id) }
    if (loader.resolve(id).fiber === undefined) {
      remove()
      throw new Error(`cannot load ${CONTROL}`)
    }
    return remove
  }, 'bundsh-project-picker: worktree control')
}
