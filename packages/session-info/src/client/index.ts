/** Client entry for `@bundsh/session-info`: one tab of the sidebar on the right, beside a session's chat. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { IconInfoOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SessionInfoTab } from './SessionInfo.tsx'

export const inject = ['slots', 'sidebarRightTabs']

const ID = '@bundsh/session-info'
const KIND = 'bundsh-session-info'
const title = (): string => 'Session info'

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: ID, kind: KIND, title,
    guide: [{ id: 'open', order: 40, title, description: () => 'What this session did and sent: its runs, tokens, the prompt and the stored data', icon: IconInfoOutlineRegular }],
  }), 'bundsh-session-info: tab')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, SessionInfoTab))
}
