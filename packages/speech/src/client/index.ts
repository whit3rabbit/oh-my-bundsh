/** Browser half of `@bundsh/speech`: the microphone, files, and Settings > Speech. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { CommandUiContract } from '@deepseek-ai/dsh-client-commands/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { DraftAttachmentId } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { IconMicrophoneOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import workerCode from 'bundsh:worker'
import { ROUTE, SPEECH_NS } from '../shared.ts'
import { SpeechError } from './errors.ts'
import { serveJobs } from './jobs.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { SpeechInput, type SpeechInputInjected } from './SpeechInput.tsx'
import { SpeechPage, type SpeechPageInjected } from './SpeechPage.tsx'
import { SpeechStore, type LocaleState, type SpeechRemote } from './store.ts'
import { Transcriber, type WorkerLike } from './transcriber.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-speech': Key
  }
}

export const inject = ['slots', 'locale', 'remote', 'remote:settings', 'commandUi', 'conversation', 'sessions']

/** What the message box uses for its own files. The engine's public type of the service leaves it out. */
interface Attachments {
  createDrafts(session: SessionId, files: readonly File[], uploadImages: boolean): readonly { readonly id: DraftAttachmentId }[]
  releaseDraftAttachments(drafts: readonly { readonly id: DraftAttachmentId }[]): void
}

async function load(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(`${ROUTE}/${path}`, { credentials: 'same-origin', signal })
  if (response.status === 404) throw new SpeechError('modelMissing')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.arrayBuffer()
}

/** A plugin serves one script only, so the worker is text in it. */
function createWorker(): WorkerLike {
  const url = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }))
  try {
    return new Worker(url) as WorkerLike
  } finally {
    // Firefox starts to read it only after this turn.
    setTimeout(() => { URL.revokeObjectURL(url) }, 10_000)
  }
}

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  const remote = ctx.remote as unknown as SpeechRemote & { $on(event: string, listener: () => void): () => void }
  const conversation = ctx.conversation as typeof ctx.conversation & Attachments
  const locale = ctx.locale as unknown as LocaleState
  const store = new SpeechStore(remote, locale)
  const transcriber = new Transcriber(load, createWorker)
  // Apart from the one above, so that the user does not wait for a long file of the agent.
  const ofAgent = new Transcriber(load, createWorker)
  ctx.effect(() => serveJobs(load, store, ofAgent), 'bundsh-speech: files of the agent')
  ctx.effect(() => () => {
    store.close()
    transcriber.stop()
    ofAgent.stop()
  }, 'bundsh-speech: models')
  // The language may be changed in another window.
  const refresh = (): void => { if (store.getSnapshot().state !== undefined) void store.refresh() }
  ctx.effect(() => remote.$on('settings/document-updated', refresh), 'bundsh-speech: settings')

  /** The message boxes that are on the screen. */
  const boxes = new Map<string, (file: File) => void>()
  ctx.effect(() => (ctx.get('commandUi') as CommandUiContract).register({
    name: 'transcribe',
    label: () => t('menu'),
    description: () => t('menuHint'),
    icon: IconMicrophoneOutlineRegular,
    available: ({ sessionId }) => boxes.has(sessionId) && !store.getSnapshot().refused,
    ui: {
      kind: 'action',
      run: ({ sessionId }) => {
        const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,video/*,.mkv' })
        input.onchange = () => {
          const file = input.files?.[0]
          if (file !== undefined) boxes.get(sessionId)?.(file)
        }
        input.click()
      },
    },
  }), 'bundsh-speech: menu')

  ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
    name: 'conversation.input.activity',
    // The place holds one. The voice input of the engine, which a user can install, has 0 and wins.
    priority: 10,
    locale: NS,
    inject: (): SpeechInputInjected => ({
      store, locale, transcriber, t,
      attach: (session, file) => {
        const drafts = conversation.createDrafts(session, [file], false)
        const scope = ctx.sessions.scope(session)
        if (scope !== undefined && conversation.input.for(scope).addAttachments(drafts.map(({ id }) => id))) return true
        conversation.releaseDraftAttachments(drafts)
        return false
      },
      focusInput: (session) => {
        const scope = ctx.sessions.scope(session)
        if (scope !== undefined) conversation.input.for(scope).focus()
      },
      receive: (session, take) => {
        boxes.set(session, take)
        return () => { if (boxes.get(session) === take) boxes.delete(session) }
      },
    }),
  }, SpeechInput))

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SPEECH_NS,
    // Below System prompt.
    order: 21.5,
    label: () => t('nav'),
    locale: NS,
    inject: (): SpeechPageInjected => ({ store, locale, t }),
  }, SpeechPage))
}
