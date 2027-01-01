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
  title: '思考强度',
  ariaLabel: '思考强度：{label}',
  tooltip: '思考强度（Shift+点击以循环切换）',
  tooltipKeys: '思考强度（Shift+点击或 {keys} 循环切换）',
  filterPlaceholder: '筛选思考强度...',
  emptyModel: '此模型没有可选的思考强度',
  noResults: '没有匹配的思考强度',
  noModel: '此会话未选择模型。',
  choiceGone: '所选的思考强度已不可用。',
  shortcutLabel: '循环切换思考强度',
  blockedNoSession: '没有活动会话',
  blockedNoModel: '此会话未选择模型',
  modelNoEffort: '当前模型不支持思考强度',
  modelOneEffort: '当前模型只有一个思考强度档位',
  modelSwitching: '正在切换模型',
  providerDefault: 'Provider default',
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
  title: '思考レベル',
  ariaLabel: '思考レベル：{label}',
  tooltip: '思考レベル（Shift+クリックで切り替え）',
  tooltipKeys: '思考レベル（Shift+クリックまたは {keys} で切り替え）',
  filterPlaceholder: '思考レベルを絞り込み…',
  emptyModel: 'このモデルに選択できる思考レベルはありません',
  noResults: '一致する思考レベルがありません',
  noModel: 'このセッションではモデルが選択されていません。',
  choiceGone: '選択した思考レベルは利用できなくなりました。',
  shortcutLabel: '思考レベルを切り替え',
  blockedNoSession: 'アクティブなセッションがありません',
  blockedNoModel: 'このセッションではモデルが選択されていません',
  modelNoEffort: '現在のモデルは思考レベルに対応していません',
  modelOneEffort: '現在のモデルには思考レベルの選択肢が 1 つしかありません',
  modelSwitching: 'モデルを切り替えています',
  providerDefault: 'Provider default',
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
  providerDefault: 'Provider default',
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
  providerDefault: 'Provider default',
}

export const de: Record<Key, string> = {
  title: 'Denklevel',
  ariaLabel: 'Denklevel: {label}',
  tooltip: 'Denklevel (Umschalt+Klick zum Weiterschalten)',
  tooltipKeys: 'Denklevel (Umschalt+Klick oder {keys} zum Weiterschalten)',
  filterPlaceholder: 'Denklevel filtern...',
  emptyModel: 'Für dieses Modell gibt es keine Denklevel',
  noResults: 'Kein passendes Denklevel',
  noModel: 'Für diese Sitzung ist kein Modell ausgewählt.',
  choiceGone: 'Das gewählte Denklevel ist nicht mehr verfügbar.',
  shortcutLabel: 'Denklevel weiterschalten',
  blockedNoSession: 'Keine aktive Sitzung',
  blockedNoModel: 'Für diese Sitzung ist kein Modell ausgewählt',
  modelNoEffort: 'Das aktuelle Modell unterstützt kein Denklevel',
  modelOneEffort: 'Das aktuelle Modell hat nur ein Denklevel',
  modelSwitching: 'Modellwechsel läuft',
  providerDefault: 'Provider default',
}

export const ru: Record<Key, string> = {
  title: 'Уровень рассуждений',
  ariaLabel: 'Уровень рассуждений: {label}',
  tooltip: 'Уровень рассуждений (Shift+щелчок — переключить)',
  tooltipKeys: 'Уровень рассуждений (Shift+щелчок или {keys} — переключить)',
  filterPlaceholder: 'Фильтровать уровень рассуждений...',
  emptyModel: 'У этой модели нет доступных уровней рассуждений',
  noResults: 'Нет подходящего уровня рассуждений',
  noModel: 'Для этой сессии не выбрана модель.',
  choiceGone: 'Выбранный уровень рассуждений больше недоступен.',
  shortcutLabel: 'Переключить уровень рассуждений',
  blockedNoSession: 'Нет активной сессии',
  blockedNoModel: 'Для этой сессии не выбрана модель',
  modelNoEffort: 'Текущая модель не поддерживает уровень рассуждений',
  modelOneEffort: 'У текущей модели только один уровень рассуждений',
  modelSwitching: 'Идёт смена модели',
  providerDefault: 'Provider default',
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
  choiceGone: 'O nível selecionado já não está disponível.',
  shortcutLabel: 'Alternar nível de raciocínio',
  blockedNoSession: 'Nenhuma sessão ativa',
  blockedNoModel: 'Nenhum modelo está selecionado para esta sessão',
  modelNoEffort: 'O modelo atual não suporta nível de raciocínio',
  modelOneEffort: 'O modelo atual tem apenas um nível de raciocínio',
  modelSwitching: 'Troca de modelo em andamento',
  providerDefault: 'Provider default',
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
