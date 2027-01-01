import z from '@deepseek-ai/schemastery'
import { SOURCE } from './models.generated.ts'

export const Config = z.object({
  /** Where models are downloaded from, such as a mirror. They must still have the hashes in models.generated.ts. For a file only. */
  source: z.string().default(SOURCE),
  /** The language that is spoken. Empty is that of the page. Volatile, so that a choice works without a restart. */
  language: z.string().default('').volatile(),
})

/** The settings as the engine hands them to the plugin. */
export interface Live {
  readonly source: string
  readonly language: { get(): string }
}
