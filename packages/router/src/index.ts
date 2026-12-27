/**
 * @bundsh/router: routes that choose a model for each message, and another one when it fails. This half routes;
 * `src/client` has the settings page and the label at the message box.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { AdapterRegistrationHandle } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-agent'
import { RouterAdapter } from './adapter.ts'
import { Config } from './config.ts'
import { ROUTER_PROVIDER, STATUS_ROUTE, WINDOWS_ROUTE, readRoutes } from './shared.ts'

export { Config }

export const name = 'bundsh-router'
export const inject = ['llm']

interface ApiRouteHost {
  fetch: {
    register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void
  }
}

export function apply(ctx: Context, config: { routes: { get(): unknown } }): void {
  let routes = readRoutes(config.routes.get())
  const adapter = new RouterAdapter(ctx, () => routes)
  let registration: AdapterRegistrationHandle | undefined

  // Without a route the provider does not exist, so nobody sees an empty group in the model menu.
  const register = (): void => {
    if (registration === undefined && routes.length > 0) registration = ctx.llm.registerAdapter([ROUTER_PROVIDER], adapter)
    else registration?.replace(routes.length > 0 ? [ROUTER_PROVIDER] : [])
  }
  register()

  ctx.on('loader/volatile-update', () => {
    const next = readRoutes(config.routes.get())
    if (JSON.stringify(next) === JSON.stringify(routes)) return
    routes = next
    register()
  })
  ctx.on('agent/disposed', ({ agent }) => { adapter.forget(agent.id) })

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const get = (path: string, answer: (url: URL) => unknown): void => {
      scope.effect(() => connection.fetch.register({
        path,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: async request => Response.json(await answer(new URL(request.url)) ?? null, { headers: { 'cache-control': 'no-store' } }),
      }), `bundsh-router: ${path}`)
    }
    get(STATUS_ROUTE, url => adapter.statusOf(url.searchParams.get('session') ?? ''))
    get(WINDOWS_ROUTE, () => adapter.windows())
  })
}
