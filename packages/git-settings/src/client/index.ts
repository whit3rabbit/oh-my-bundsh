/** Browser half of `@bundsh/git-settings`: the settings page. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { GitPage } from './GitPage.tsx'

export const inject = ['slots']

export function apply(ctx: Context): void {
  // Right before GitHub & GitLab.
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'bundsh-git-settings', order: 22.5, label: () => 'Git' }, GitPage))
}
