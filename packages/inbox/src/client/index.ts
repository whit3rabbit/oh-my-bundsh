/** Client entry for `@bundsh/inbox`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconMailReadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { InboxPage } from './InboxPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-inbox'
const title = (): string => 'Inbox'

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, InboxPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: title }, IconMailReadOutlineRegular))
}
