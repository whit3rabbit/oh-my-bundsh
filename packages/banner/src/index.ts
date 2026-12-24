import type { Context } from '@deepseek-ai/cordis'
import manifest from '../package.json' with { type: 'json' }

export const name = 'bundsh-banner'

export function apply(_ctx: Context): void {
  // stderr, because stdout carries the reply or the protocol in non-interactive profiles.
  process.stderr.write(`bundsh plugins ${manifest.version}\n`)
}
