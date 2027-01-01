/** Authenticated HTTP API routes under /api/bundsh-skills-manager/* using ctx.connection.fetch. */
import { basename, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import {
  buildStateView,
  createSkill,
  globalRoots,
  importSkillUploadAsync,
  projectRoots,
  readSkillDetail,
  restoreTrashSkill,
  type SkillRef,
  trashSkill,
} from './discovery.ts'
import type { NpxSkills } from './npx-skills.ts'
import type { SkillsManagerProvider } from './provider.ts'
import { switchSource, type ManagerStore } from './store.ts'
import type { CreateSkillRequest, EntryLocation, ImportRequest, MarketplaceBridge, SkillScope, WorkspaceInfo } from './types.ts'

export const API_PREFIX = '/api/bundsh-skills-manager'
export const CLIENT_MARKER_HEADER = 'x-bundsh-skills-manager'

const MAX_BODY_BYTES = 1024 * 1024
const MAX_IMPORT_BODY_BYTES = 48 * 1024 * 1024

function json(status: number, payload: unknown, headOnly = false): Response {
  const body = JSON.stringify(payload)
  return new Response(headOnly ? null : body, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': String(Buffer.byteLength(body)),
    },
  })
}

function validateMutation(request: Request): Response | undefined {
  if (request.headers.get(CLIENT_MARKER_HEADER) !== '1') {
    return json(403, { ok: false, error: 'Missing required client marker header.' })
  }
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      const originUrl = new URL(origin)
      const originHost = originUrl.host
      const rawReqHost = request.headers.get('host')
      const reqHost = rawReqHost ? new URL(`${originUrl.protocol}//${rawReqHost}`).host : new URL(request.url).host
      if (originHost !== reqHost) {
        return json(403, { ok: false, error: 'Cross-origin mutation request rejected.' })
      }
    } catch {
      return json(403, { ok: false, error: 'Invalid origin header.' })
    }
  }
  const contentType = (request.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') {
    return json(415, { ok: false, error: 'Content-Type must be application/json.' })
  }
  return undefined
}

async function readJson<T = Record<string, unknown>>(request: Request, limit = MAX_BODY_BYTES): Promise<T> {
  const text = await request.text()
  if (Buffer.byteLength(text) > limit) {
    const err = new Error(`Request body exceeds ${Math.round(limit / 1024 / 1024)} MB limit.`) as Error & { statusCode?: number }
    err.statusCode = 413
    throw err
  }
  if (!text.trim()) return {} as T
  try {
    return JSON.parse(text) as T
  } catch {
    const err = new Error('Invalid JSON body.') as Error & { statusCode?: number }
    err.statusCode = 400
    throw err
  }
}

async function handle(fn: () => Promise<unknown> | unknown, headOnly = false): Promise<Response> {
  try {
    const data = await fn()
    return json(200, { ok: true, data }, headOnly)
  } catch (error) {
    const e = error as Error & { statusCode?: number }
    const status = typeof e.statusCode === 'number' ? e.statusCode : 400
    return json(status, { ok: false, error: e.message || String(error) }, headOnly)
  }
}

export function listRegisteredWorkspaces(ctx: Context): WorkspaceInfo[] {
  const seen = new Set<string>()
  const result: WorkspaceInfo[] = []
  const add = (rawPath: unknown, label?: unknown): void => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return
    const path = resolve(rawPath.trim())
    if (seen.has(path)) return
    seen.add(path)
    result.push({ path, label: typeof label === 'string' && label.trim() ? label.trim() : basename(path) || path })
  }

  try {
    const registry = ctx.get('workspaceRegistry') as {
      list?: () => Iterable<{ defaultEnvironmentId?: unknown; path?: unknown; cwd?: unknown; title?: unknown }>
      environments?: { mainDirectory?: (id: string) => unknown }
    } | undefined
    if (registry?.list) {
      for (const item of registry.list()) {
        let dir: unknown
        if (typeof item.defaultEnvironmentId === 'string' && item.defaultEnvironmentId.trim() && registry.environments?.mainDirectory) {
          try { dir = registry.environments.mainDirectory(item.defaultEnvironmentId.trim()) } catch { /* fallback below */ }
        }
        if (typeof dir !== 'string' || !dir.trim()) dir = item.path ?? item.cwd
        add(dir, item.title)
      }
    }
  } catch { /* ignore */ }

  try {
    const sessions = ctx.get('sessions') as { list?: () => { header?: { cwd?: unknown } }[] } | undefined
    if (sessions?.list) {
      for (const session of sessions.list()) {
        add(session.header?.cwd)
      }
    }
  } catch { /* ignore */ }

  return result
}

interface RouteDef {
  path: string
  methods: ('GET' | 'HEAD' | 'POST')[]
  maxBody?: number
  fetch: (request: Request) => Promise<Response>
}

export function registerRoutes(
  ctx: Context,
  store: ManagerStore,
  provider: SkillsManagerProvider,
  getBridge: () => MarketplaceBridge | undefined,
  getNpx: () => NpxSkills | undefined,
): () => void {
  const allowedWorkspaces = (): Set<string> => new Set(listRegisteredWorkspaces(ctx).map(w => w.path))
  const requireBridge = (): MarketplaceBridge => {
    const bridge = getBridge()
    if (!bridge) throw new Error('@bundsh/marketplace is not enabled. Run: bundsh plugin enable marketplace')
    return bridge
  }

  const requireNpx = (): NpxSkills => {
    const npx = getNpx()
    if (!npx) throw new Error('This installation cannot run programs, so it cannot use npx skills.')
    return npx
  }
  const npxPlace = (body: { scope?: unknown; workspace?: unknown }): Parameters<NpxSkills['list']>[0] => {
    if (body.scope === 'global') return { scope: 'global' }
    const workspace = body.scope === 'project' && typeof body.workspace === 'string' ? resolve(body.workspace) : undefined
    if (workspace === undefined || !allowedWorkspaces().has(workspace)) throw new Error('scope must be "global", or "project" with a workspace that bundsh knows.')
    return { scope: 'project', workspace }
  }
  const npxRoute = (action: string, run: (body: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>): RouteDef => ({
    path: `${API_PREFIX}/npx/${action}`,
    methods: ['POST'],
    fetch: async (req) => {
      const rejected = validateMutation(req)
      if (rejected) return rejected
      return handle(async () => run(await readJson(req), req.signal))
    },
  })
  const text = (value: unknown, name: string): string => {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required.`)
    return value.trim()
  }
  const texts = (value: unknown, name: string): string[] => {
    if (!Array.isArray(value) || value.length > 1000 || !value.every((item): item is string => typeof item === 'string')) throw new Error(`${name} must be a list of names.`)
    return [...new Set(value)]
  }

  const routes: RouteDef[] = [
    {
      path: `${API_PREFIX}/state`,
      methods: ['GET', 'HEAD'],
      fetch: async (req) => {
        const url = new URL(req.url)
        const scope: SkillScope = url.searchParams.get('scope') === 'project' ? 'project' : 'global'
        const workspaces = listRegisteredWorkspaces(ctx)
        const reqWorkspace = url.searchParams.get('workspace')?.trim()
        let workspace: string | undefined
        if (scope === 'project') {
          if (reqWorkspace) {
            const resolved = resolve(reqWorkspace)
            workspace = workspaces.find(w => w.path === resolved)?.path ?? workspaces[0]?.path
          } else {
            workspace = workspaces[0]?.path
          }
        }
        provider.noticeRepair()
        return handle(() => buildStateView(store, scope, workspace, workspaces, getBridge()), req.method === 'HEAD')
      },
    },
    {
      path: `${API_PREFIX}/workspaces`,
      methods: ['GET', 'HEAD'],
      fetch: async req => handle(() => ({ workspaces: listRegisteredWorkspaces(ctx) }), req.method === 'HEAD'),
    },
    {
      path: `${API_PREFIX}/entry-location`,
      methods: ['GET', 'HEAD', 'POST'],
      fetch: async (req) => {
        if (req.method !== 'POST') {
          return handle(() => ({ location: store.read().entryLocation }), req.method === 'HEAD')
        }
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ location?: string }>(req)
          const location = body.location
          if (location !== 'both' && location !== 'sidebar' && location !== 'settings') {
            throw new Error('location must be "both", "sidebar", or "settings".')
          }
          await store.update((state) => { state.entryLocation = location as EntryLocation })
          return { location }
        })
      },
    },
    {
      path: `${API_PREFIX}/detail`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<Partial<SkillRef>>(req)
          if (!body.rootKey || !body.name) throw new Error('rootKey and name are required.')
          return readSkillDetail(store, { ...body, rootKey: body.rootKey, name: body.name }, allowedWorkspaces(), getBridge())
        })
      },
    },
    {
      path: `${API_PREFIX}/toggle-skill`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ name?: string; enabled?: boolean }>(req)
          if (!body.name || typeof body.name !== 'string' || !isSkillName(body.name) || typeof body.enabled !== 'boolean') {
            throw new Error('A valid kebab-case skill name and enabled (boolean) are required.')
          }
          await provider.toggleSkill(body.name, body.enabled)
          return { name: body.name, enabled: body.enabled }
        })
      },
    },
    {
      path: `${API_PREFIX}/toggle-source`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ rootKey?: string; enabled?: boolean }>(req)
          if (!body.rootKey || typeof body.enabled !== 'boolean') throw new Error('rootKey and enabled (boolean) are required.')
          // Marketplace plugins have their own switches, and nothing would act on this one.
          if (![...globalRoots(), ...projectRoots('/')].some(root => root.key === body.rootKey)) throw new Error(`Unknown skill source "${body.rootKey}".`)
          await store.update(state => switchSource(state, body.rootKey as string, body.enabled as boolean))
          provider.invalidate()
          return { rootKey: body.rootKey, enabled: body.enabled }
        })
      },
    },
    {
      path: `${API_PREFIX}/create`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<CreateSkillRequest>(req)
          const created = createSkill(body, allowedWorkspaces())
          provider.invalidate()
          return created
        })
      },
    },
    {
      path: `${API_PREFIX}/import`,
      methods: ['POST'],
      maxBody: MAX_IMPORT_BODY_BYTES,
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<ImportRequest>(req, MAX_IMPORT_BODY_BYTES)
          const imported = await importSkillUploadAsync(store, body, allowedWorkspaces())
          provider.invalidate()
          return imported
        })
      },
    },
    {
      path: `${API_PREFIX}/trash`,
      methods: ['GET', 'HEAD', 'POST'],
      fetch: async (req) => {
        if (req.method !== 'POST') {
          return handle(() => ({ items: store.listTrash() }), req.method === 'HEAD')
        }
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<Partial<SkillRef>>(req)
          if (!body.rootKey || !body.name) throw new Error('rootKey and name are required.')
          const item = await trashSkill(store, { ...body, rootKey: body.rootKey, name: body.name }, allowedWorkspaces(), getBridge())
          provider.invalidate()
          return item
        })
      },
    },
    {
      path: `${API_PREFIX}/trash/restore`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string }>(req)
          if (!body.id) throw new Error('id is required.')
          const restored = restoreTrashSkill(store, body.id, allowedWorkspaces())
          provider.invalidate()
          return restored
        })
      },
    },
    {
      path: `${API_PREFIX}/trash/delete`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string }>(req)
          if (!body.id) throw new Error('id is required.')
          return store.deleteTrash(body.id)
        })
      },
    },
    /* ── `npx skills` ── */
    npxRoute('list', (body, signal) => requireNpx().list(npxPlace(body), signal)),
    npxRoute('preview', (body, signal) => requireNpx().preview(npxPlace(body), text(body.source, 'source'), signal)),
    npxRoute('add', async (body) => {
      try {
        return await requireNpx().add(npxPlace(body), text(body.source, 'source'), texts(body.skills, 'skills'), texts(body.apps, 'apps'))
      } finally { provider.invalidate() }
    }),
    npxRoute('remove', async (body) => {
      try {
        return await requireNpx().remove(npxPlace(body), text(body.name, 'name'))
      } finally { provider.invalidate() }
    }),
    /* ── Marketplace Bridge Routes ── */
    {
      path: `${API_PREFIX}/marketplace`,
      methods: ['GET', 'HEAD'],
      fetch: async req => handle(() => {
        const bridge = getBridge()
        if (!bridge) return { available: false, catalogs: [], plugins: [], skills: [], disabledSkills: [] }
        return { available: true, ...bridge.snapshot() }
      }, req.method === 'HEAD'),
    },
    {
      path: `${API_PREFIX}/marketplace/catalog-add`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ source?: string }>(req)
          if (!body.source?.trim()) throw new Error('source is required.')
          const cwd = listRegisteredWorkspaces(ctx)[0]?.path ?? process.cwd()
          return requireBridge().addCatalog(body.source.trim(), cwd, req.signal)
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/catalog-update`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ name?: string }>(req)
          const cwd = listRegisteredWorkspaces(ctx)[0]?.path ?? process.cwd()
          return requireBridge().updateCatalog(body.name?.trim() || undefined, cwd, req.signal)
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/catalog-remove`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ name?: string }>(req)
          if (!body.name?.trim()) throw new Error('name is required.')
          await requireBridge().removeCatalog(body.name.trim())
          return { removed: body.name.trim() }
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/plugin-preview`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string; upgrade?: boolean }>(req)
          if (!body.id?.trim()) throw new Error('id is required.')
          return requireBridge().previewPlugin(body.id.trim(), req.signal, body.upgrade ? { refreshCatalog: true } : undefined)
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/plugin-install`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string; mode?: 'all' | 'vm' | 'text-only'; expectedDigest?: string; upgrade?: boolean }>(req)
          if (!body.id?.trim()) throw new Error('id is required.')
          const mode = body.mode === 'all' || body.mode === 'vm' ? body.mode : 'text-only'
          const result = await requireBridge().installPlugin(body.id.trim(), {
            mode,
            ...body.expectedDigest ? { expectedDigest: body.expectedDigest } : {},
            ...body.upgrade ? { upgrade: true } : {},
          }, req.signal)
          provider.invalidate()
          return result
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/plugin-uninstall`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string }>(req)
          if (!body.id?.trim()) throw new Error('id is required.')
          await requireBridge().uninstallPlugin(body.id.trim())
          provider.invalidate()
          return { uninstalled: body.id.trim() }
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/plugin-toggle`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ id?: string; enabled?: boolean }>(req)
          if (!body.id?.trim() || typeof body.enabled !== 'boolean') throw new Error('id and enabled (boolean) are required.')
          await requireBridge().setPluginEnabled(body.id.trim(), body.enabled)
          provider.invalidate()
          return { id: body.id.trim(), enabled: body.enabled }
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/skill-add`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ source?: string; names?: string[] | 'all' }>(req)
          if (!body.source?.trim()) throw new Error('source is required.')
          const cwd = listRegisteredWorkspaces(ctx)[0]?.path ?? process.cwd()
          const result = await requireBridge().addSkills(body.source.trim(), body.names, cwd, req.signal)
          provider.invalidate()
          return result
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/skill-update`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ name?: string }>(req)
          const result = await requireBridge().updateSkills(body.name?.trim() || undefined, req.signal)
          provider.invalidate()
          return result
        })
      },
    },
    {
      path: `${API_PREFIX}/marketplace/skill-remove`,
      methods: ['POST'],
      fetch: async (req) => {
        const rejected = validateMutation(req)
        if (rejected) return rejected
        return handle(async () => {
          const body = await readJson<{ name?: string; force?: boolean }>(req)
          if (!body.name?.trim()) throw new Error('name is required.')
          const result = await requireBridge().removeSkill(body.name.trim(), body.force === true)
          provider.invalidate()
          return result
        })
      },
    },
  ]

  const disposers: (() => Promise<void> | void)[] = []
  const connection = ctx.get('connection') as {
    fetch?: {
      register: (route: {
        path: string
        methods: ('GET' | 'HEAD' | 'POST')[]
        requestBody: 'buffered'
        fetch: (request: Request) => Promise<Response>
      }) => () => Promise<void>
    }
  } | undefined

  if (connection?.fetch?.register) {
    for (const route of routes) {
      disposers.push(connection.fetch.register({
        path: route.path,
        methods: route.methods,
        requestBody: 'buffered',
        fetch: route.fetch,
      }))
    }
  }

  return () => {
    for (const dispose of disposers) {
      try { void dispose() } catch { /* ignore */ }
    }
  }
}
