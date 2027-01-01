/** Client entry for `@bundsh/mcp`: the row **MCP** below Skills, and its page. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-connector-account/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { IconLinkOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { McpPage, type PageInjected } from './McpPage.tsx'
import { localeOf, NS, type Key } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-mcp': Key
  }
}

export const inject = ['slots', 'locale']

const PANEL = 'bundsh-mcp' as MainPanelId

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: (): PageInjected => ({ t }) }, McpPage))
  // Skills has 2, and the engine's Automation tasks 10.
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 3, label: () => t('nav'), locale: NS }, IconLinkOutlineRegular))
}
