/**
 * Browser entry for `@bundsh/providers`: mounts the searchable, icon-rich Providers
 * catalog under Settings → Providers (right below Models) with its own sidebar icon.
 */
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClientContext, DshPrimitives } from './dsh-types.ts'
import { NS, zh, en, ja, es, fr, de, ru, pt, type Translate } from './locales.ts'
import { ProvidersCatalogApp } from './ProvidersCatalogApp.tsx'
import { ensureStyles } from './styles.ts'

function ProvidersNavIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2.25" width="12" height="4.5" rx="1.2" />
      <rect x="2" y="9.25" width="12" height="4.5" rx="1.2" />
      <circle cx="4.6" cy="4.5" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="4.6" cy="11.5" r="0.65" fill="currentColor" stroke="none" />
      <path d="M7.5 4.5h4M7.5 11.5h4" />
    </svg>
  )
}

export const inject = [
  'slots',
  'locale',
  'remote',
  'remote:credentials',
  'remote:llm',
  'remote:settings',
  'remote:models',
  'configForms',
]

export function apply(ctx: ClientContext): void {
  ensureStyles()
  const ui = primitives as unknown as DshPrimitives
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'bundsh-providers: locale')
  const t = ctx.locale.bind(NS)
  const configForms = ctx.configForms.describe()

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: NS,
    order: 12,
    label: () => t('nav'),
    locale: NS,
  }, (runtime?: { t?: Translate }) => (
    <ProvidersCatalogApp
      ctx={ctx}
      ui={ui}
      remote={ctx.remote}
      configForms={configForms}
      t={runtime?.t}
    />
  )))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: NS,
  }, ProvidersNavIcon))
}
