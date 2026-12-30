/** Client entry for `@bundsh/ssl-proxy`: a page in the place of the chat, and its row in the list on the left. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconEyeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SslProxyPage } from './SslProxyPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-ssl-proxy'

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, SslProxyPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: () => 'SSL proxy' }, IconEyeOutlineRegular))
}
