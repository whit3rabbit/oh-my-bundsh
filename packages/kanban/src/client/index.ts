/** Client entry for `@bundsh/kanban`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { KanbanPage, type PageInjected } from './KanbanPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-kanban'
const title = (): string => 'Kanban'

export function apply(ctx: Context): void {
  // Asked for at the click: the service belongs to another plugin, which may load later.
  const openSession = (id: string): void => { (ctx.get('uiWorkspace' as never) as { openSession(id: string): void } | undefined)?.openSession(id) }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, inject: (): PageInjected => ({ openSession }) }, KanbanPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 11, label: title }, IconChecklistOutlineRegular))
}
