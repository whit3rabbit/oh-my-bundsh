/**
 * Client entry for `@bundsh/context`: two gauges in `conversation.input.right`. A ring with a percentage opens the popup and
 * takes the place of the engine's ring below the message box. The speed of the model is left of the other controls.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { ContextControl } from './ContextControl.tsx'
import { localeOf, NS, type Key } from './locales.ts'
import { Speed, type SpeedInjected } from './Speed.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-context': Key
  }
}

export const inject = ['slots', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  // An engine without this slot always shows its ring. Two meters would be worse than that one.
  ctx.slots.inject('conversation.composer.meter', function* () {
    yield ctx.slots.register({ name: 'conversation.composer.meter' }, () => null)
    yield ctx.slots.register({
      name: 'conversation.input.right', id: 'bundsh-context', order: 10,
      locale: NS,
      inject: () => ({ t }),
    }, ContextControl)
  })

  // On its own, so that neither gauge is missing because of what only the other one needs.
  ctx.inject(['sessions'], (scope) => {
    scope.slots.inject('conversation.input.right', () => scope.slots.register({
      name: 'conversation.input.right',
      id: 'bundsh-speed',
      // First, because its width changes: the controls after it then stay in place.
      order: -10,
      locale: NS,
      // Not `useTrajectory`, which has these numbers too: it would keep the whole Trajectory view up to date in every session.
      inject: (sessionId): SpeedInjected => ({ events: scope.sessions.binding(sessionId)?.eventSource, t }),
    }, Speed))
  })
}
