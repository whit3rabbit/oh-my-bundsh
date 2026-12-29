/** Client entry for `@bundsh/mcp`: the row **MCP** below Skills, and its page. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-connector-account/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconLinkOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { McpPage } from './McpPage.tsx'

export const inject = ['slots']

const PANEL = 'bundsh-mcp' as MainPanelId

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, McpPage))
  // Skills has 2, and the engine's Automation tasks 10.
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 3, label: () => 'MCP' }, IconLinkOutlineRegular))
}
