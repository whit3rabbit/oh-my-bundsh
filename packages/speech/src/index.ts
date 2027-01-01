/**
 * @bundsh/speech: speech to text on this computer. The open page does the work, because only a browser can record and
 * decode audio. This half keeps the models. It never gets what the user records. A file goes through it only when the
 * agent asks for its text with `transcribe`.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { Broker } from './broker.ts'
import type { Live } from './config.ts'
import { Models } from './models.ts'
import { Routes, type WebServer } from './routes.ts'
import { ROUTE } from './shared.ts'
import { registerTool } from './tool.ts'

export { Config } from './config.ts'

export const name = 'bundsh-speech'
export const inject = ['webServer', 'tools', 'fs', 'workingDirectory']

export function apply(ctx: Context, config: Live): void {
  const models = new Models(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'speech'), config.source)
  const broker = new Broker()
  const routes = new Routes(models, broker, () => config.language.get())
  ctx.effect(() => () => {
    models.close()
    broker.close()
  }, 'bundsh-speech: downloads and pages')
  registerTool(ctx, broker, models)
  ctx.effect(() => (ctx as unknown as { webServer: WebServer }).webServer.register({
    kind: 'prefix', auth: 'required', path: ROUTE,
    handler: (req, res, peer) => routes.handle(req, res, peer).catch((error: unknown) => {
      ctx.logger.warn(`speech: ${String(error)}`)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }),
  }), 'bundsh-speech: routes')
}
