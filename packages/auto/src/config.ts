import z from '@deepseek-ai/schemastery'
import { SOURCE } from './model.ts'
import { ASK_AT, MAX_CHARS, WAIT_SECONDS, type Choice } from './shared.ts'

/** From which score on a call is asked about, up to 1. A higher one misses more. */
const limit = () => z.number().min(0).max(1)
/** Without a value, the defaults in shared.ts count. */
const tuning = () => ({
  askAt: limit(),
  instructions: z.string(),
  maxChars: z.number().min(MAX_CHARS.min).max(MAX_CHARS.max),
  waitSeconds: z.number().min(WAIT_SECONDS.min).max(WAIT_SECONDS.max),
})

/** Volatile, so that a choice on the settings page works without a restart. `source` is for a file only. */
export const Config = z.object({
  /** Where /auto setup downloads from. The files must still have the hashes in model.ts. */
  source: z.string().default(SOURCE),
  /** The limit of the local model. Each other approver has its own. */
  askAt: limit().default(ASK_AT).volatile(),
  approver: z.union(['bert', 'jev', 'text'] as const).default('bert').volatile(),
  bert: z.object({ url: z.string().default(''), askAt: limit() }).default({ url: '' }).volatile(),
  jev: z.object({
    service: z.union(['openrouter', 'typesafe', 'custom'] as const).default('openrouter'),
    url: z.string().default(''),
    model: z.string().default(''),
    ...tuning(),
  }).default({ service: 'openrouter', url: '', model: '' }).volatile(),
  text: z.object({
    provider: z.string().default(''),
    model: z.string().default(''),
    reasoningEffort: z.string(),
    ...tuning(),
  }).default({ provider: '', model: '' }).volatile(),
  /** `destructive` checks only calls that also match a pattern in policy.ts. */
  scope: z.union(['destructive', 'all'] as const).default('destructive').volatile(),
})

/** The settings as the engine hands them to the plugin. */
export type Live = { readonly source: string } & { readonly [K in keyof Choice]: { get(): unknown } }
