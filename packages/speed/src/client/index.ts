/** Client entry for `@bundsh/speed`: the speed in `conversation.input.right`, left of the other controls. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { Speed, type SpeedInjected } from './Speed.tsx'

export const inject = ['slots', 'sessions']

export function apply(ctx: Context): void {
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right',
    id: 'bundsh-speed',
    // First, because its width changes: the controls after it then stay in place.
    order: -10,
    // Not `useTrajectory`, which has these numbers too: it would keep the whole Trajectory view up to date in every session.
    inject: (sessionId): SpeedInjected => ({ events: ctx.sessions.binding(sessionId)?.eventSource }),
  }, Speed))
}
