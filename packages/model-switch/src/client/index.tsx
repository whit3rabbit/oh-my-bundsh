/**
 * Browser half of `@bundsh/model-switch`: settings page, plan-review model
 * picker, and subagent header model badge.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ClientRemote, SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { MODEL_SWITCH_NS, type ModelSelectionConfig } from '../shared.ts'
import { ConfigStore, type ConfigSettingsRemote } from './config-store.ts'
import { en, zh, ja, es, fr, de, ru, pt, type LocaleKey } from './locales.ts'
import type { ModelCatalogAccess, ModelCatalogLike } from './ModelPicker.tsx'
import {
  PlanReviewComposer,
  selectPlanReview,
  type PlanReviewComposerInjected,
} from './PlanReviewComposer.tsx'
import { SessionLabelStore } from './session-label-store.ts'
import { SettingsSection, type SettingsInjected } from './SettingsSection.tsx'
import { SubagentModelBadge, type SubagentModelBadgeInjected } from './SubagentModelBadge.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-model-switch': LocaleKey
  }
}

interface RemoteModelsHost {
  models: {
    catalog(): Promise<
      | { ok: true; value: ModelCatalogLike }
      | { ok: false; error: { code: string; message: string } }
    >
  }
}

interface SessionsListSnapshot {
  projectionsBySession?: Record<string, {
    values?: {
      modelSelection?: {
        next?: ModelSelectionConfig | null
        lastUsed?: ModelSelectionConfig | null
      }
    }
  } | undefined>
}

interface SessionsHost {
  list: {
    getSnapshot(): SessionsListSnapshot
  }
}

export const inject = [
  'slots',
  'locale',
  'sessions',
  'remote',
  'remote:session',
  'remote:settings',
  'remote:models',
]

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(MODEL_SWITCH_NS, { zh, en, ja, es, fr, de, ru, pt }), 'bundsh-model-switch: dictionaries')

  const t = ctx.locale.bind(MODEL_SWITCH_NS) as (key: LocaleKey, params?: Record<string, string>) => string
  const sessions = ctx.sessions as unknown as SessionsHost
  const remote = ctx.remote as unknown as ClientRemote & ConfigSettingsRemote & RemoteModelsHost
  const store = new ConfigStore(remote)
  const labels = new SessionLabelStore()

  ctx.effect(() => {
    const refresh = (): void => {
      void store.refresh().catch((cause: unknown) => {
        console.warn('bundsh-model-switch: failed to refresh settings', cause)
      })
    }
    const offSettings = remote.$on('settings/document-updated', refresh)
    const offConnection = ctx.on('connection/reset', refresh)
    refresh()
    return () => {
      offSettings()
      offConnection()
    }
  }, 'bundsh-model-switch: settings mirror')

  const currentSelection = (sessionId: SessionId): ModelSelectionConfig | undefined => {
    const snapshot = sessions.list.getSnapshot()
    const selection = snapshot.projectionsBySession?.[sessionId]?.values?.modelSelection
    const picked = selection?.next ?? selection?.lastUsed ?? undefined
    if (picked === undefined || !picked.provider || !picked.model) return undefined
    return {
      provider: picked.provider,
      model: picked.model,
      ...(picked.reasoningEffort === undefined ? {} : { reasoningEffort: String(picked.reasoningEffort) }),
    }
  }

  let catalogInFlight: Promise<ModelCatalogLike> | undefined
  const access: ModelCatalogAccess = {
    loadCatalog() {
      if (catalogInFlight !== undefined) return catalogInFlight
      catalogInFlight = (async () => {
        const result = await remote.models.catalog()
        if (!result.ok) {
          throw new Error(`${result.error.code}: ${result.error.message}`)
        }
        return result.value
      })().finally(() => { catalogInFlight = undefined })
      return catalogInFlight
    },
    currentSelection,
  }

  const settingsInject = (): SettingsInjected => ({
    store,
    access,
    t,
  })

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'model-switch',
    order: 15,
    label: () => t('nav'),
    locale: MODEL_SWITCH_NS,
    inject: settingsInject,
  }, SettingsSection))

  const planInject = (): PlanReviewComposerInjected => ({
    store,
    labels,
    access,
    t,
  })

  ctx.slots.inject('conversation.composer', () => ctx.slots.register({
    name: 'conversation.composer',
    select: selectPlanReview,
    priority: -10,
    locale: MODEL_SWITCH_NS,
    inject: planInject,
  }, PlanReviewComposer))

  const badgeInject = (): SubagentModelBadgeInjected => ({ labels })

  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
    name: 'conversation.session.header.actions',
    id: 'bundsh-model-switch-badge',
    order: 5,
    inject: badgeInject,
  }, SubagentModelBadge))
}
