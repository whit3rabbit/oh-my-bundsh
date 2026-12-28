/** Browser half of `@bundsh/system-prompt`: the settings page. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { SYSTEM_PROMPT_NS } from '../shared.ts'
import { PromptPage, type PromptPageInjected, type PromptRemote } from './PromptPage.tsx'

export const inject = ['slots', 'remote', 'remote:settings']

export function apply(ctx: Context): void {
  const remote = ctx.remote as unknown as PromptRemote & { $on(event: string, listener: () => void): () => void }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SYSTEM_PROMPT_NS,
    // Below Agent presets, which add their own instructions to this text.
    order: 21,
    label: () => 'System prompt',
    inject: (): PromptPageInjected => ({
      remote,
      onChanged: (listener) => {
        const stop = [remote.$on('settings/document-updated', listener), ctx.on('connection/reset', listener)]
        return () => { for (const off of stop) off() }
      },
    }),
  }, PromptPage))
}
