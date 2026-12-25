import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { registerEdit } from './edit.ts'
import { registerSearch } from './search.ts'

export const name = 'bundsh-tool-ast'

export const inject = ['tools', 'subprocess', 'fs', 'workingDirectory']

export interface Limits {
  /** Matches or replacements shown for one call. */
  maxMatches: number
  /** Bytes shown of one match. */
  maxTextBytes: number
  /** Bytes shown for one call. */
  maxResultBytes: number
  /** Files one ast_edit call may change. */
  maxFiles: number
  timeoutMs: number
}

const limit = (value: number): z<number> => z.natural().min(1).default(value)

export const Config: z<Partial<Limits>, Limits> = z.object({
  maxMatches: limit(100),
  maxTextBytes: limit(2000),
  maxResultBytes: limit(64 * 1024),
  maxFiles: limit(200),
  timeoutMs: limit(30_000),
})

export function apply(ctx: Context, config: Limits): void {
  registerSearch(ctx, config)
  registerEdit(ctx, config)
}
