/** Browser half of `@bundsh/router`: the settings page, and the label at the message box. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { localeOf, NS, type Key } from './locales.ts'
import { RouteLabel } from './RouteLabel.tsx'
import { RoutesPage, type RoutesPageInjected, type RoutesRemote } from './RoutesPage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-router': Key
  }
}

export const inject = ['slots', 'locale', 'remote', 'remote:settings', 'remote:models']

export function apply(ctx: Context): void {
  const remote = ctx.remote as unknown as RoutesRemote & { $on(event: string, listener: () => void): () => void }
  const t = localeOf(ctx)

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'bundsh-router',
    // Below Models and Providers, above Model switch.
    order: 14,
    label: () => t('nav'),
    locale: NS,
    inject: (): RoutesPageInjected => ({
      remote,
      t,
      onChanged: (listener) => {
        const stop = [remote.$on('settings/document-updated', listener), ctx.on('connection/reset', listener)]
        return () => { for (const off of stop) off() }
      },
    }),
  }, RoutesPage))

  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'bundsh-router', order: 20,
    locale: NS,
    inject: () => ({ t }),
  }, RouteLabel))
}
