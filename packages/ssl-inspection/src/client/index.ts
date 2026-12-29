/** Client entry for `@bundsh/ssl-inspection`: a page, and an icon that opens it. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { InspectionButton, type InspectionButtonInjected } from './InspectionButton.tsx'
import { InspectionPage } from './InspectionPage.tsx'

export const inject = ['slots', 'layout']

const PANEL = 'bundsh-ssl-inspection' as MainPanelId

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, InspectionPage))
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: PANEL,
    inject: (): InspectionButtonInjected => ({ panel: PANEL, open: () => { ctx.layout.selectPanel(PANEL) } }),
  }, InspectionButton))
}
