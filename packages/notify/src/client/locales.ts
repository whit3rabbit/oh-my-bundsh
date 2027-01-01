/**
 * UI copy for `@bundsh/notify`: zh first, then en typed to its keys, then ja
 * and es with the same keys. The client apply registers all four into the
 * host's locale service (`ctx.locale`), so the Language setting switches the
 * rows live. Without the service — the tests, standalone compositions —
 * `t()` reads the browser language, English by default. A key a language lacks
 * falls back to English, like the host's own chain.
 */

export const NS = 'bundsh-notify'

export const zh = {
  titleSwitch: '系统通知',
  description: '会话完成、失败或需要你处理，而你没有在查看它时通知。只显示会话的标题。仅对此浏览器生效，且需要此页面保持打开。',
  soundTitle: '通知声音',
  notAllowed: '你的浏览器没有允许。',
  proofTitle: '通知已开启',
  proofBody: '会话的消息会在这里通知你。',
  cannotShow: '此浏览器无法从页面显示通知。',
  bodyFallback: '一个会话',
  obstacleInsecure: '你的浏览器只允许在 localhost 或 HTTPS 下使用通知。',
  obstacleUnsupported: '此窗口无法显示通知。请在浏览器中使用 bundsh。',
  obstacleDenied: '此地址的通知已被阻止。请在浏览器设置中允许通知，然后重新加载。',
}

export const ja: Record<Key, string> = {
  titleSwitch: 'システム通知',
  description: '見ていないときにセッションが完了、失敗、またはあなたを必要としたら、通知します。セッションのタイトルだけを表示します。このブラウザー専用で、このページを開いておく必要があります。',
  soundTitle: '通知音',
  notAllowed: 'ブラウザーが許可しませんでした。',
  proofTitle: '通知はオンです',
  proofBody: 'セッションからの通知がここに届きます。',
  cannotShow: 'このブラウザーは、ページからの通知を表示できません。',
  bodyFallback: 'あるセッション',
  obstacleInsecure: 'このブラウザーでは、localhost または HTTPS でのみ通知を使えます。',
  obstacleUnsupported: 'このウィンドウは通知を表示できません。通知には、ブラウザーで bundsh を使ってください。',
  obstacleDenied: 'このアドレスの通知はブロックされています。ブラウザーの設定で通知を許可してから、再読み込みしてください。',
}

export const es: Record<Key, string> = {
  titleSwitch: 'Notificaciones del sistema',
  description: 'Te avisa por el sistema cuando una sesión termina, falla o te necesita mientras miras otra cosa. Muestra su título. Para este navegador, mientras esta página esté abierta.',
  soundTitle: 'Sonido de notificación',
  notAllowed: 'Tu navegador no lo permitió.',
  proofTitle: 'Las notificaciones están activadas',
  proofBody: 'Aquí recibirás avisos de tus sesiones.',
  cannotShow: 'Este navegador no puede mostrarlas desde una página.',
  bodyFallback: 'Una sesión',
  obstacleInsecure: 'Tu navegador solo lo permite en localhost o por HTTPS.',
  obstacleUnsupported: 'Esta ventana no puede mostrar notificaciones. Usa bundsh en un navegador para tenerlas.',
  obstacleDenied: 'Bloqueadas para esta dirección. Permite las notificaciones en los ajustes de tu navegador y recarga.',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  titleSwitch: 'System notifications',
  description: 'When a session finishes, fails or needs you, and you are not looking at it. Shows its title. For this browser, while this page is open.',
  soundTitle: 'Notification sound',
  notAllowed: 'Your browser did not allow it.',
  proofTitle: 'Notifications are on',
  proofBody: 'You will hear from your sessions here.',
  cannotShow: 'This browser cannot show them from a page.',
  bodyFallback: 'A session',
  obstacleInsecure: 'Your browser allows this only on localhost or over HTTPS.',
  obstacleUnsupported: 'This window cannot show notifications. Use bundsh in a browser for them.',
  obstacleDenied: 'Blocked for this address. Allow notifications in the settings of your browser, then reload.',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, without expanding `$&` and friends in a value. */
function fill(text: string, params?: Record<string, string | number>): string {
  if (params === undefined) return text
  let out = text
  for (const [name, value] of Object.entries(params)) out = out.replaceAll(`{${name}}`, () => String(value))
  return out
}

/** English by default, or the browser's language when we ship it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

function fallback(key: Key, params?: Record<string, string | number>): string {
  const id = activeLanguage()
  const dict = id.startsWith('zh') ? zh : id.startsWith('ja') ? ja : id.startsWith('es') ? es : en
  return fill(dict[key] ?? key, params)
}

/**
 * Register the dictionaries and return `t()`. With the host's locale service,
 * `t` is its bound function, so the Language setting switches the rows live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  effect?: (task: () => () => void, name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, { zh, en, ja, es }), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
