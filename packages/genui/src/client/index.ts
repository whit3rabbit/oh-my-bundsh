/** Client entry for `@bundsh/genui`: draws every ```ui block of the chat as a card. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import workerCode from 'bundsh:worker'
import { FENCE, WASM_ROUTE } from '../shared.ts'
import { CardFence, type CardInjected } from './Card.tsx'
import { Evaluator } from './evaluator.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { visible } from './visible.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-genui': Key
  }
}

export const inject = ['slots', 'sessions', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  // Nothing is fetched or started before the first card.
  const evaluator = new Evaluator(
    async () => {
      const response = await fetch(WASM_ROUTE, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`${WASM_ROUTE} answered ${response.status}`)
      return WebAssembly.compile(await response.arrayBuffer())
    },
    () => {
      const url = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }))
      const worker = new Worker(url)
      // The browser may read the address later than this line.
      setTimeout(() => { URL.revokeObjectURL(url) }, 10_000)
      return worker
    },
  )
  ctx.effect(() => () => { evaluator.stop() }, 'bundsh-genui: worker')

  ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
    name: 'conversation.chat.markdown.fence',
    key: FENCE,
    id: 'bundsh-genui',
    locale: NS,
    inject: (sessionId): CardInjected => ({
      sessionId,
      evaluator,
      t,
      draft: (messages) => {
        // Here, because everything that a card writes into the message box passes this function.
        const text = messages.map(visible).filter(message => message.trim() !== '').join('\n\n')
        if (text === '') return true
        const scope = ctx.sessions.scope(sessionId)
        const binding = ctx.sessions.binding(sessionId)
        const conversation = scope?.get('conversation')
        if (scope === undefined || binding === undefined || conversation === undefined) return false
        // After what the user has typed, never in its place. Only the user sends it.
        if (conversation.input.requestDraftInitialization(binding, { prompt: text, whenDraftExists: 'append' }) !== 'applied') return false
        conversation.input.for(scope).focus()
        return true
      },
    }),
  }, CardFence))
}
