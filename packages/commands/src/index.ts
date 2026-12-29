/** @bundsh/commands: slash commands that are too small for a plugin of their own. Each has a file or a folder here. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands'
import { registerInit } from './init.ts'
import { registerRewind, rewindServices } from './rewind/index.ts'

export const name = 'bundsh-commands'

/** Only what every command needs. One that needs more waits for it alone, so that the others work without it. */
export const inject = ['commands']

export function apply(ctx: Context): void {
  registerInit(ctx)
  ctx.inject(rewindServices as never, registerRewind)
}
