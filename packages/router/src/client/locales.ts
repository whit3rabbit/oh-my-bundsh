/**
 * UI copy for `@bundsh/router`: zh first, then en typed to its keys, then ja
 * and es with the same keys. The client apply registers all four into the
 * host's locale service (`ctx.locale`), so the Language setting switches the
 * page live. Without the service — the page tests, standalone compositions —
 * `t()` reads the browser language, English by default. A key a language lacks
 * falls back to English, like the host's own chain.
 */

export const NS = 'bundsh-router'

export const zh = {
  nav: '智能路由',
  title: '智能路由',
  intro1: '路由是一组可以像单个模型一样选择的模型。它为你发送的每条消息挑选一个级别，并使用该级别中的第一个模型。某个模型失败时，下一个模型接替它。级别里没有模型时，先用更难级别的模型，再用更简单级别的。',
  intro2: '路由中的每个提供商都可能收到完整对话。不放心的提供商，就不要加进来。',
  readOnly: '这些设置在这里是只读的。',
  noSettings: '引擎没有此插件的设置',
  notSaved: '保存失败：{reason}',
  hintSimple: '简短的问题和小的改动。',
  hintNormal: '其余的一切，以及每条难以判断的消息。',
  hintHard: '重构、迁移，或调试错误堆栈。',
  levelSimple: '简单',
  levelNormal: '普通',
  levelHard: '困难',
  addModelTo: '在「{level}」级别添加模型',
  close: '收起',
  addModel: '添加模型',
  findModelAria: '查找模型',
  findModelPlaceholder: '查找模型或提供商',
  noProvidersYet: '还没有提供商有模型。请在「设置 > 提供商」中添加。',
  noOtherMatch: '没有其他匹配的模型。',
  notAvailable: '不可用',
  effortOf: '{name} 的推理力度',
  defaultEffort: '默认推理力度',
  moveUp: '上移 {name}',
  moveDown: '下移 {name}',
  removeNamed: '移除 {name}',
  routeNameAria: '路由名称',
  removeForGood: '永久移除',
  keep: '保留',
  remove: '移除',
  removeWarn: '使用此路由的会话需要换一个模型。',
  emptyRouteHint: '先为任意级别添加模型，路由之后会出现在模型菜单中。',
  cacheHint: '提供商会缓存对话。路由切换到另一个模型时，新模型要以全价重新读取整个对话。',
  newRouteNameAria: '新路由的名称',
  newRoutePlaceholder: '名称，例如 Everyday',
  addRoute: '添加路由',
  answeredBy: '由 {name} 回答。{why}',
}

export const ja: Record<Key, string> = {
  nav: 'スマートルート',
  title: 'スマートルート',
  intro1: 'ルートは、複数のモデルを 1 つのモデルのように選べるグループです。送信するメッセージごとにレベルを 1 つ選び、そのレベルの最初のモデルを使います。あるモデルが失敗すると、次のモデルが引き継ぎます。モデルのないレベルは、より難しいレベルを先に使い、それから簡単なレベルを使います。',
  intro2: 'ルートに入れたプロバイダーはどれも会話全体を受け取れます。安心して預けられないプロバイダーは入れないでください。',
  readOnly: 'これらの設定はここでは読み取り専用です。',
  noSettings: 'エンジンにこのプラグインの設定がありません',
  notSaved: '保存できませんでした：{reason}',
  hintSimple: '短い質問と小さな変更。',
  hintNormal: 'それ以外のすべて、および判断が難しいすべてのメッセージ。',
  hintHard: 'リファクタリング、移行、スタックトレースのデバッグ。',
  levelSimple: '簡単',
  levelNormal: '普通',
  levelHard: '難しい',
  addModelTo: '「{level}」レベルにモデルを追加',
  close: '閉じる',
  addModel: 'モデルを追加',
  findModelAria: 'モデルを検索',
  findModelPlaceholder: 'モデルまたはプロバイダーを検索',
  noProvidersYet: 'モデルを持つプロバイダーがまだありません。「設定 > プロバイダー」から追加してください。',
  noOtherMatch: '一致する他のモデルはありません。',
  notAvailable: '利用できません',
  effortOf: '{name} の推論の強さ',
  defaultEffort: 'デフォルトの推論の強さ',
  moveUp: '{name} を上へ移動',
  moveDown: '{name} を下へ移動',
  removeNamed: '{name} を削除',
  routeNameAria: 'ルートの名前',
  removeForGood: '完全に削除',
  keep: '保持する',
  remove: '削除',
  removeWarn: 'このルートを使っているセッションは、別のモデルが必要になります。',
  emptyRouteHint: 'まずどれかのレベルにモデルを追加すると、ルートがモデルのメニューに現れます。',
  cacheHint: 'プロバイダーは会話をキャッシュします。ルートが別のモデルに切り替わると、新しいモデルは会話全体を全額で読み直します。',
  newRouteNameAria: '新しいルートの名前',
  newRoutePlaceholder: '名前（例：Everyday）',
  addRoute: 'ルートを追加',
  answeredBy: '{name} が回答しました。{why}',
}

export const es: Record<Key, string> = {
  nav: 'Rutas inteligentes',
  title: 'Rutas inteligentes',
  intro1: 'Una ruta es un grupo de modelos que eliges como si fuera un solo modelo. Escoge un nivel para cada mensaje que envías y usa el primer modelo de ese nivel. Cuando un modelo falla, el siguiente toma el relevo. Un nivel sin modelos usa primero uno más difícil y luego uno más fácil.',
  intro2: 'Cualquier proveedor de una ruta puede recibir la conversación entera. Deja fuera a los que no se la confiarías.',
  readOnly: 'Estos ajustes son de solo lectura aquí.',
  noSettings: 'El motor no tiene ajustes para este plugin',
  notSaved: 'No se guardó: {reason}',
  hintSimple: 'Preguntas cortas y cambios pequeños.',
  hintNormal: 'Todo lo demás, y cada mensaje difícil de evaluar.',
  hintHard: 'Refactorizaciones, migraciones o depurar una traza de la pila.',
  levelSimple: 'Simple',
  levelNormal: 'Normal',
  levelHard: 'Difícil',
  addModelTo: 'Añadir un modelo a {level}',
  close: 'Cerrar',
  addModel: 'Añadir modelo',
  findModelAria: 'Buscar un modelo',
  findModelPlaceholder: 'Buscar un modelo o proveedor',
  noProvidersYet: 'Ningún proveedor tiene modelos todavía. Añade uno en Ajustes > Proveedores.',
  noOtherMatch: 'Ningún otro modelo coincide.',
  notAvailable: 'No disponible',
  effortOf: 'Esfuerzo de razonamiento de {name}',
  defaultEffort: 'Esfuerzo predeterminado',
  moveUp: 'Subir {name}',
  moveDown: 'Bajar {name}',
  removeNamed: 'Quitar {name}',
  routeNameAria: 'Nombre de la ruta',
  removeForGood: 'Quitar para siempre',
  keep: 'Conservar',
  remove: 'Quitar',
  removeWarn: 'Las sesiones que usen esta ruta necesitarán otro modelo.',
  emptyRouteHint: 'Añade un modelo a cualquier nivel. La ruta aparece entonces en el menú de modelos.',
  cacheHint: 'Los proveedores guardan una caché de la conversación. Cuando una ruta cambia a otro modelo, ese modelo la lee entera de nuevo a precio completo.',
  newRouteNameAria: 'Nombre de la nueva ruta',
  newRoutePlaceholder: 'Nombre, por ejemplo Everyday',
  addRoute: 'Añadir ruta',
  answeredBy: 'Respondió {name}. {why}',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  nav: 'Smart routes',
  title: 'Smart routes',
  intro1: 'A route is a group of models that you choose like one model. It picks a level for each message you send, and uses the first model of that level. When a model fails, the next one takes over. A level without models uses a harder one, then an easier one.',
  intro2: 'Any provider in a route can receive the whole conversation. Leave out those that you would not trust with it.',
  readOnly: 'These settings are read-only here.',
  noSettings: 'The engine has no settings for this plugin',
  notSaved: 'Not saved: {reason}',
  hintSimple: 'Short questions and small changes.',
  hintNormal: 'Everything else, and every message that is hard to judge.',
  hintHard: 'Refactoring, migrations, or debugging a stack trace.',
  levelSimple: 'Simple',
  levelNormal: 'Normal',
  levelHard: 'Hard',
  addModelTo: 'Add a model to {level}',
  close: 'Close',
  addModel: 'Add model',
  findModelAria: 'Find a model',
  findModelPlaceholder: 'Find a model or provider',
  noProvidersYet: 'No provider has a model yet. Add one under Settings > Providers.',
  noOtherMatch: 'No other model matches.',
  notAvailable: 'Not available',
  effortOf: 'Thinking effort of {name}',
  defaultEffort: 'Default effort',
  moveUp: 'Move {name} up',
  moveDown: 'Move {name} down',
  removeNamed: 'Remove {name}',
  routeNameAria: 'Name of the route',
  removeForGood: 'Remove for good',
  keep: 'Keep',
  remove: 'Remove',
  removeWarn: 'Sessions that use this route will need another model.',
  emptyRouteHint: 'Add a model to any level. The route is then in the model menu.',
  cacheHint: 'Providers keep a cache of the conversation. When a route switches to another model, that model reads the whole conversation again at full price.',
  newRouteNameAria: 'Name of the new route',
  newRoutePlaceholder: 'Name, such as Everyday',
  addRoute: 'Add route',
  answeredBy: 'Answered by {name}. {why}',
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
