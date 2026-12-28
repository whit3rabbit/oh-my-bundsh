/**
 * Authenticated read-only HTTP routes for `@bundsh/providers`:
 *   - `GET /api/bundsh-providers/catalog` — returns the unified provider catalog JSON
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
export const ICONS_PREFIX = `${API_PREFIX}/icons`

const ICONS_DIR = resolve(import.meta.dir, '../assets/icons')
const VALID_ICON_FILE = /^[a-z0-9-]+\.svg$/u

interface ConnectionFetch {
  fetch?: {
    register: (route: {
      path: string
      methods: ('GET' | 'HEAD')[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }) => () => Promise<void>
  }
}

export function registerRoutes(ctx: Context): () => void {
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

  // Register each vendored SVG as an exact route (dsh-bun's connection.fetch matches exact pathnames).
  if (existsSync(ICONS_DIR)) {
    const files = readdirSync(ICONS_DIR).filter(name => VALID_ICON_FILE.test(name)).sort()
    const iconCache = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
    for (const file of files) {
      const filePath = join(ICONS_DIR, file)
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
