/**
 * UI copy for `@bundsh/system-prompt`: every language we ship, with en typed to
 * the key set the others share. The client apply registers them all into the
 * host's locale service (`ctx.locale`), so the Language setting switches the
 * page live. Without the service — the page tests, standalone compositions —
 * `t()` reads the browser language, English by default. A key a language lacks
 * falls back to English, like the host's own chain.
 */

export const NS = 'bundsh-system-prompt'

export const zh = {
  nav: '系统提示词',
  title: '系统提示词',
  introModes: '系统提示词以这段文本开头，对所有项目生效，对子智能体也是如此。工具、计划模式、MCP 服务器和所选模式会在其后附加各自的说明。聊天模式和极简模式不使用它，因为两者各自带有完整的提示词。',
  introNext: '修改从下一条消息开始生效。已打开的会话仍会保留旧文本，因此要完整生效请新开一个会话。',
  readOnly: '这些设置在这里是只读的。',
  openingLabel: '开头文本',
  stateUnsaved: '未保存',
  stateDefault: '默认',
  stateCustomized: '已自定义',
  hintEmpty: '不填写文本时，系统提示词以工具的说明开头。',
  save: '保存',
  insertDate: '插入日期',
  undoChanges: '撤销修改',
  keepIt: '保留',
  deleteMyText: '删除我的文本',
  resetToDefault: '恢复默认',
  hintDate1: ' 会替换为今天的日期，',
  hintDate2: ' 会替换为当前使用的模型。除极简模式外，每个模式都会随你的消息把日期告诉模型。',
  showDefault: '显示默认文本',
  loadError: '默认文本加载失败（{status}）',
  noSettings: '引擎没有此插件的设置',
  notSaved: '保存失败：{reason}',
}

export const ja: Record<Key, string> = {
  nav: 'システムプロンプト',
  title: 'システムプロンプト',
  introModes: 'システムプロンプトはこのテキストで始まります。すべてのプロジェクトに適用され、サブエージェントも同じです。ツール、計画モード、MCP サーバー、選択したモードが、その後にそれぞれの指示を追加します。チャットモードと最小モードは、それぞれ独自の完全なプロンプトを持っているため、このテキストを使いません。',
  introNext: '変更は次のメッセージから有効になります。開いているセッションは古いテキストを保持したままなので、全体に反映させたい場合は新しいセッションを始めてください。',
  readOnly: 'これらの設定はここでは読み取り専用です。',
  openingLabel: '冒頭のテキスト',
  stateUnsaved: '未保存',
  stateDefault: 'デフォルト',
  stateCustomized: 'カスタム',
  hintEmpty: 'テキストがない場合、システムプロンプトはツールの指示から始まります。',
  save: '保存',
  insertDate: '日付を挿入',
  undoChanges: '変更を元に戻す',
  keepIt: '保持する',
  deleteMyText: '自分のテキストを削除',
  resetToDefault: 'デフォルトに戻す',
  hintDate1: ' は今日の日付に、',
  hintDate2: ' は使用中のモデルに置き換わります。最小モード以外のすべてのモードは、すでにメッセージとともに日付をモデルに伝えています。',
  showDefault: 'デフォルトを表示',
  loadError: 'デフォルトのテキストを読み込めませんでした（{status}）',
  noSettings: 'エンジンにこのプラグインの設定がありません',
  notSaved: '保存できませんでした：{reason}',
}

export const es: Record<Key, string> = {
  nav: 'Prompt del sistema',
  title: 'Prompt del sistema',
  introModes: 'El prompt del sistema comienza con este texto, en todos los proyectos y también para los subagentes. Las herramientas, el modo de planificación, los servidores MCP y el modo elegido añaden sus propias instrucciones después. El modo Chat y el modo mínimo no lo usan, porque cada uno tiene un prompt completo propio.',
  introNext: 'Un cambio vale a partir del siguiente mensaje. Una sesión abierta sigue teniendo el texto antiguo, así que empieza una nueva para el efecto completo.',
  readOnly: 'Estos ajustes son de solo lectura aquí.',
  openingLabel: 'Texto inicial',
  stateUnsaved: 'Sin guardar',
  stateDefault: 'Predeterminado',
  stateCustomized: 'Personalizado',
  hintEmpty: 'Sin texto, el prompt del sistema empieza con las instrucciones de las herramientas.',
  save: 'Guardar',
  insertDate: 'Insertar fecha',
  undoChanges: 'Deshacer cambios',
  keepIt: 'Conservarlo',
  deleteMyText: 'Borrar mi texto',
  resetToDefault: 'Restaurar el predeterminado',
  hintDate1: ' se convierte en la fecha de hoy, y ',
  hintDate2: ' en el modelo en uso. Todos los modos salvo el modo mínimo ya le dicen la fecha al modelo con tus mensajes.',
  showDefault: 'Mostrar el predeterminado',
  loadError: 'No se pudo cargar el texto predeterminado ({status})',
  noSettings: 'El motor no tiene ajustes para este complemento',
  notSaved: 'No se guardó: {reason}',
}

export const fr: Record<Key, string> = {
  nav: 'Invite système',
  title: 'Invite système',
  introModes: 'L’invite système commence par ce texte, dans tous les projets et pour les sous-agents aussi. Les outils, le mode plan, les serveurs MCP et le mode choisi ajoutent ensuite leurs propres instructions. Les modes Discussion et Minimal ne l’utilisent pas, car chacun a sa propre invite complète.',
  introNext: 'Un changement compte à partir du message suivant. Une session ouverte garde aussi l’ancien texte : ouvrez-en une nouvelle pour que le changement soit complet.',
  readOnly: 'Ces paramètres sont en lecture seule ici.',
  openingLabel: 'Texte d’ouverture',
  stateUnsaved: 'Non enregistré',
  stateDefault: 'Par défaut',
  stateCustomized: 'Personnalisé',
  hintEmpty: 'Sans texte, l’invite système commence par les instructions des outils.',
  save: 'Enregistrer',
  insertDate: 'Insérer la date',
  undoChanges: 'Annuler les modifications',
  keepIt: 'Conserver',
  deleteMyText: 'Supprimer mon texte',
  resetToDefault: 'Rétablir le texte par défaut',
  hintDate1: ' devient la date du jour, et ',
  hintDate2: ' le modèle utilisé. Tous les modes sauf Minimal donnent déjà la date au modèle avec vos messages.',
  showDefault: 'Afficher le texte par défaut',
  loadError: 'Impossible de charger le texte par défaut ({status})',
  noSettings: 'Le moteur n’a pas de paramètres pour ce plugin',
  notSaved: 'Non enregistré : {reason}',
}

export const de: Record<Key, string> = {
  nav: 'Systemprompt',
  title: 'Systemprompt',
  introModes: 'Der Systemprompt beginnt mit diesem Text, in allen Projekten und auch für Subagenten. Werkzeuge, der Planmodus, MCP-Server und der gewählte Modus hängen danach ihre eigenen Anweisungen an. Der Chatmodus und der Minimalmodus benutzen ihn nicht, weil jeder einen vollständigen eigenen Prompt hat.',
  introNext: 'Eine Änderung gilt ab der nächsten Nachricht. Eine offene Sitzung enthält weiterhin auch den alten Text, also starte für die volle Wirkung eine neue.',
  readOnly: 'Diese Einstellungen sind hier schreibgeschützt.',
  openingLabel: 'Starttext',
  stateUnsaved: 'Nicht gespeichert',
  stateDefault: 'Standard',
  stateCustomized: 'Angepasst',
  hintEmpty: 'Ohne Text beginnt der Systemprompt mit den Anweisungen der Werkzeuge.',
  save: 'Speichern',
  insertDate: 'Datum einfügen',
  undoChanges: 'Änderungen rückgängig',
  keepIt: 'Behalten',
  deleteMyText: 'Meinen Text löschen',
  resetToDefault: 'Auf Standard zurücksetzen',
  hintDate1: ' wird zum heutigen Datum, und ',
  hintDate2: ' zum Modell im Gebrauch. Jeder Modus außer dem Minimalmodus nennt dem Modell das Datum bereits mit deinen Nachrichten.',
  showDefault: 'Standard anzeigen',
  loadError: 'Der Standardtext ließ sich nicht laden ({status})',
  noSettings: 'Die Engine hat keine Einstellungen für dieses Plugin',
  notSaved: 'Nicht gespeichert: {reason}',
}

export const ru: Record<Key, string> = {
  nav: 'Системный промпт',
  title: 'Системный промпт',
  introModes: 'Системный промпт начинается с этого текста, во всех проектах и для дочерних агентов тоже. Инструменты, режим планирования, серверы MCP и выбранный режим добавляют после него свои инструкции. Режим чата и минимальный режим его не используют, потому что у каждого есть собственный полный промпт.',
  introNext: 'Изменение действует со следующего сообщения. Открытая сессия хранит и старый текст, поэтому для полного эффекта начните новую.',
  readOnly: 'Эти настройки здесь доступны только для чтения.',
  openingLabel: 'Начальный текст',
  stateUnsaved: 'Не сохранено',
  stateDefault: 'По умолчанию',
  stateCustomized: 'Своё',
  hintEmpty: 'Без текста системный промпт начинается с инструкций инструментов.',
  save: 'Сохранить',
  insertDate: 'Вставить дату',
  undoChanges: 'Отменить изменения',
  keepIt: 'Оставить',
  deleteMyText: 'Удалить мой текст',
  resetToDefault: 'Вернуть по умолчанию',
  hintDate1: ' превращается в сегодняшнюю дату, а ',
  hintDate2: ' в название используемой модели. Все режимы, кроме минимального, и так сообщают модели дату вместе с вашими сообщениями.',
  showDefault: 'Показать текст по умолчанию',
  loadError: 'Не удалось загрузить текст по умолчанию ({status})',
  noSettings: 'У движка нет настроек для этого плагина',
  notSaved: 'Не сохранено: {reason}',
}

export const pt: Record<Key, string> = {
  nav: 'Prompt do sistema',
  title: 'Prompt do sistema',
  introModes: 'O prompt do sistema começa com este texto, em todos os projetos e também para os agentes filhos. As ferramentas, o modo de planejamento, os servidores MCP e o modo escolhido adicionam as próprias instruções depois dele. O Modo de conversa e o Modo mínimo não o usam, porque cada um tem um prompt completo próprio.',
  introNext: 'Uma mudança vale a partir da próxima mensagem. Uma sessão aberta ainda guarda o texto antigo, então comece uma nova para o efeito completo.',
  readOnly: 'Estas configurações são somente leitura aqui.',
  openingLabel: 'Texto inicial',
  stateUnsaved: 'Não salvo',
  stateDefault: 'Padrão',
  stateCustomized: 'Personalizado',
  hintEmpty: 'Sem texto, o prompt do sistema começa com as instruções das ferramentas.',
  save: 'Salvar',
  insertDate: 'Inserir data',
  undoChanges: 'Desfazer mudanças',
  keepIt: 'Manter',
  deleteMyText: 'Excluir meu texto',
  resetToDefault: 'Restaurar padrão',
  hintDate1: ' vira a data de hoje, e ',
  hintDate2: ' o modelo em uso. Todos os modos, exceto o Modo mínimo, já informam a data ao modelo com suas mensagens.',
  showDefault: 'Mostrar o padrão',
  loadError: 'Não foi possível carregar o texto padrão ({status})',
  noSettings: 'O motor não tem configurações para este plugin',
  notSaved: 'Não foi salvo: {reason}',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  nav: 'System prompt',
  title: 'System prompt',
  introModes: 'The system prompt starts with this text, in all projects and for child agents too. Tools, plan mode, MCP servers and the chosen mode add their own instructions after it. Chat and Minimal mode do not use it, because each has a complete prompt of its own.',
  introNext: 'A change counts from the next message. An open session still holds the old text as well, so start a new one for the full effect.',
  readOnly: 'These settings are read-only here.',
  openingLabel: 'Opening text',
  stateUnsaved: 'Not saved',
  stateDefault: 'Default',
  stateCustomized: 'Customized',
  hintEmpty: 'Without a text, the system prompt starts with the instructions of the tools.',
  save: 'Save',
  insertDate: 'Insert date',
  undoChanges: 'Undo changes',
  keepIt: 'Keep it',
  deleteMyText: 'Delete my text',
  resetToDefault: 'Reset to default',
  hintDate1: " becomes today's date, and ",
  hintDate2: ' the model in use. Every mode except Minimal already tells the model the date with your messages.',
  showDefault: 'Show the default',
  loadError: 'The default text could not be loaded ({status})',
  noSettings: 'The engine has no settings for this plugin',
  notSaved: 'Not saved: {reason}',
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
  effect?: (task: () => () => void, name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  // The service fills the placeholders.
  return service.bind(NS)
}
