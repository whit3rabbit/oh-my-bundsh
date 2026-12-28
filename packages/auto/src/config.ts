import z from '@deepseek-ai/schemastery'
import { SOURCE } from './model.ts'
import { ASK_AT, type Choice } from './shared.ts'

/** Volatile, so that a choice on the settings page works without a restart. `source` is for a file only. */
export const Config = z.object({
  /** Where /auto setup downloads from. The files must still have the hashes in model.ts. */
  source: z.string().default(SOURCE),
  /** The score from which a call is asked about, up to 1. A higher one misses more. */
  askAt: z.number().min(0).max(1).default(ASK_AT).volatile(),
  approver: z.union(['bert', 'jev', 'text'] as const).default('bert').volatile(),
  bert: z.object({ url: z.string().default('') }).default({ url: '' }).volatile(),
  jev: z.object({
    service: z.union(['openrouter', 'typesafe', 'custom'] as const).default('openrouter'),
    url: z.string().default(''),
    model: z.string().default(''),
  }).default({ service: 'openrouter', url: '', model: '' }).volatile(),
  text: z.object({
    provider: z.string().default(''),
    model: z.string().default(''),
    reasoningEffort: z.string(),
  }).default({ provider: '', model: '' }).volatile(),
  /** `destructive` checks only calls that also match a pattern in policy.ts. */
  scope: z.union(['destructive', 'all'] as const).default('destructive').volatile(),
})

/** The settings as the engine hands them to the plugin. */
export type Live = { readonly source: string } & { readonly [K in keyof Choice]: { get(): unknown } }
