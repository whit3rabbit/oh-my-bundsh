import z from '@deepseek-ai/schemastery'
import type { Target } from './shared.ts'

const TargetSchema: z<Target> = z.object({
  provider: z.string().required(),
  model: z.string().required(),
  reasoningEffort: z.string(),
})

/** Volatile, so that a saved route works without a restart of the plugin. */
export const Config = z.object({
  routes: z.array(z.object({
    id: z.string().required(),
    name: z.string().default(''),
    simple: z.array(TargetSchema).default([]),
    normal: z.array(TargetSchema).default([]),
    hard: z.array(TargetSchema).default([]),
  })).default([]).volatile(),
})
