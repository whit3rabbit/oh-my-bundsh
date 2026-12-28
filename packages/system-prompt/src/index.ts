/**
 * @bundsh/system-prompt: puts the user's text where the engine's system prompt starts. This half changes the prompt;
 * `src/client` has the settings page.
 */
import type { Context } from '@deepseek-ai/cordis'
import * as engine from '@deepseek-ai/dsh-system-prompt'
import type { AssembledSection } from '@deepseek-ai/dsh-system-prompt'
import { Config } from './config.ts'
import { DEFAULT_ROUTE, MODEL_LINE, render } from './shared.ts'

export { Config }

export const name = 'bundsh-system-prompt'
export const inject = ['systemPrompt']

/** The engine exports the text of this section, but not its name. The package on npm, which has our types, lacks the text. */
const IDENTITY_SECTION = 'harness:identity'
const { HARNESS_IDENTITY_TEXT } = engine as unknown as { HARNESS_IDENTITY_TEXT: string }

interface ApiRouteHost {
  fetch: {
    register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void
  }
}

export function apply(ctx: Context, config: { text: { get(): string | undefined } }): void {
  ctx.on('system-prompt/assemble', async (_assembly, _context, next) => {
    const assembly = await next()
    const text = config.text.get()
    if (text === undefined) return assembly
    const change = (section: AssembledSection): AssembledSection => {
      // Without `interpolate: false`, the engine would refuse every message over a name in braces that it does not know.
      if (section.name === IDENTITY_SECTION) return { ...section, text: render(text, assembly.variables.model, new Date()), interpolate: false }
      // It is part of the text on the page. Any other persona belongs to a mode or to a child agent, and stays.
      if (section.name === engine.PERSONA_PREFIX_SECTION && section.text.trim() === MODEL_LINE) return { ...section, text: '' }
      return section
    }
    return { ...assembly, sections: assembly.sections.map(change) }
  })

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    scope.effect(() => connection.fetch.register({
      path: DEFAULT_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => Response.json({ text: `${HARNESS_IDENTITY_TEXT}\n\n${MODEL_LINE}` }, { headers: { 'cache-control': 'no-store' } }),
    }), `bundsh-system-prompt: ${DEFAULT_ROUTE}`)
  })
}
