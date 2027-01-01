/**
 * UI copy for `@bundsh/router`: zh first, en typed to its keys. The client
 * apply registers both into the host's locale service (`ctx.locale`), so the
 * Language setting switches the page live. Without the service — the page
 * tests, standalone compositions — `t()` reads the browser language, English
 * by default. A key a language lacks falls back to English, like the host's
 * own chain.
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

/** English by default, or Chinese when the browser speaks it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

function fallback(key: Key, params?: Record<string, string | number>): string {
  return fill((activeLanguage().startsWith('zh') ? zh : en)[key] ?? key, params)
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
  ctx.effect?.(() => service.register(NS, { zh, en }), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
