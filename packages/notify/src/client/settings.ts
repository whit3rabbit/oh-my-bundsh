/** The choices of the user. They belong to this browser, as its permission does. */
const KEY = 'bundsh-notify'

export interface Settings { readonly on: boolean; readonly sound: boolean }

export function readSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<keyof Settings, unknown>> | null
    return { on: stored?.on === true, sound: stored?.sound !== false }
  } catch {
    // Not ours, or no storage.
    return { on: false, sound: true }
  }
}

export function writeSettings(settings: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* Without storage it stays as it was. */ }
}

/** Why this page cannot notify, or nothing when it can or may ask. */
export function obstacle(): string | undefined {
  if (!window.isSecureContext) return 'Your browser allows this only on localhost or over HTTPS.'
  if (typeof Notification === 'undefined') return 'This window cannot show notifications. Use bundsh in a browser for them.'
  if (Notification.permission === 'denied') return 'Blocked for this address. Allow notifications in the settings of your browser, then reload.'
  return undefined
}

export const allowed = (): boolean => readSettings().on && obstacle() === undefined && Notification.permission === 'granted'

/** Returns nothing where the browser refuses, as Chrome on Android does. */
export function notify(title: string, options: NotificationOptions): Notification | undefined {
  try { return new Notification(title, { ...options, silent: !readSettings().sound }) } catch { return undefined }
}
