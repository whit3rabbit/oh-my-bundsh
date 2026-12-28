/** Client entry for `@bundsh/network`: one page in two places, for one session beside its chat and for all of them. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { IconGlobeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AllNetwork, SessionNetwork } from './NetworkPage.tsx'

export const inject = ['slots', 'sidebarRightTabs']

const ID = '@bundsh/network'
const PANEL = 'bundsh-network'
const title = (): string => 'Network'

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: ID, kind: PANEL, title,
    guide: [{ id: 'open', order: 60, title, description: () => 'What bundsh sends and receives for this session', icon: IconGlobeOutlineRegular }],
  }), 'bundsh-network: tab')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, SessionNetwork))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, AllNetwork))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: title }, IconGlobeOutlineRegular))
}
