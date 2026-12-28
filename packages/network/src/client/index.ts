/** Client entry for `@bundsh/network`: a page for everything. `@bundsh/session-info` shows one session. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconGlobeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AllNetwork } from './NetworkPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-network'
const title = (): string => 'Network'

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, AllNetwork))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 12, label: title }, IconGlobeOutlineRegular))
}
