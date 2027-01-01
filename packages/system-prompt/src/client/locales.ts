/**
 * UI copy for `@bundsh/system-prompt`: zh first, then en typed to its keys, then
 * ja and es with the same keys. The client apply registers all four into the
 * host's locale service (`ctx.locale`), so the Language setting switches the
 * page live. Without the service — the page tests, standalone compositions —
 * `t()` reads the browser language, English by default. A key a language lacks
 * falls back to English, like the host's own chain.
 */

export const NS = 'bundsh-system-prompt'

export const zh = {
  nav: '系统提示词',
  title: '系统提示词',
  introModes: '系统提示词以这段文本开头，对所有项目生效，对子智能体也是如此。工具、计划模式、MCP 服务器和所选模式会在其后附加各自的说明。Chat 和 Minimal 模式不使用它，因为两者各自带有完整的提示词。',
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
  hintDate2: ' 会替换为当前使用的模型。除 Minimal 外的每个模式都会随你的消息把日期告诉模型。',
  showDefault: '显示默认文本',
  loadError: '默认文本加载失败（{status}）',
  noSettings: '引擎没有此插件的设置',
  notSaved: '保存失败：{reason}',
}

export const ja: Record<Key, string> = {
  nav: 'システムプロンプト',
  title: 'システムプロンプト',
  introModes: 'システムプロンプトはこのテキストで始まります。すべてのプロジェクトに適用され、サブエージェントにも同じです。ツール、計画モード、MCP サーバー、選択したモードが、その後にそれぞれの説明を追加します。Chat モードと Minimal モードは、それぞれ完全なプロンプトを持っているため、これを使いません。',
  introNext: '変更は次のメッセージから有効になります。開いているセッションは古いテキストを保持したままなので、全体に反映させたい場合は新しいセッションを始めてください。',
  readOnly: 'これらの設定はここでは読み取り専用です。',
  openingLabel: '冒頭のテキスト',
  stateUnsaved: '未保存',
  stateDefault: 'デフォルト',
  stateCustomized: 'カスタム',
  hintEmpty: 'テキストが空のとき、システムプロンプトはツールの説明から始まります。',
  save: '保存',
  insertDate: '日付を挿入',
  undoChanges: '変更を元に戻す',
  keepIt: '保持する',
  deleteMyText: '自分のテキストを削除',
  resetToDefault: 'デフォルトに戻す',
  hintDate1: ' は今日の日付に、',
  hintDate2: ' は使用中のモデルに置き換わります。Minimal 以外のすべてのモードは、すでにメッセージとともに日付をモデルに伝えています。',
  showDefault: 'デフォルトを表示',
  loadError: 'デフォルトのテキストを読み込めませんでした（{status}）',
  noSettings: 'エンジンにこのプラグインの設定がありません',
  notSaved: '保存できませんでした：{reason}',
}

export const es: Record<Key, string> = {
  nav: 'Prompt del sistema',
  title: 'Prompt del sistema',
  introModes: 'El prompt del sistema comienza con este texto, en todos los proyectos y también para los subagentes. Las herramientas, el modo de planificación, los servidores MCP y el modo elegido añaden sus propias instrucciones después. Los modos Chat y Minimal no lo usan, porque cada uno tiene un prompt completo propio.',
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
  hintDate2: ' en el modelo en uso. Todos los modos salvo Minimal ya le dicen la fecha al modelo con tus mensajes.',
  showDefault: 'Mostrar el predeterminado',
  loadError: 'No se pudo cargar el texto predeterminado ({status})',
  noSettings: 'El motor no tiene ajustes para este plugin',
  notSaved: 'No se guardó: {reason}',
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
  hintDate2: 'the model in use. Every mode except Minimal already tells the model the date with your messages.',
  showDefault: 'Show the default',
  loadError: 'The default text could not be loaded ({status})',
  noSettings: 'The engine has no settings for this plugin',
  notSaved: 'Not saved: {reason}',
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
 * `t` is its bound function, so the Language setting switches the page live.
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
