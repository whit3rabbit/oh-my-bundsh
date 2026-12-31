/** Browser half of `@bundsh/forge`: a settings page for more hosts, and a label beside the message box. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-general/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { FORGE_NS } from '../shared.ts'
import { HostsPage, type HostsPageInjected, type HostsRemote } from './HostsPage.tsx'
import { RequestLabel, type PanelRemote, type RequestLabelInjected } from './RequestLabel.tsx'

export const inject = ['slots', 'remote', 'remote:settings']

export function apply(ctx: Context): void {
  const remote = ctx.remote as unknown as HostsRemote & { $on(event: string, listener: () => void): () => void }
  const openGitSettings = (): void => {
    const nav = (ctx.get as (key: string) => unknown)('settingsNavigation') as { open(target: { section: string }): void } | undefined
    nav?.open({ section: 'bundsh-git-settings' })
  }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: FORGE_NS,
    order: 23,
    label: () => 'GitHub & GitLab',
    inject: (): HostsPageInjected => ({
      remote,
      openGitSettings,
      onChanged: (listener) => {
        const stop = [remote.$on('settings/document-updated', listener), ctx.on('connection/reset', listener)]
        return () => { for (const off of stop) off() }
      },
    }),
  }, HostsPage))

  // The panel's settings buttons would otherwise lead to the engine's own bundle, which is not installed and must not be:
  // it brings a second worktree service.
  ctx.inject(['settingsNavigation'], (scope) => {
    scope.effect(() => {
      const withdraw = scope.reflect.provide('forgeHostSettings' as never, { open: () => { scope.settingsNavigation.open({ section: FORGE_NS }) } } as never)
      return () => { void withdraw() }
    }, 'bundsh-forge: host settings')
  })

  // The engine's panel brings this remote, and may start after this page.
  ctx.inject(['remote:forgePanel' as never, 'sessions'], (scope) => {
    const { forgePanel } = scope.remote as unknown as PanelRemote
    scope.slots.inject('conversation.input.right', () => scope.slots.register({
      name: 'conversation.input.right',
      id: FORGE_NS,
      order: -5,
      inject: (sessionId): RequestLabelInjected => ({
        follow: signal => forgePanel.follow(sessionId, signal),
        onReset: listener => ctx.on('connection/reset', listener),
        openGitSettings,
        draft: (prompt) => {
          const binding = scope.sessions.binding(sessionId)
          const input = scope.sessions.scope(sessionId)?.get('conversation')?.input
          return binding !== undefined && input?.requestDraftInitialization(binding, { prompt, whenDraftExists: 'append' }) === 'applied'
        },
      }),
    }, RequestLabel))
  })
}
