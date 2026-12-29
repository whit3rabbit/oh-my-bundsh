/** Client entry for `@bundsh/session-info`: a view beside Trajectory, a tab of the sidebar on the right, and Settings > Prices. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { IconInfoOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { PricesPage } from './PricesPage.tsx'
import { SessionInfoTab, SessionInfoView } from './SessionInfo.tsx'

export const inject = ['slots', 'sidebarRightTabs']

const ID = '@bundsh/session-info'
const KIND = 'bundsh-session-info'
const title = (): string => 'Session info'

export function apply(ctx: Context): void {
  // Right after Trajectory (10), before Statistics (40).
  ctx.slots.inject('conversation.view', () => ctx.slots.register({ name: 'conversation.view', id: KIND, order: 20, label: title }, SessionInfoView))
  // After Models and what belongs to it.
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'bundsh-prices', order: 22, label: () => 'Prices' }, PricesPage))
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: ID, kind: KIND, title,
    guide: [{ id: 'open', order: 40, title, description: () => 'What this session did and sent: its runs, tokens, the prompt and the stored data', icon: IconInfoOutlineRegular }],
  }), 'bundsh-session-info: tab')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, SessionInfoTab))
}
