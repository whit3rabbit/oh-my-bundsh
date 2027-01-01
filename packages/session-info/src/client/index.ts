/** Client entry for `@bundsh/session-info`: a view beside Trajectory, a tab of the sidebar on the right, and Settings > Prices. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { IconInfoOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { PricesPage, type PricesInjected } from './PricesPage.tsx'
import { SessionInfoTab, SessionInfoView, type SessionInfoInjected } from './SessionInfo.tsx'
import { localeOf, NS, type Key } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-session-info': Key
  }
}

export const inject = ['slots', 'locale', 'sidebarRightTabs']

const ID = '@bundsh/session-info'
const KIND = 'bundsh-session-info'

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  const title = (): string => t('nav')
  // Right after Trajectory (10), before Statistics (40).
  ctx.slots.inject('conversation.view', () => ctx.slots.register({ name: 'conversation.view', id: KIND, order: 20, label: title, locale: NS, inject: (): SessionInfoInjected => ({ t }) }, SessionInfoView))
  // After Models and what belongs to it.
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'bundsh-prices', order: 22, label: () => t('prices'), locale: NS, inject: (): PricesInjected => ({ t }) }, PricesPage))
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: ID, kind: KIND, title,
    guide: [{ id: 'open', order: 40, title, description: () => t('guideDesc'), icon: IconInfoOutlineRegular }],
  }), 'bundsh-session-info: tab')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID, inject: (): SessionInfoInjected => ({ t }) }, SessionInfoTab))
}
