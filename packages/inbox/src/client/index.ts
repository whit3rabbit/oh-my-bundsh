/** Client entry for `@bundsh/inbox`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { IconMailReadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { InboxPage, type PageInjected } from './InboxPage.tsx'
import { localeOf, NS, type Key } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-inbox': Key
  }
}

export const inject = ['slots', 'locale']

const PANEL = 'bundsh-inbox'

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  // Asked for at the click: the service belongs to another plugin, which may load later.
  const openSession = (id: string): void => { (ctx.get('uiWorkspace' as never) as { openSession(id: string): void } | undefined)?.openSession(id) }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: (): PageInjected => ({ openSession, t }) }, InboxPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: () => t('nav'), locale: NS }, IconMailReadOutlineRegular))
}
