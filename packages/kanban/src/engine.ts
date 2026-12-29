/** The parts of engine services used here, and which session and workspace a caller belongs to. */
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'

export interface Workspace { readonly id: string; readonly title: string; readonly defaultEnvironmentId: string }

/** Their packages would add dozens of dependencies for the sake of these types. */
export interface Engine {
  agents: { get(id: string): Agent | undefined; list(): readonly Agent[] }
  sandboxPolicy: { readonly defaultMode: string; overrideOf?(session: Session): string | undefined }
  sessionController: {
    create(request: { workspaceId: string }): Promise<{ sessionId: string }>
    prompt(request: { sessionId: string; requestId: string; mode: 'queue'; content: { type: 'text'; text: string }[] }, signal: AbortSignal): Promise<unknown>
  }
  workspaceRegistry: {
    readonly environments: { mainDirectory(environment: string): string }
    get(id: string): Workspace | undefined
    list(): readonly Workspace[]
    resolveBySession(session: string): Workspace | undefined
  }
}

/** A child agent works for the session at the top of its tree. */
export function rootOf(engine: Pick<Engine, 'agents'>, session: Session): Session {
  let root = session
  for (const seen = new Set<string>(); root.header.origin === 'subagent' && root.header.parentSession && !seen.has(root.id);) {
    seen.add(root.id)
    const parent = engine.agents.get(root.header.parentSession)
    if (!parent) break
    root = parent.session
  }
  return root
}

/** The workspace that holds the session, or else the one for the directory it started in. */
export function workspaceOf(engine: Pick<Engine, 'agents' | 'workspaceRegistry'>, session: Session): Workspace | undefined {
  const root = rootOf(engine, session)
  const { workspaceRegistry: registry } = engine
  return registry.resolveBySession(root.id) ?? registry.list().find(({ defaultEnvironmentId }) => registry.environments.mainDirectory(defaultEnvironmentId) === root.header.cwd)
}
