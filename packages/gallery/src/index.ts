/**
 * Serves each plugin's preview.svg to the Plugins page. client.js does the rest there. Titles, explanations and icons
 * come from the engine, which reads them from each package without starting it, so a plugin that is off is shown too.
 */
import { readFile } from 'node:fs/promises'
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

  async function preview(url: string): Promise<Buffer | undefined> {
    if (!URL.canParse(url, 'http://localhost')) return undefined
    // The pattern leaves no way to name a file outside of our packages.
    const short = /^\/bundsh-gallery\/([a-z\d-]+)\.svg$/u.exec(new URL(url, 'http://localhost').pathname)?.[1]
    const dir = short && pluginPackages.packageOf(`@bundsh/${short}`, baseUrl)?.dir
    return dir ? readFile(join(dir, 'preview.svg')).catch(() => undefined) : undefined
  }

  ctx.effect(() => webServer.register({
    kind: 'prefix', auth: 'required', path: ROUTE,
    async handler(req, res) {
      const file = req.method === 'GET' ? await preview(req.url ?? '') : undefined
      // An SVG that is opened by itself is a page of this site. This one may not load or run anything.
      if (file) res.writeHead(200, { 'content-type': 'image/svg+xml', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' })
      else res.writeHead(404)
      res.end(file)
    },
  }), 'bundsh-gallery: previews')
}
