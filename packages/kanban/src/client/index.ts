/** Client entry for `@bundsh/kanban`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { KanbanPage, type PageInjected } from './KanbanPage.tsx'
import { localeOf, NS, type Key } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-kanban': Key
  }
}

export const inject = ['slots', 'locale']

const PANEL = 'bundsh-kanban'

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  // Asked for at the click: the service belongs to another plugin, which may load later.
  const openSession = (id: string): void => { (ctx.get('uiWorkspace' as never) as { openSession(id: string): void } | undefined)?.openSession(id) }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: (): PageInjected => ({ openSession, t }) }, KanbanPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 11, label: () => t('nav'), locale: NS }, IconChecklistOutlineRegular))
}
