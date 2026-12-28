/**
 * @bundsh/skills-manager host entry.
 *
 * Provides authenticated HTTP routes and skill providers for browsing, toggling, creating, importing, and
 * trashing local, project, external-agent, and (when @bundsh/marketplace is enabled) marketplace skills.
 * User-only: registers no agent tools and makes no network requests at startup.
 */
import { homedir } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-subprocess'
import { NpxSkills } from './npx-skills.ts'
import { SkillsManagerProvider } from './provider.ts'
import { registerRoutes } from './routes.ts'
import { ManagerStore } from './store.ts'
import type { MarketplaceBridge } from './types.ts'

export const name = 'bundsh-skills-manager'
export const inject = ['agents', 'skills']

export function apply(ctx: Context): void {
  const store = new ManagerStore(process.env.DSH_HOME ?? `${homedir()}/.dsh`)
  const provider = new SkillsManagerProvider(ctx, store)

  let bridge: MarketplaceBridge | undefined

  // Optional bridge to @bundsh/marketplace: both plugins work independently.
  ctx.inject(['bundshMarketplace' as never], (inner) => {
    const found = inner.get('bundshMarketplace' as never) as MarketplaceBridge | undefined
    if (!found) return
    bridge = found
    provider.setBridge(found)
    const unsubscribe = found.onChange(() => { provider.invalidate() })
    inner.effect(() => () => {
      unsubscribe()
      if (bridge === found) {
        bridge = undefined
        provider.setBridge(undefined)
      }
    }, 'bundsh-skills-manager: marketplace bridge')
  })

  // Optional: without it, the page has no buttons for `npx skills`.
  let npx: NpxSkills | undefined
  ctx.inject(['subprocess'], (inner) => {
    npx = new NpxSkills(inner, store)
    inner.effect(() => () => { npx = undefined }, 'bundsh-skills-manager: npx skills')
  })

  // Optional HTTP routes: headless profiles without `connection` still boot cleanly.
  ctx.inject(['connection' as never], (inner) => {
    const dispose = registerRoutes(inner, store, provider, () => bridge, () => npx)
    inner.effect(() => dispose, 'bundsh-skills-manager: routes')
  })
}
