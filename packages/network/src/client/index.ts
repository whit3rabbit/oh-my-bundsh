/** Client entry for `@bundsh/network`: a page for everything. `@bundsh/session-info` shows one session. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { localeOf, NS, type Key } from './locales.ts'
import { NetworkButton, type NetworkButtonInjected } from './NetworkButton.tsx'
import { AllNetwork, type NetworkPageInjected } from './NetworkPage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-network': Key
  }
}

export const inject = ['slots', 'layout', 'locale']

const PANEL = 'bundsh-network' as MainPanelId

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: (): NetworkPageInjected => ({ t }) }, AllNetwork))
  // Not a row in `sidebar.panellist`: an audit is rarely opened, so it stays out of the way of the pages that are.
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: PANEL,
    locale: NS,
    inject: (): NetworkButtonInjected => ({ panel: PANEL, t, open: () => { ctx.layout.selectPanel(PANEL) } }),
  }, NetworkButton))
}
