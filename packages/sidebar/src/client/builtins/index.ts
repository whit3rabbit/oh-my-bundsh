/**
 * Built-in registration: the plugin registers its own tab pages and file
 * previewers through the same {@link BetterSidebarService} external plugins
 * use — eating its own dogfood. The descriptors live next to their feature
 * modules (tabs.tsx / viewers.tsx); this module only aggregates them and
 * owns the disposer lifecycle (cordis auto-invokes it on fiber disposal,
 * HMR-safe).
 */
import type { Context } from '../../shared/context-types.ts'
import type { AgentCardBadgeComponent } from '../agent-card-badges.tsx'
import type { BetterSidebarService } from '../service.ts'
import { whileSidechatInstalled } from '../sidechat/sidechat-official.tsx'
import { builtinTabs, sidechatTab } from './tabs.tsx'
import { builtinViewers } from './viewers.tsx'

/**
 * Register all built-in tabs and viewers with the service. Returns a
 * disposer that unregisters everything (cordis auto-invokes it on fiber
 * disposal). The `ctx` is threaded into the descriptor factory that needs it
 * (the bottom terminal's `onClose` probes `ctx.webTerminals` to end the host
 * process; components read `ctx.betterSidebar` from their props).
 */
export function registerBuiltins(
  ctx: Context,
  service: BetterSidebarService,
  AgentCardBadges?: AgentCardBadgeComponent,
): () => void {
  const disposers: (() => void)[] = []
  for (const tab of builtinTabs(ctx, AgentCardBadges)) {
    disposers.push(service.registerTab(tab))
  }
  // The hub is about the engine's side conversation plugin. Without it, all the page can do is offer an install,
  // which fails: the compiled engine cannot load that plugin yet.
  disposers.push(whileSidechatInstalled(ctx, () => service.registerTab(sidechatTab)))
  for (const viewer of builtinViewers()) {
    disposers.push(service.registerFileViewer(viewer))
  }
  return () => {
    for (const d of disposers) {
      try { d() }
      catch { /* already disposed */ }
    }
  }
}
