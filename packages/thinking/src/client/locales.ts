/**
 * UI copy for `@bundsh/thinking`: zh first, en typed to its keys, then ja, es,
 * fr, de, ru and pt with the same keys. The client apply registers them all
 * into the host's locale service (`ctx.locale`), so the Language setting
 * switches the controls live. Without the service — compositions, the test
 * environment — `t()` reads the browser language, English by default. A key a
 * language lacks falls back to English, like the host's own chain. The effort
 * names themselves (`Low`, `Provider default`) come from the model catalog,
 * so they are data here, not copy.
 */

export const NS = 'bundsh-thinking'

export const zh = {
  title: '推理强度',
  ariaLabel: '推理强度：{label}',
  tooltip: '推理强度（Shift+点击以循环切换）',
  tooltipKeys: '推理强度（Shift+点击或 {keys} 循环切换）',
  filterPlaceholder: '筛选推理强度...',
  emptyModel: '此模型没有可选的推理强度',
  noResults: '没有匹配的推理强度',
  noModel: '此会话未选择模型。',
  choiceGone: '所选的推理强度已不可用。',
  shortcutLabel: '循环切换推理强度',
  blockedNoSession: '没有活动会话',
  blockedNoModel: '此会话未选择模型',
  modelNoEffort: '当前模型不支持推理强度',
  modelOneEffort: '当前模型只有一个推理强度档位',
  modelSwitching: '正在切换模型',
  providerDefault: '提供商默认',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  title: 'Thinking effort',
  ariaLabel: 'Thinking effort: {label}',
  tooltip: 'Thinking effort (Shift+click to cycle)',
  tooltipKeys: 'Thinking effort (Shift+click or {keys} to cycle)',
  filterPlaceholder: 'Filter thinking effort...',
  emptyModel: 'No thinking efforts available for this model',
  noResults: 'No matching effort level',
  noModel: 'No model is selected for this session.',
  choiceGone: 'The selected effort level is no longer available.',
  shortcutLabel: 'Cycle thinking effort',
  blockedNoSession: 'No active session',
  blockedNoModel: 'No model is selected for this session',
  modelNoEffort: 'Current model does not support thinking effort',
  modelOneEffort: 'Current model has only one thinking effort level',
  modelSwitching: 'Model switch in progress',
  providerDefault: 'Provider default',
}

export const ja: Record<Key, string> = {
  title: '推論強度',
  ariaLabel: '推論強度：{label}',
  tooltip: '推論強度（Shift+クリックで切り替え）',
  tooltipKeys: '推論強度（Shift+クリックまたは {keys} で切り替え）',
  filterPlaceholder: '推論強度を絞り込み…',
  emptyModel: 'このモデルで選べる推論強度はありません',
  noResults: '一致する推論強度がありません',
  noModel: 'このセッションではモデルが選択されていません。',
  choiceGone: '選択した推論強度は利用できなくなりました。',
  shortcutLabel: '推論強度を切り替え',
  blockedNoSession: 'アクティブなセッションがありません',
  blockedNoModel: 'このセッションではモデルが選択されていません',
  modelNoEffort: '現在のモデルは推論強度に対応していません',
  modelOneEffort: '現在のモデルで選べる推論強度は 1 つだけです',
  modelSwitching: 'モデルを切り替えています',
  providerDefault: 'プロバイダーの既定',
}

export const es: Record<Key, string> = {
  title: 'Nivel de razonamiento',
  ariaLabel: 'Nivel de razonamiento: {label}',
  tooltip: 'Nivel de razonamiento (Mayús+clic para alternar)',
  tooltipKeys: 'Nivel de razonamiento (Mayús+clic o {keys} para alternar)',
  filterPlaceholder: 'Filtrar nivel de razonamiento...',
  emptyModel: 'Este modelo no tiene niveles de razonamiento disponibles',
  noResults: 'Ningún nivel coincide',
  noModel: 'No hay un modelo seleccionado para esta sesión.',
  choiceGone: 'El nivel seleccionado ya no está disponible.',
  shortcutLabel: 'Alternar nivel de razonamiento',
  blockedNoSession: 'No hay una sesión activa',
  blockedNoModel: 'No hay un modelo seleccionado para esta sesión',
  modelNoEffort: 'El modelo actual no admite el nivel de razonamiento',
  modelOneEffort: 'El modelo actual solo tiene un nivel de razonamiento',
  modelSwitching: 'Cambio de modelo en curso',
  providerDefault: 'Predeterminado del proveedor',
}

export const fr: Record<Key, string> = {
  title: 'Niveau de raisonnement',
  ariaLabel: 'Niveau de raisonnement : {label}',
  tooltip: 'Niveau de raisonnement (Maj+clic pour faire défiler)',
  tooltipKeys: 'Niveau de raisonnement (Maj+clic ou {keys} pour faire défiler)',
  filterPlaceholder: 'Filtrer le niveau de raisonnement...',
  emptyModel: 'Ce modèle n’a aucun niveau de raisonnement disponible',
  noResults: 'Aucun niveau de raisonnement correspondant',
  noModel: 'Aucun modèle n’est sélectionné pour cette session.',
  choiceGone: 'Le niveau de raisonnement choisi n’est plus disponible.',
  shortcutLabel: 'Faire défiler le niveau de raisonnement',
  blockedNoSession: 'Aucune session active',
  blockedNoModel: 'Aucun modèle n’est sélectionné pour cette session',
  modelNoEffort: 'Le modèle actuel ne prend pas en charge le niveau de raisonnement',
  modelOneEffort: 'Le modèle actuel n’a qu’un seul niveau de raisonnement',
  modelSwitching: 'Changement de modèle en cours',
  providerDefault: 'Par défaut (fournisseur)',
}

export const de: Record<Key, string> = {
  title: 'Denkaufwand',
  ariaLabel: 'Denkaufwand: {label}',
  tooltip: 'Denkaufwand (Umschalt+Klick zum Weiterschalten)',
  tooltipKeys: 'Denkaufwand (Umschalt+Klick oder {keys} zum Weiterschalten)',
  filterPlaceholder: 'Denkaufwand filtern...',
  emptyModel: 'Bei diesem Modell lässt sich der Denkaufwand nicht einstellen',
  noResults: 'Keine passende Stufe',
  noModel: 'Für diese Sitzung ist kein Modell ausgewählt.',
  choiceGone: 'Die gewählte Stufe ist nicht mehr verfügbar.',
  shortcutLabel: 'Denkaufwand weiterschalten',
  blockedNoSession: 'Keine aktive Sitzung',
  blockedNoModel: 'Für diese Sitzung ist kein Modell ausgewählt',
  modelNoEffort: 'Beim aktuellen Modell lässt sich der Denkaufwand nicht einstellen',
  modelOneEffort: 'Das aktuelle Modell hat nur eine Stufe für den Denkaufwand',
  modelSwitching: 'Modellwechsel läuft',
  providerDefault: 'Standard des Anbieters',
}

export const ru: Record<Key, string> = {
  title: 'Уровень рассуждений',
  ariaLabel: 'Уровень рассуждений: {label}',
  tooltip: 'Уровень рассуждений (Shift+щелчок меняет его)',
  tooltipKeys: 'Уровень рассуждений (Shift+щелчок или {keys} меняет его)',
  filterPlaceholder: 'Поиск уровня рассуждений...',
  emptyModel: 'У этой модели нет доступных уровней рассуждений',
  noResults: 'Нет подходящего уровня рассуждений',
  noModel: 'Для этой сессии не выбрана модель.',
  choiceGone: 'Выбранный уровень рассуждений больше недоступен.',
  shortcutLabel: 'Переключить уровень рассуждений',
  blockedNoSession: 'Нет активной сессии',
  blockedNoModel: 'Для этой сессии не выбрана модель',
  modelNoEffort: 'У текущей модели нет уровней рассуждений',
  modelOneEffort: 'У текущей модели только один уровень рассуждений',
  modelSwitching: 'Идёт смена модели',
  providerDefault: 'По умолчанию у провайдера',
}

export const pt: Record<Key, string> = {
  title: 'Nível de raciocínio',
  ariaLabel: 'Nível de raciocínio: {label}',
  tooltip: 'Nível de raciocínio (Shift+clique para alternar)',
  tooltipKeys: 'Nível de raciocínio (Shift+clique ou {keys} para alternar)',
  filterPlaceholder: 'Filtrar nível de raciocínio...',
  emptyModel: 'Este modelo não tem níveis de raciocínio disponíveis',
  noResults: 'Nenhum nível de raciocínio corresponde',
  noModel: 'Nenhum modelo está selecionado para esta sessão.',
  choiceGone: 'O nível selecionado não está mais disponível.',
  shortcutLabel: 'Alternar nível de raciocínio',
  blockedNoSession: 'Nenhuma sessão ativa',
  blockedNoModel: 'Nenhum modelo está selecionado para esta sessão',
  modelNoEffort: 'O modelo atual não suporta nível de raciocínio',
  modelOneEffort: 'O modelo atual tem apenas um nível de raciocínio',
  modelSwitching: 'Troca de modelo em andamento',
  providerDefault: 'Padrão do provedor',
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
 * `t` is its bound function, so the Language setting switches the page live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  /** The host effect takes a task that returns the disposer of `register`. */
  effect?: (task: () => (() => void), name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  // The service fills the placeholders.
  return service.bind(NS)
}
