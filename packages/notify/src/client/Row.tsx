/** The switches under **Settings > General > Notifications**. */
import { useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './Row.module.css'
import { allowed, notify, obstacle, readSettings, writeSettings, type Settings } from './settings.ts'

export function Row() {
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
      if (!notify('Notifications are on', { body: 'You will hear from your sessions here.', tag: 'bundsh-notify' })) {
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
        <div className={css.title}>System notifications</div>
        <div className={css.description}>When a session finishes, fails or needs you, and you are not looking at it. Shows its title. For this browser, while this page is open.</div>
        {problem && <div className={css.description} role="alert">{problem}</div>}
      </div>
      <Switch checked={on} label="System notifications" disabled={busy || (!on && obstacle() !== undefined)}
        onChange={(next) => { if (next) void switchOn(); else save({ ...settings, on: false }) }} />
    </div>
    {on && <div className={css.row}>
      <div className={css.title}>Notification sound</div>
      <Switch checked={settings.sound} label="Notification sound" onChange={(sound) => { save({ ...settings, sound }) }} />
    </div>}
  </div>
}
