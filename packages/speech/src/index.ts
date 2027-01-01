/**
 * @bundsh/speech: speech to text on this computer. The open page does the work, because only a browser can record and
 * decode audio. This half keeps the models. It never gets a recording or its text.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Live } from './config.ts'
import { Models } from './models.ts'
import { Routes, type WebServer } from './routes.ts'
import { ROUTE } from './shared.ts'

export { Config } from './config.ts'

export const name = 'bundsh-speech'
export const inject = ['webServer']

export function apply(ctx: Context, config: Live): void {
  const models = new Models(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'speech'), config.source)
  const routes = new Routes(models, () => config.language.get())
  ctx.effect(() => () => { models.close() }, 'bundsh-speech: downloads')
  ctx.effect(() => (ctx as unknown as { webServer: WebServer }).webServer.register({
    kind: 'prefix', auth: 'required', path: ROUTE,
    handler: (req, res, peer) => routes.handle(req, res, peer).catch((error: unknown) => {
      ctx.logger.warn(`speech: ${String(error)}`)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }),
  }), 'bundsh-speech: routes')
}
