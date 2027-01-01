/**
 * Client entry for `@bundsh/thinking`:
 * 1. Decorates bare `/effort` with a `popupSelect` picker over `ctx.modelDirectories`.
 * 2. Adds a 1-click inline effort control to `conversation.input.right`.
 * 3. Registers the shortcut `thinking.cycle`, `Ctrl+Shift+E` by default (`Cmd+Shift+E` in a browser on macOS), to cycle thinking effort.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { CommandUiContract, SelectOption } from '@deepseek-ai/dsh-client-commands/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { buildEffortChoices, cycleEffortChoice, effectiveEffortOf } from '../effort.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { cycleDefaults } from './shortcut.ts'
import { EffortControl, findCurrentModel, type EffortControlInjected } from './EffortControl.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-thinking': Key
  }
}

const CYCLE = 'thinking.cycle' as ShortcutCommandId

export const inject = ['slots', 'commandUi', 'modelDirectories', 'sessions', 'shortcuts', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  const isSelectable = (sessionId: SessionId): boolean => {
    const address = ctx.sessions.subagentAddress(sessionId)
    return address === undefined || address.mode === 'continuable'
  }

  const commandUi = ctx.get('commandUi') as CommandUiContract
  ctx.effect(() => commandUi.decorate({
    name: 'effort',
    available: session => isSelectable(session.sessionId),
    ui: {
      kind: 'popupSelect',
      searchLabels: () => ({
        placeholder: t('filterPlaceholder'),
        empty: t('emptyModel'),
        noResults: t('noResults'),
      }),
      options: async (session) => {
        const state = await ctx.modelDirectories.directoryFor(session.sessionId).load()
        if (state.current === null) return []
        const model = findCurrentModel(state)
        const choices = buildEffortChoices(model?.reasoning, state.current.provider, t('providerDefault'))
        const effective = effectiveEffortOf(state.current.reasoningEffort, model?.reasoning)
        return choices.map((choice): SelectOption => ({
          id: choice.key,
          label: choice.label,
          ...(choice.description === undefined ? {} : { detail: choice.description }),
          ...(choice.effort === effective ? { active: true } : {}),
        }))
      },
      onSelect: async (option, session) => {
        const directory = ctx.modelDirectories.directoryFor(session.sessionId)
        const state = directory.store.getSnapshot()
        if (state.current === null) {
          throw new Error(t('noModel'))
        }
        const model = findCurrentModel(state)
        const choice = buildEffortChoices(model?.reasoning, state.current.provider)
          .find(item => item.key === option.id)
        if (choice === undefined) {
          throw new Error(t('choiceGone'))
        }
        const result = await directory.select({
          provider: state.current.provider,
          model: state.current.model,
          ...(choice.effort === undefined ? {} : { reasoningEffort: choice.effort }),
        })
        if (!result.ok) {
          throw new Error(`${result.error.code}: ${result.error.message}`)
        }
      },
    },
  }), 'bundsh-thinking: /effort decoration')

  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right',
    id: 'bundsh-thinking-effort',
    order: 0,
    locale: NS,
    inject: (sessionId): EffortControlInjected => {
      const directory = ctx.modelDirectories.directoryFor(sessionId)
      const available = isSelectable(sessionId)
      return {
        available,
        directory: directory.store,
        t,
        shortcuts: ctx.shortcuts.catalog,
        shortcutKeys: () => {
          const keys = ctx.shortcuts.catalog.getSnapshot().find(entry => entry.id === CYCLE)?.keys ?? []
          // Only the keycaps for Windows come with their separators.
          return keys.join(ctx.shortcuts.platform === 'linux' ? '+' : '')
        },
        load: () => {
          if (available) directory.load().catch(() => {})
        },
        select: selection => available
          ? directory.select(selection)
          : Promise.resolve(undefined),
      }
    },
  }, EffortControl))

  ctx.effect(() => ctx.shortcuts.register({
    id: CYCLE,
    label: () => t('shortcutLabel'),
    aliases: ['thinking effort', 'reasoning effort', 'effort'],
    defaults: cycleDefaults,
    regions: ['page', 'editable'],
    modals: [],
    resolve: ({ target }) => {
      const el = target?.closest<HTMLElement>('[data-conversation-session]')
        ?? document.querySelector<HTMLElement>('[data-conversation-session]')
      const sessionId = el?.dataset.conversationSession as SessionId | undefined
      if (!sessionId || !isSelectable(sessionId)) {
        return { status: 'blocked', reason: t('blockedNoSession') }
      }
      let directory: ReturnType<typeof ctx.modelDirectories.directoryFor>
      try {
        directory = ctx.modelDirectories.directoryFor(sessionId)
      } catch {
        return { status: 'blocked', reason: t('blockedNoSession') }
      }
      const state = directory.store.getSnapshot()
      if (state.current === null) {
        return { status: 'blocked', reason: t('blockedNoModel') }
      }
      const model = findCurrentModel(state)
      const choices = buildEffortChoices(model?.reasoning, state.current.provider)
      if (choices.length <= 1) {
        return {
          status: 'blocked',
          reason: choices.length === 0
            ? t('modelNoEffort')
            : t('modelOneEffort'),
        }
      }
      if (state.pending !== null && (state.pending.provider !== state.current.provider || state.pending.model !== state.current.model)) {
        return { status: 'blocked', reason: t('modelSwitching') }
      }
      const baseEffort = state.pending !== null
        ? state.pending.reasoningEffort
        : state.current.reasoningEffort
      const effective = effectiveEffortOf(baseEffort, model?.reasoning)
      const next = cycleEffortChoice(choices, effective, 1)
      if (next === undefined) {
        return { status: 'blocked', reason: t('modelNoEffort') }
      }
      const { provider, model: modelId } = state.current
      return {
        status: 'handled',
        run: () => {
          void directory.select({
            provider,
            model: modelId,
            ...(next.effort === undefined ? {} : { reasoningEffort: next.effort }),
          }).catch(() => {})
        },
      }
    },
  }), 'bundsh-thinking: shortcut')
}
