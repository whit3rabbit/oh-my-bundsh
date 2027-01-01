/** Client entry for `@bundsh/commands`: a button below each answer whose turn changed files, and the keyboard on our pages. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { localeOf, NS, type Key } from './locales.ts'
import { keepFocus } from './keep-focus.ts'
import { RewindTail, type RewindInjected } from './RewindTail.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-rewind': Key
  }
}

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** Held while the message is put into the box of the new session. */
    bundshRewind: unknown
  }
}

export const inject = ['slots', 'sessions', 'uiWorkspace', 'conversation', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  ctx.effect(() => keepFocus(document))
  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
    name: 'conversation.chat.turnTail',
    id: 'bundsh-rewind',
    // After the engine's list of the changed files.
    order: 100,
    locale: NS,
    inject: (sessionId): RewindInjected => ({
      session: sessionId,
      t,
      again: async ({ atSeq, prompt }) => {
        const child = await ctx.uiWorkspace.forkSession(sessionId, undefined, { atSeq })
        const held = ctx.sessions.retain(child, { source: 'bundshRewind' })
        try {
          ctx.uiWorkspace.openSession(child)
          await held.ready
          const scope = ctx.sessions.scope(child)
          // It is only put there. The user sends it.
          if (scope !== undefined) ctx.conversation.input.for(scope).setDraft(prompt)
        } finally {
          held.release()
        }
      },
    }),
  }, RewindTail))
}
