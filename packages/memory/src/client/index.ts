/** Browser half of `@bundsh/memory`: the settings page, and what a turn saved below its answer. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { savedOf } from './api.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { MemoryPage, type PageInjected } from './MemoryPage.tsx'
import { SavedTail, type SavedInjected } from './SavedTail.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-memory': Key
  }
}

export const inject = ['slots', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  const locale = (): string | undefined => (ctx.locale as { getSnapshot?(): { readonly active: string } } | undefined)?.getSnapshot?.().active
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: NS,
    // Below System prompt, the other text that every session gets, and above Speech.
    order: 21.25,
    label: () => t('nav'), locale: NS, inject: (): PageInjected => ({ t, locale }),
  }, MemoryPage))
  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
    name: 'conversation.chat.turnTail', id: NS,
    // After the button that puts files back.
    order: 110,
    locale: NS, inject: (session): SavedInjected => ({ saved: savedOf(session), t, locale }),
  }, SavedTail))
}
