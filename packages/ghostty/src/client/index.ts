/**
 * Puts our terminal in the place of the built-in one, whose shortcut, texts, close handling and agent terminals stay in use.
 * Follows `ui-sidebar-terminal/src/client/index.ts` of the engine.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SidebarRightTabParamsMap, TabId } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-terminal-controller/client'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { PluginArtworkTerminal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { TerminalGuide, type TerminalGuideInjected } from '../engine/TerminalGuide.tsx'
import { TerminalTitle } from '../engine/TerminalTitle.tsx'
import type { TerminalInjected } from '../engine/face.ts'
import { LazyTerminalBody } from './LazyTerminalBody.tsx'
import { registerTerminalAccess, type ShortcutsFace } from './terminal-access.ts'

export const inject = ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'webTerminals', 'theme', 'shortcuts']

export interface GhosttyInjected extends TerminalInjected {
  /** Hand every terminal tab back to the built-in terminal. The shells keep running, because the engine owns them. */
  readonly failed: (error: unknown) => void
  /** For the keys that the terminal's name tells. */
  readonly hooks: { readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]> }
}

export function apply(ctx: Context): void {
  const id = '@bundsh/ghostty'
  // The built-in terminal registers these texts.
  const locale = 'sidebarTerminal'
  const t = ctx.locale.bind(locale)
  const view = (sessionId: SessionId, key: string) => {
    const { params, address } = ctx.sidebarRight.tabDomain.occurrence(sessionId, { id: key as TabId }).navigation.getSnapshot() as
      { params: SidebarRightTabParamsMap['terminal'] | undefined; address: string }
    return ctx.webTerminals.view(sessionId, key, address,
      params !== undefined && 'terminalId' in params ? params.terminalId : undefined,
      params !== undefined && 'shellPath' in params ? params.shellPath : undefined)
  }
  // Without `priority` this outranks the built-in type, which takes over again when this one is gone.
  const disposers: (() => unknown)[] = []
  disposers.push(ctx.effect(() => ctx.sidebarRightTabs.register({
    id, kind: 'terminal', multiple: true, title: () => t('title'),
    guide: [{ id: 'new', order: 20, title: () => t('new'), description: () => t('description'), icon: PluginArtworkTerminal }],
  }), 'bundsh-ghostty.type'))
  ctx.effect(() => registerTerminalAccess(ctx.shortcuts as unknown as ShortcutsFace), 'bundsh-ghostty.access')
  let running = true
  const failed = (error: unknown): void => {
    if (!running) return
    running = false
    console.error('bundsh-ghostty: cannot start, so terminals use xterm.js until the page is reloaded', error)
    for (const dispose of disposers) void dispose()
  }
  const inject = (sessionId: SessionId): GhosttyInjected => ({
    view: key => view(sessionId, key),
    keyedHooks: { terminal: key => view(sessionId, key).state },
    failed,
    hooks: { shortcuts: ctx.shortcuts.catalog },
  })
  disposers.push(ctx.effect(() => ctx.slots.inject('sidebar.right.tab.guide.entry', () => ctx.slots.register({
    name: 'sidebar.right.tab.guide.entry', key: id, locale,
    inject: (sessionId): TerminalGuideInjected => ({
      hooks: { shortcuts: ctx.shortcuts.catalog },
      loadShells: signal => ctx.webTerminals.launchShells(sessionId, signal),
      selectShell: (path) => { ctx.webTerminals.selectShell(path) },
    }),
  }, TerminalGuide)), 'bundsh-ghostty.guide'))
  disposers.push(ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: id, locale, inject }, LazyTerminalBody,
  )), 'bundsh-ghostty.body'))
  disposers.push(ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: id, locale, inject }, TerminalTitle,
  )), 'bundsh-ghostty.title'))
}
