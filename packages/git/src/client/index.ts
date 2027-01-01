/** Browser half of `@bundsh/git`: unified Settings > Git page and the composer request label. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-general/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { GIT_NS } from '../shared.ts'
import { GitPage, type GitPageInjected, type GitRemote, type GitTab } from './GitPage.tsx'
import { NS, localeOf, type Key } from './locales.ts'
import { RequestLabel, type PanelRemote, type RequestLabelInjected } from './RequestLabel.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-git': Key
  }
}

export const inject = ['slots', 'locale', 'remote', 'remote:settings']

export function apply(ctx: Context): void {
  const remote = ctx.remote as unknown as GitRemote & { $on(event: string, listener: () => void): () => void }
  const t = localeOf(ctx)

  // Small pub-sub bridge so external callers (forgeHostSettings, RequestLabel) can open a specific tab.
  let pendingTab: GitTab | undefined
  const tabListeners = new Set<(tab: GitTab) => void>()
  const subscribeTab = (listener: (tab: GitTab) => void): (() => void) => {
    tabListeners.add(listener)
    if (pendingTab !== undefined) {
      const next = pendingTab
      pendingTab = undefined
      listener(next)
    }
    return () => { tabListeners.delete(listener) }
  }
  const openGitSettings = (tab: GitTab = 'general'): void => {
    const nav = (ctx.get as (key: string) => unknown)('settingsNavigation') as { open(target: { section: string }): void } | undefined
    if (tabListeners.size === 0) pendingTab = tab
    else for (const listener of tabListeners) listener(tab)
    nav?.open({ section: GIT_NS })
  }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: GIT_NS,
    order: 22.5,
    label: () => t('nav'),
    locale: NS,
    inject: (): GitPageInjected => ({
      remote,
      subscribeTab,
      t,
      onChanged: (listener) => {
        const stop = [remote.$on('settings/document-updated', listener), ctx.on('connection/reset', listener)]
        return () => { for (const off of stop) off() }
      },
    }),
  }, GitPage))

  // The forge panel's settings buttons lead straight to Settings > Git > GitHub, GitLab & Gitea.
  ctx.inject(['settingsNavigation'], (scope) => {
    scope.effect(() => {
      const withdraw = scope.reflect.provide('forgeHostSettings' as never, { open: () => { openGitSettings('forge') } } as never)
      return () => { void withdraw() }
    }, 'bundsh-git: host settings')
  })

  // The engine's forge panel brings this remote only when Forge is turned on.
  ctx.inject(['remote:forgePanel' as never, 'sessions'], (scope) => {
    const { forgePanel } = scope.remote as unknown as PanelRemote
    scope.slots.inject('conversation.input.right', () => scope.slots.register({
      name: 'conversation.input.right',
      id: GIT_NS,
      order: -5,
      locale: NS,
      inject: (sessionId): RequestLabelInjected => ({
        follow: signal => forgePanel.follow(sessionId, signal),
        onReset: listener => ctx.on('connection/reset', listener),
        openGitSettings: () => { openGitSettings('tokens') },
        t,
        draft: (prompt) => {
          const binding = scope.sessions.binding(sessionId)
          const input = scope.sessions.scope(sessionId)?.get('conversation')?.input
          return binding !== undefined && input?.requestDraftInitialization(binding, { prompt, whenDraftExists: 'append' }) === 'applied'
        },
      }),
    }, RequestLabel))
  })
}
