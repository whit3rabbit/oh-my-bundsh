/** Sends each tool's schema in the form that the model's endpoint accepts. The engine still checks arguments against the original. */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { adapt, type Dialect, dialectFor, dialects, type Request } from './dialects.ts'
import type { Schema } from './schema.ts'

export const name = 'bundsh-schema-compat'

export interface Options {
  /** Rules per provider id, for an endpoint that is recognized wrongly or not at all. */
  dialects: Record<string, Dialect | 'none'>
}

export const Config: z<Partial<Options>, Options> = z.object({
  dialects: z.dict(z.union([...dialects, 'none'] as const)).default({}),
})

type Listener = (request: Request, parameters: Schema, next: () => Schema) => Schema

export function apply(ctx: Context, config: Options): void {
  const adapted = new Map(dialects.map(dialect => [dialect, new WeakMap<Schema, Schema>()]))
  // Engines before the one that added this event never send it. The published types do not have it yet.
  const events = ctx as unknown as { on(event: string, listener: Listener): void }
  events.on('llm-pi-ai/tool-parameters', (request, _parameters, next) => {
    const schema = next()
    const dialect = dialectFor(request, config.dialects)
    if (!dialect) return schema
    const cache = adapted.get(dialect)!
    let sent = cache.get(schema)
    if (!sent) {
      try {
        sent = adapt(schema, dialect)
      } catch (error) {
        // The endpoint may still accept the original, and a throw here would fail the whole request.
        ctx.logger.warn(`schema-compat: sent a tool schema unchanged, because the ${dialect} rules failed: ${String(error)}`)
        sent = schema
      }
      cache.set(schema, sent)
    }
    return sent
  })
}
