/** Client entry for `@bundsh/network`: a page for everything. `@bundsh/session-info` shows one session. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { NetworkButton, type NetworkButtonInjected } from './NetworkButton.tsx'
import { AllNetwork } from './NetworkPage.tsx'

export const inject = ['slots', 'layout']

const PANEL = 'bundsh-network' as MainPanelId

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, AllNetwork))
  // Not a row in `sidebar.panellist`: an audit is rarely opened, so it stays out of the way of the pages that are.
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: PANEL,
    inject: (): NetworkButtonInjected => ({ panel: PANEL, open: () => { ctx.layout.selectPanel(PANEL) } }),
  }, NetworkButton))
}
