/**
 * Client entry for `@bundsh/context`: a ring with a percentage in `conversation.input.right` that opens the popup, instead of the
 * engine's ring below the message box.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { ContextControl } from './ContextControl.tsx'

export const inject = ['slots']

export function apply(ctx: Context): void {
  // An engine without this slot always shows its ring. Two meters would be worse than that one.
  ctx.slots.inject('conversation.composer.meter', function* () {
    yield ctx.slots.register({ name: 'conversation.composer.meter' }, () => null)
    yield ctx.slots.register({ name: 'conversation.input.right', id: 'bundsh-context', order: 10 }, ContextControl)
  })
}
