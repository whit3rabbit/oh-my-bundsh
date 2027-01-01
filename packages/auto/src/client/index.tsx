/** Browser half of `@bundsh/auto`: the worker of the local model, and Settings > Auto mode. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { localeOf, NS, type Key } from './locales.ts'
import { AutoPage, type AutoPageInjected, type AutoRemote } from './AutoPage.tsx'
import { keepWorker } from './worker.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-auto': Key
  }
}

export function apply(ctx: Context): void {
  // It must not wait for anything that only the settings page needs.
  ctx.effect(keepWorker, 'bundsh-auto: worker')

  ctx.inject(['slots', 'locale', 'remote', 'remote:settings', 'remote:models', 'remote:credentials'] as never, (scope: Context) => {
    const remote = scope.remote as unknown as AutoRemote & { $on(event: string, listener: () => void): () => void }
    const t = localeOf(scope)
    scope.slots.inject('settings.section', () => scope.slots.register({
      name: 'settings.section',
      id: 'bundsh-auto',
      // Below Smart routes and Model switch.
      order: 16,
      label: () => t('nav'),
      locale: NS,
      inject: (): AutoPageInjected => ({
        remote,
        t,
        onChanged: (listener) => {
          const stop = [remote.$on('settings/document-updated', listener), remote.$on('credentials/reference-updated', listener), scope.on('connection/reset', listener)]
          return () => { for (const off of stop) off() }
        },
      }),
    }, AutoPage))
  })
}
