/**
 * Authenticated HTTP routes for `@bundsh/providers`:
 *   - `GET /api/bundsh-providers/catalog` — returns the unified provider catalog JSON
 *   - `POST /api/bundsh-providers/models` — what the shared list says about models. Contacts nothing
 *   - `POST /api/bundsh-providers/models/refresh` — fetches a newer list, for a click on Refresh
 *   - `GET /api/bundsh-providers/icons/<slug>.svg` — serves vendored local SVG icons
 *
 * Uses `ctx.connection.fetch.register` exact path matching so every route is owner-authenticated
 * by the engine's web server and rejects unauthenticated requests with 401.
 */
import { existsSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { catalog } from './catalog.ts'

export const API_PREFIX = '/api/bundsh-providers'
export const CATALOG_ROUTE = `${API_PREFIX}/catalog`
export const MODELS_ROUTE = `${API_PREFIX}/models`
export const REFRESH_ROUTE = `${MODELS_ROUTE}/refresh`
export const ICONS_PREFIX = `${API_PREFIX}/icons`

/** The weekly sync replaces everything in the first folder, so what we made ourselves is in the second. */
const ICON_DIRS = ['../assets/icons', '../assets/subscription-icons'].map(path => resolve(import.meta.dir, path))
const VALID_ICON_FILE = /^[a-z0-9-]+\.svg$/u

interface ConnectionFetch {
  fetch?: {
    register: (route: {
      path: string
      methods: ('GET' | 'HEAD' | 'POST')[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }) => () => Promise<void>
  }
}

/** What is used here of the service `bundshModelList`. `packages/session-info/src/shared.ts` describes it. */
export interface ModelList {
  about(provider: string, address: string | undefined, models: readonly string[]): Record<string, object>
  refresh(): Promise<void>
}

/** More than any host lists. */
const MODELS_MAX = 10_000
const TEXT_MAX = 300
const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= TEXT_MAX
const reply = (status: number, body: object): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** Answers a POST of JSON. Another site can only send that type after a preflight, which the engine does not answer. */
const post = (run: (body: Record<string, unknown>) => Response | Promise<Response>) => async (request: Request): Promise<Response> => {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, { error: 'Expected JSON.' })
  const body = await request.json().catch(() => undefined) as unknown
  return body !== null && typeof body === 'object' ? run(body as Record<string, unknown>) : reply(400, { error: 'Expected an object.' })
}

/** `list` is undefined while `@bundsh/session-info` is off. */
export function registerRoutes(ctx: Context, list: () => ModelList | undefined): () => void {
  const connection = ctx.get('connection') as ConnectionFetch | undefined
  if (!connection?.fetch?.register) return () => {}

  const disposers: (() => Promise<void> | void)[] = []

  // Pre-serialize catalog once; it is immutable for the lifetime of the plugin.
  const catalogBody = Buffer.from(JSON.stringify({ ok: true as const, data: catalog }), 'utf8')
  const catalogLength = String(catalogBody.byteLength)

  disposers.push(connection.fetch.register({
    path: CATALOG_ROUTE,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => new Response(request.method === 'HEAD' ? null : catalogBody, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': catalogLength,
      },
    }),
  }))

  disposers.push(connection.fetch.register({
    path: MODELS_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: post(({ provider, baseURL, models }) => {
      if (!isText(provider) || !(baseURL === undefined || isText(baseURL)) || !Array.isArray(models) || models.length > MODELS_MAX || !models.every(isText)) {
        return reply(400, { error: 'Expected a provider, its models and perhaps its address.' })
      }
      return reply(200, { models: list()?.about(provider, baseURL, models) ?? {} })
    }),
  }))
  disposers.push(connection.fetch.register({
    path: REFRESH_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: post(async () => {
      await list()?.refresh()
      return reply(200, {})
    }),
  }))

  // Register each vendored SVG as an exact route (dsh-bun's connection.fetch matches exact pathnames).
  for (const folder of ICON_DIRS.filter(path => existsSync(path))) {
    const files = readdirSync(folder).filter(name => VALID_ICON_FILE.test(name)).sort()
    const iconCache = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
    for (const file of files) {
      const filePath = join(folder, file)
      disposers.push(connection.fetch.register({
        path: `${ICONS_PREFIX}/${file}`,
        methods: ['GET', 'HEAD'],
        requestBody: 'buffered',
        fetch: async (request) => {
          let pending = iconCache.get(file)
          if (pending === undefined) {
            pending = readFile(filePath).then(buf => new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice()).catch((error) => {
              iconCache.delete(file)
              throw error
            })
            iconCache.set(file, pending)
          }
          const bytes = await pending
          return new Response(request.method === 'HEAD' ? null : bytes, {
            status: 200,
            headers: {
              'content-type': 'image/svg+xml; charset=utf-8',
              'x-content-type-options': 'nosniff',
              'cache-control': 'public, max-age=86400',
              'content-length': String(bytes.byteLength),
            },
          })
        },
      }))
    }
  }

  return () => {
    for (const dispose of disposers) {
      try { void dispose() } catch { /* ignore */ }
    }
  }
}
