/** Client entry for `@bundsh/ssl-inspection`: a page, and an icon that opens it. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { InspectionButton, type InspectionButtonInjected } from './InspectionButton.tsx'
import { InspectionPage, type InspectionPageInjected } from './InspectionPage.tsx'
import { localeOf, NS, type Key } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-ssl-inspection': Key
  }
}

export const inject = ['slots', 'layout', 'locale']

const PANEL = 'bundsh-ssl-inspection' as MainPanelId

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: (): InspectionPageInjected => ({ t }) }, InspectionPage))
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: PANEL,
    locale: NS,
    inject: (): InspectionButtonInjected => ({ panel: PANEL, t, open: () => { ctx.layout.selectPanel(PANEL) } }),
  }, InspectionButton))
}
