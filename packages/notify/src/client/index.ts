/** Client entry for `@bundsh/notify`: watches the engine's status table, and adds the switches to the General settings. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { Watcher, type Reason } from '../watcher.ts'
import { localeOf, NS, type Key } from './locales.ts'
import { Row } from './Row.tsx'
import { allowed, notify } from './settings.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'bundsh-notify': Key
  }
}

const REASONS: Record<Reason, Key> = {
  'Needs your approval': 'reasonApproval',
  'Has a question': 'reasonQuestion',
  'Has a plan to review': 'reasonPlan',
  'Needs you': 'reasonOther',
  'Failed': 'reasonFailed',
  'Finished': 'reasonFinished',
}

export const inject = ['slots', 'sessions', 'uiSession', 'uiSession:sessionStatus', 'uiWorkspace', 'locale']

export function apply(ctx: Context): void {
  const t = localeOf(ctx)
  ctx.slots.inject('settings.general.group.notifications.item', () => ctx.slots.register({
    name: 'settings.general.group.notifications.item',
    id: 'bundsh-notify',
    order: 0,
    locale: NS,
    inject: () => ({ t }),
  }, Row))

  ctx.effect(() => {
    const status = ctx.uiSession.sessionStatus
    const rowOf = (id: SessionId) => ctx.sessions.list.getSnapshot().byId[id]
    const tabs = new BroadcastChannel('bundsh-notify')
    const watcher = new Watcher<SessionId>(status.getSnapshot(), {
      viewing: id => document.visibilityState === 'visible' && document.hasFocus() && (rowOf(id)?.retainedBy.mainView ?? 0) > 0,
      isChild: (id) => {
        const origin = rowOf(id)?.origin
        return origin === 'subagent' || origin === 'side'
      },
      show(id, reason) {
        if (!allowed()) return undefined
        // Only the title of the session: a lock screen shows this to everyone, and what the request says is on the page.
        const shown = notify(t(REASONS[reason]), { body: (rowOf(id)?.displayTitle || t('bodyFallback')).slice(0, 120), tag: `bundsh-notify:${id}` })
        if (!shown) return undefined
        shown.onclick = () => {
          window.focus()
          shown.close()
          // It opens the session and nothing else. The answer is given on the page.
          ctx.uiWorkspace.openSession(ctx.sessions.subagentAddress(id) ?? id)
        }
        return () => { shown.close() }
      },
      tell: (id) => { tabs.postMessage(id) },
    })
    tabs.onmessage = ({ data }) => { if (typeof data === 'string') watcher.told(data as SessionId) }
    const unsubscribe = status.subscribe(() => { watcher.update(status.getSnapshot()) })
    return () => {
      unsubscribe()
      watcher.stop()
      tabs.close()
    }
  }, 'bundsh-notify: watch the sessions')
}
