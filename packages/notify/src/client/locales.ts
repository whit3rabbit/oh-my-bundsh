/**
 * UI copy for `@bundsh/notify`: zh first, then en typed to its keys, then ja,
 * es, fr, de, ru and pt with the same keys. The client apply registers all
 * eight into the host's locale service (`ctx.locale`), so the Language setting
 * switches the rows live. Without the service — the tests, standalone
 * compositions — `t()` reads the browser language, English by default. A key a
 * language lacks falls back to English, like the host's own chain.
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
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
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
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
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
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
}

export const fr: Record<Key, string> = {
  titleSwitch: 'Notifications système',
  description: 'Prévient par le système quand une session se termine, échoue ou a besoin de vous pendant que vous regardez autre chose. Montre son titre. Pour ce navigateur, tant que cette page est ouverte.',
  soundTitle: 'Son de notification',
  notAllowed: 'Votre navigateur ne l\u2019a pas permis.',
  proofTitle: 'Les notifications sont activées',
  proofBody: 'Vous aurez des nouvelles de vos sessions ici.',
  cannotShow: 'Ce navigateur ne peut pas les afficher depuis une page.',
  bodyFallback: 'Une session',
  obstacleInsecure: 'Votre navigateur ne le permet que sur localhost ou en HTTPS.',
  obstacleUnsupported: 'Cette fenêtre ne peut pas afficher de notifications. Utilisez bundsh dans un navigateur pour en avoir.',
  obstacleDenied: 'Bloquées pour cette adresse. Autorisez les notifications dans les réglages de votre navigateur, puis rechargez.',
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
}

export const de: Record<Key, string> = {
  titleSwitch: 'Systembenachrichtigungen',
  description: 'Wenn eine Sitzung endet, fehlschlägt oder dich braucht, während du etwas anderes ansiehst. Zeigt ihren Titel. Für diesen Browser, solange diese Seite offen ist.',
  soundTitle: 'Benachrichtigungston',
  notAllowed: 'Dein Browser hat es nicht erlaubt.',
  proofTitle: 'Benachrichtigungen sind an',
  proofBody: 'Hier melden sich deine Sitzungen.',
  cannotShow: 'Dieser Browser kann sie nicht von einer Seite zeigen.',
  bodyFallback: 'Eine Sitzung',
  obstacleInsecure: 'Dein Browser erlaubt das nur auf localhost oder über HTTPS.',
  obstacleUnsupported: 'Dieses Fenster kann keine Benachrichtigungen zeigen. Nutze bundsh dafür in einem Browser.',
  obstacleDenied: 'Für diese Adresse blockiert. Erlaube Benachrichtigungen in den Einstellungen deines Browsers und lade neu.',
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
}

export const ru: Record<Key, string> = {
  titleSwitch: 'Системные уведомления',
  description: 'Сообщает через систему, когда сессия завершается, падает или нуждается в вас, пока вы смотрите на другое. Показывает её название. Только для этого браузера, пока эта страница открыта.',
  soundTitle: 'Звук уведомлений',
  notAllowed: 'Ваш браузер этого не разрешил.',
  proofTitle: 'Уведомления включены',
  proofBody: 'Здесь ваши сессии дадут о себе знать.',
  cannotShow: 'Этот браузер не может показать их со страницы.',
  bodyFallback: 'Сессия',
  obstacleInsecure: 'Ваш браузер разрешает это только на localhost или через HTTPS.',
  obstacleUnsupported: 'Это окно не может показывать уведомления. Для них используйте bundsh в браузере.',
  obstacleDenied: 'Заблокировано для этого адреса. Разрешите уведомления в настройках браузера и перезагрузите страницу.',
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
}

export const pt: Record<Key, string> = {
  titleSwitch: 'Notificações do sistema',
  description: 'Avisa pelo sistema quando uma sessão termina, falha ou precisa de você enquanto você olha para outra coisa. Mostra o título dela. Para este navegador, enquanto esta página estiver aberta.',
  soundTitle: 'Som de notificação',
  notAllowed: 'Seu navegador não permitiu.',
  proofTitle: 'As notificações estão ativadas',
  proofBody: 'Você terá notícias das suas sessões aqui.',
  cannotShow: 'Este navegador não pode mostrá-las a partir de uma página.',
  bodyFallback: 'Uma sessão',
  obstacleInsecure: 'Seu navegador só permite isso no localhost ou por HTTPS.',
  obstacleUnsupported: 'Esta janela não pode mostrar notificações. Use o bundsh em um navegador para tê-las.',
  obstacleDenied: 'Bloqueadas para este endereço. Permita as notificações nas configurações do seu navegador e recarregue.',
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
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
  reasonApproval: 'Needs your approval',
  reasonQuestion: 'Has a question',
  reasonPlan: 'Has a plan to review',
  reasonOther: 'Needs you',
  reasonFailed: 'Failed',
  reasonFinished: 'Finished',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, in one pass, so that a value which looks like one stays as it is. */
function fill(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/gu, (whole, name: string) => Object.hasOwn(params, name) ? String(params[name]) : whole)
}

/** English by default, or the browser's language when we ship it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

const DICTS: Record<string, Record<Key, string>> = { zh, ja, es, fr, de, ru, pt, en }

function fallback(key: Key, params?: Record<string, string | number>): string {
  const id = activeLanguage()
  const base = id.split('-')[0] ?? 'en'
  return fill((DICTS[base] ?? en)[key] ?? key, params)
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
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  // The service fills the placeholders.
  return service.bind(NS)
}
