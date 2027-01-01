/**
 * Serves each plugin's preview.svg to the Plugins page. client.js does the rest there. Titles, explanations and icons
 * come from the engine, which reads them from each package without starting it, so a plugin that is off is shown too.
 */
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

export const name = 'bundsh-gallery'

export const inject = ['webServer', 'pluginPackages']

const ROUTE = '/bundsh-gallery'

/** The parts of the engine that are used here. Their packages are not among our dependencies. */
interface Engine {
  webServer: {
    register(route: {
      kind: 'prefix'; auth: 'required'; path: string
      handler(req: IncomingMessage, res: ServerResponse): Promise<void>
    }): () => void
  }
  /** The profile, where our packages are linked. */
  baseUrl?: string
  pluginPackages: { packageOf(specifier: string, parentURL: string): { dir: string } | undefined }
}

export function apply(ctx: Context): void {
  const { webServer, pluginPackages, baseUrl = import.meta.url } = ctx as unknown as Engine
  const cache = new Map<string, { path: string; mtimeMs: number; size: number; bytes: Buffer; etag: string }>()

  async function preview(url: string): Promise<{ bytes: Buffer; etag: string } | undefined> {
    if (!URL.canParse(url, 'http://localhost')) return undefined
    // The pattern leaves no way to name a file outside of our packages.
    const short = /^\/bundsh-gallery\/([a-z\d-]+)\.svg$/u.exec(new URL(url, 'http://localhost').pathname)?.[1]
    const dir = short && pluginPackages.packageOf(`@bundsh/${short}`, baseUrl)?.dir
    if (!short || !dir) return undefined
    const path = join(dir, 'preview.svg')
    const st = await stat(path).catch(() => undefined)
    if (!st?.isFile()) {
      cache.delete(short)
      return undefined
    }
    const cached = cache.get(short)
    if (cached && cached.path === path && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return { bytes: cached.bytes, etag: cached.etag }
    }
    const bytes = await readFile(path).catch(() => undefined)
    if (!bytes) return undefined
    const etag = `"${createHash('sha256').update(bytes).digest('hex')}"`
    cache.set(short, { path, mtimeMs: st.mtimeMs, size: st.size, bytes, etag })
    return { bytes, etag }
  }

  ctx.effect(() => webServer.register({
    kind: 'prefix', auth: 'required', path: ROUTE,
    async handler(req, res) {
      const file = req.method === 'GET' ? await preview(req.url ?? '') : undefined
      // An SVG that is opened by itself is a page of this site. This one may not load or run anything.
      if (file) {
        if (req.headers['if-none-match'] === file.etag) {
          res.writeHead(304, { etag: file.etag, 'cache-control': 'no-cache' })
          res.end()
          return
        }
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache', etag: file.etag })
        res.end(file.bytes)
        return
      }
      res.writeHead(404)
      res.end()
    },
  }), 'bundsh-gallery: previews')
}
