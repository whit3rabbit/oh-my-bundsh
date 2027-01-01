/** Which project a session belongs to. Notes follow its folder, so they survive removing the workspace and adding it again. */
import { realpathSync } from 'node:fs'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'
import { keyOf } from './store.ts'

interface Workspace { readonly id: string; readonly defaultEnvironmentId: string }

/** The parts of engine services used here. Their packages would add dozens of dependencies for the sake of these types. */
export interface Engine {
  agents: { get(id: string): Agent | undefined; list(): readonly Agent[] }
  workspaceRegistry: {
    readonly environments: { mainDirectory(environment: string): string }
    list(): readonly Workspace[]
    resolveBySession(session: string): Workspace | undefined
  }
  workingDirectory: { host(session: Session): { readonly id: string; readonly cwd: string } | undefined }
}

export interface ProjectOf { readonly key: string; readonly path: string }

/** A worktree of a workspace counts as that workspace. The logic for that is the one of `workspaceOf()` in `kanban`. */
export function projectOf({ workspaceRegistry: registry, workingDirectory }: Engine, session: Session): ProjectOf | undefined {
  // The same path on another computer is another project.
  const host = workingDirectory.host(session)
  if (host) return named(`${host.id}:${host.cwd}`)
  const main = ({ defaultEnvironmentId }: Workspace): string => registry.environments.mainDirectory(defaultEnvironmentId)
  const workspace = registry.resolveBySession(session.id) ?? registry.list().find(candidate => main(candidate) === session.header.cwd)
  const path = workspace ? main(workspace) : session.header.cwd
  return path === undefined ? undefined : real(path)
}

/** The workspaces on this computer. */
export function projectsOf({ workspaceRegistry: registry }: Engine): ProjectOf[] {
  const found = registry.list().map(({ defaultEnvironmentId }) => real(registry.environments.mainDirectory(defaultEnvironmentId)))
  return [...new Map(found.map(project => [project.key, project])).values()]
}

const named = (path: string): ProjectOf => ({ key: keyOf(path), path })
function real(path: string): ProjectOf {
  try { return named(realpathSync.native(path)) } catch { return named(path) }
}

/** What others wrote stands in such a block when a card of `kanban` or `inbox` sends it as the user's message. */
const UNTRUSTED = /<(untrusted-[\da-f]{8})>[\s\S]*?<\/\1>/gu

/** What the user typed in this session, and nothing that the engine or a plugin added. */
export async function saidIn(session: Session): Promise<string[]> {
  return (await session.readEvents()).flatMap(event =>
    event.type === 'user/message' && event.data.source.kind === 'user' ? [typed(event.data.content)] : [])
}

export const typed = (content: readonly { readonly type: string }[]): string => textOf(content).replace(UNTRUSTED, '')
export const textOf = (content: readonly { readonly type: string }[]): string =>
  content.flatMap(block => block.type === 'text' ? [(block as unknown as { text: string }).text] : []).join('\n')
