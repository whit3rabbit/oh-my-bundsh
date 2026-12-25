/** Which rules an endpoint needs. The first match wins, and an endpoint that nothing matches gets the original schema. */
import { repair } from './repair.ts'
import type { Schema } from './schema.ts'
import { toSubset } from './subset.ts'

export const dialects = ['kimi', 'gemini', 'openai', 'local'] as const
export type Dialect = typeof dialects[number]

/** What the engine tells about the call. */
export interface Request { readonly provider: string; readonly model: string; readonly api: string; readonly baseURL: string }

const RESPONSES = ['openai-responses', 'openai-codex-responses', 'azure-openai-responses']

export function dialectFor({ provider, model, api, baseURL }: Request, chosen: Readonly<Record<string, Dialect | 'none'>> = {}): Dialect | undefined {
  // pi-ai adapts these itself, and a changed tool invalidates the signed thinking in the conversation.
  if (api === 'anthropic-messages') return undefined
  if (Object.hasOwn(chosen, provider)) return chosen[provider] === 'none' ? undefined : chosen[provider] as Dialect
  // By model, because gateways pass the schema on to the model's own provider.
  if (/kimi|moonshot/iu.test(model)) return 'kimi'
  if (api.startsWith('google-') || /gemini/iu.test(model)) return 'gemini'
  if (RESPONSES.includes(api)) return 'openai'
  if (api === 'openai-completions' && isLoopback(baseURL)) return 'local'
  return undefined
}

function isLoopback(baseURL: string): boolean {
  const host = URL.parse(baseURL)?.hostname ?? ''
  return /^(?:localhost|.+\.localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/u.test(host)
}

export function adapt(schema: Schema, dialect: Dialect): Schema {
  return dialect === 'kimi' || dialect === 'gemini' ? toSubset(schema, dialect) : repair(schema, dialect)
}
