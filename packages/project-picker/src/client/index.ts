/** Client entry for `@bundsh/project-picker`: the button "No project" in the row above the message box of a new session. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { NO_PROJECT_ROUTE, noProjectOf, type NoProject } from '../shared.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { NoProjectButton, type NoProjectInjected } from './NoProjectButton.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-project-picker': Key
  }
}

export const inject = ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'conversation', 'locale']

export function apply(ctx: Context): void {
  let pendingProject: ReturnType<typeof ctx.workspaces.create> | undefined
  const t = localeOf(ctx)
  const project = async () => {
    const known = noProjectOf(ctx.workspaces.list.getSnapshot().items)
    if (known !== undefined) return known
    pendingProject ??= (async () => {
      const response = await fetch(NO_PROJECT_ROUTE, { method: 'POST' })
      if (!response.ok) throw new Error(await response.text())
      return await ctx.workspaces.create({ path: ((await response.json()) as NoProject).path })
    })().finally(() => { pendingProject = undefined })
    return await pendingProject
  }
  ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
    name: 'conversation.hero.options',
    id: 'bundsh-project-picker',
    // First, beside the project's name. The branch (-5) and the engine's worktree control (0) follow.
    order: -10,
    locale: NS,
    inject: (sessionId): NoProjectInjected => ({
      open: async () => {
        const { workspaceId } = await project()
        await ctx.uiWorkspace.openWorkspace(workspaceId, (next) => {
          const [from, to] = [ctx.sessions.scope(sessionId), ctx.sessions.scope(next)]
          if (from === undefined || to === undefined || next === sessionId) return
          // What was typed comes along, as it does when the engine's own menu changes the project.
          const { draft } = ctx.conversation.input.for(from).state.getSnapshot()
          if (draft === '') return
          ctx.conversation.input.for(to).setDraft(draft)
          ctx.conversation.input.for(from).setDraft('')
        })
      },
      t,
    }),
  }, NoProjectButton))
}
