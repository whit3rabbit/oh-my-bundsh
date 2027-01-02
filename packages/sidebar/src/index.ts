import type { ResolvedSidebarConfig, SidebarConfig } from './host/config.ts'
/**
 * bundsh-sidebar host half entrypoint: exports the Cordis plugin contract
 * (`name`, `inject`, `Config`, `apply`), public package types, and wires the
 * host modules under `src/host/`.
 *
 * Every `/sidebar/*` route delegates admission to the same public Connection
 * service as the `/api` gateway (Host/Origin and browser authentication), read
 * per request. All operations are conversation-scoped.
 */
import type { SandboxProvider } from '@deepseek-ai/dsh-sandbox'
import type { SandboxPolicyService } from '@deepseek-ai/dsh-sandbox-policy'
import type { Context, SidebarHttpRequest } from './shared/context-types.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createArchiveTasks } from './host/archive/archive-route.ts'
import {
  Config,

  resolveSidebarConfig,

} from './host/config.ts'
import { createMediaCaches } from './host/media/media-cache.ts'
import { useHookApprovals, useSandbox } from './host/git/guard.ts'
import { HookApprovals } from './host/git/hooks.ts'
import { AgentOpenRegistry } from './host/routes/agent-opens.ts'
import { FileTrash } from './host/fs/trash.ts'
import { buildApi } from './host/routes/api-dispatch.ts'
import { mediaTypeForPath, registerSidebarRoutes } from './host/routes/http-routes.ts'
import { bindSidebarSettingsFace } from './host/settings-face.ts'
import { FS_TREES_MAX_PATHS } from './shared/fs-batch.ts'

export { Config }
export type {
  AgentCardBadgeDescriptor,
  AgentCardBadgeProps,
  BetterSidebarService,
  FileFetchStrategy,
  FileViewerDescriptor,
  FileViewerProps,
  TabComponentProps,
  TabDescriptor,
} from './client/service.ts'
export type { ResolvedSidebarConfig, SidebarConfig }
// The archive disposition helper is exercised directly by the archive specs:
// the RFC 5987 header shape is its own contract, testable without a mount.
export { contentDispositionOf } from './host/archive/archive-route.ts'
// Re-exported for consumers that referenced the read shape from the package root.
export type { SidebarReadResult } from './host/fs/fs-read.ts'
export type { SidebarFsLevel } from './host/routes/api-dispatch.ts'
/** Plugin identity for cordis.yml rows. */
export const name = 'bundsh-sidebar'

/**
 * Row bound of one `fs.trees` batch request (a mount/refresh sends what it
 *  shows, split into cap-sized batches by the client — see `fs-batch.ts`).
 */
export { FS_TREES_MAX_PATHS }

export type { SidebarSettingsFace } from './host/settings-face.ts'

/** Services required before mounting: routes, sessions, native request admission, and tools. */
export const inject = [
  'webServer',
  'sessions',
  'connection',
  'tools',
]

export { mediaTypeForPath }
// Re-export the Context augmentation (`declare module '@deepseek-ai/cordis'`)
// so consumers `import type {} from 'bundsh-sidebar'` and gain
// `ctx.betterSidebar`; the Context re-export below is the vendored cordis
// Context intersected with the structural service faces.
// Also re-export the service descriptor types so consumers can type their
// registerTab / registerFileViewer arguments without reaching into /client.
export type { Context } from './shared/context-types.ts'

/**
 * Plugin body: mount the fenced routes and the sidebar_open push socket.
 * @param ctx - host plugin context (webServer, sessions, connection).
 * @param config - deployment-provided limits; the Loader validates against
 * {@link Config} and fills defaults, direct callers get them from
 * {@link resolveSidebarConfig}.
 */
export function apply(ctx: Context, config?: SidebarConfig): void {
  const resolved = resolveSidebarConfig(config)
  // Connection owns both deployment trust and authentication; never infer or
  // bypass its policy from invocation flags or a copied trust list.
  // DSH 0.2.3 deleted `requestRejection`; `admit` is the only admission call and
  // it verifies credentials with the verifier registered under the NESTED
  // `connection:authentication` service. Cordis refuses that read unless the
  // caller declares the dependency, so admission lives in the injected child
  // fiber — the only path this build supports. Never rebuild a trust list here:
  // without the provider the request fails loudly.
  /** `admit` refuses by carrying `rejection`; non-owner authenticated peers must not reach host-user routes. */
  const admitted = (verdict: unknown): boolean => {
    if (verdict === null || typeof verdict !== 'object' || 'rejection' in verdict)
      return false
    return (verdict as { peer?: { principal?: { kind?: unknown } } }).peer?.principal?.kind === 'owner'
  }
  let admit: ((req: SidebarHttpRequest) => boolean) | undefined
  ctx.inject(['connection:authentication'], (providerCtx) => {
    const connection = (providerCtx as Context).connection
    const call = connection.admit
    admit = req => admitted(call.call(connection, req))
    return () => { admit = undefined }
  })
  const fence = (req: SidebarHttpRequest): boolean => {
    if (admit !== undefined)
      return admit(req)
    throw new TypeError('connection admission requires the injected authentication provider')
  }

  // The model-facing open-request registry: queues `sidebar_open` requests
  // per session and pushes them to connected sidebar views over the
  // `/sidebar/ws/agent-opens` socket.
  const agentOpenRegistry = new AgentOpenRegistry()
  const settings = bindSidebarSettingsFace(ctx, agentOpenRegistry)

  ctx.inject(['sandbox', 'sandboxPolicy'], (provider) => {
    const { sandbox, sandboxPolicy } = provider as unknown as { sandbox: SandboxProvider, sandboxPolicy: SandboxPolicyService }
    useSandbox({ confine: (argv, policy) => sandbox.confine(argv, policy), policy: () => sandboxPolicy.resolve() })
    return () => useSandbox(undefined)
  })
  ctx.effect(() => {
    useHookApprovals(new HookApprovals(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'sidebar', 'hooks.json')))
    return () => useHookApprovals(undefined)
  }, 'bundsh-sidebar: approved hooks')

  // One archive task table per mount: the `archive.build` / `archive.status`
  // API methods write it, the GET /sidebar/archive route reads it. Teardown
  // kills a build still running and deletes the temp files it was holding —
  // an unmounted plugin must not leave orphan archives in the OS temp dir.
  const archiveTasks = createArchiveTasks()
  // Return the teardown promise itself: Cordis awaits async disposers, and
  // closing the in-flight descriptor before the unlink is what keeps a
  // Windows temp file from becoming undeletable.
  ctx.effect(() => () => archiveTasks.dispose(), 'bundsh-sidebar: archive task table')
  // One catalogue cache per mount: the API reads it, teardown clears it.
  const mediaCaches = createMediaCaches()
  ctx.effect(() => () => mediaCaches.catalogue.clear(), 'bundsh-sidebar: media cache')
  const trash = new FileTrash(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'sidebar', 'trash'))
  // Not awaited: an old item must not hold up the start.
  void trash.expire()
  const api = buildApi(ctx, resolved, settings.getSettings, archiveTasks, mediaCaches, trash)

  registerSidebarRoutes({
    ctx,
    fence,
    api,
    archiveTasks,
    agentOpenRegistry,
    disposeOpenTools: settings.disposeOpenTools,
  })
}
