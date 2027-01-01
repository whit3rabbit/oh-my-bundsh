/** The switches under **Settings > General > Notifications**. */
import { useCallback, useMemo, useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { en, type Key } from './locales.ts'
import css from './Row.module.css'
import { allowed, notify, obstacle, readSettings, writeSettings, type Settings } from './settings.ts'

export interface RowInjected {
  readonly t?: (key: Key, params?: Record<string, string | number>) => string
}

/** The reasons that `settings.ts` and this file raise, as short sentinels, so that they translate. */
const SENTINELS: readonly [string, Key][] = [
  ['Your browser did not allow it.', 'notAllowed'],
  ['This browser cannot show them from a page.', 'cannotShow'],
]

export function Row({ t }: RowInjected) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key) => en[key] ?? key), [t])
  const local = useCallback((text: string): string => {
    for (const [sentinel, key] of SENTINELS) if (text === sentinel) return tr(key)
    if (text === en.obstacleInsecure) return tr('obstacleInsecure')
    if (text === en.obstacleUnsupported) return tr('obstacleUnsupported')
    if (text === en.obstacleDenied) return tr('obstacleDenied')
    return text
  }, [tr])
  const [settings, setSettings] = useState(readSettings)
  const [failure, setFailure] = useState<string>()
  const [busy, setBusy] = useState(false)
  const problem = failure ?? obstacle()
  const on = settings.on && allowed()

  const save = (next: Settings): void => {
    writeSettings(next)
    setSettings(readSettings())
  }
  const switchOn = async (): Promise<void> => {
    setBusy(true)
    try {
      // The only place that asks, because a browser wants a click for it and so should we.
      if (await Notification.requestPermission() !== 'granted') {
        setFailure(obstacle() ?? 'Your browser did not allow it.')
        return
      }
      if (!notify(tr('proofTitle'), { body: tr('proofBody'), tag: 'bundsh-notify' })) {
        setFailure('This browser cannot show them from a page.')
        return
      }
      setFailure(undefined)
      save({ ...settings, on: true })
    } catch {
      setFailure('Your browser did not allow it.')
    } finally {
      setBusy(false)
    }
  }

  return <div className={css.rows}>
    <div className={css.row}>
      <div>
        <div className={css.title}>{tr('titleSwitch')}</div>
        <div className={css.description}>{tr('description')}</div>
        {problem && <div className={css.description} role="alert">{local(problem)}</div>}
      </div>
      <Switch checked={on} label={tr('titleSwitch')} disabled={busy || (!on && obstacle() !== undefined)}
        onChange={(next) => { if (next) void switchOn(); else save({ ...settings, on: false }) }} />
    </div>
    {on && <div className={css.row}>
      <div className={css.title}>{tr('soundTitle')}</div>
      <Switch checked={settings.sound} label={tr('soundTitle')} onChange={(sound) => { save({ ...settings, sound }) }} />
    </div>}
  </div>
}
