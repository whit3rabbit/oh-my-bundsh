/** Client entry for `@bundsh/inbox`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconMailReadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { InboxPage, type PageInjected } from './InboxPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-inbox'
const title = (): string => 'Inbox'

export function apply(ctx: Context): void {
  // Asked for at the click: the service belongs to another plugin, which may load later.
  const openSession = (id: string): void => { (ctx.get('uiWorkspace' as never) as { openSession(id: string): void } | undefined)?.openSession(id) }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, inject: (): PageInjected => ({ openSession }) }, InboxPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: title }, IconMailReadOutlineRegular))
}
