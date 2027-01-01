/**
 * UI copy for `@bundsh/mcp`: zh first, en typed to its keys. The client apply
 * registers both into the host's locale service (`ctx.locale`), so the
 * Language setting switches the page live. Without the service — the page
 * tests, standalone compositions — `t()` reads the browser language, English
 * by default. A key a language lacks falls back to English, like the host's
 * own chain.
 */

export const NS = 'bundsh-mcp'

export const zh = {
  nav: 'MCP',
  title: 'MCP',
  intro: '把智能体接到其他程序和服务的工具上。',
  noSupport: '此配置不支持 MCP 服务器。',
  yourServers: '你的服务器',
  addServer: '添加服务器',
  noServers: '还没有服务器。服务器为智能体提供更多工具，例如议题追踪器或数据库的工具。',
  oneMoment: '稍等…',
  otherServers: '其他服务器',
  othersNote: '来自 Claude Code 插件（你在技能下管理它们），或来自引擎的设置。',
  useServer: '使用{name}',
  test: '测试',
  reconnect: '重新连接',
  edit: '编辑',
  remove: '移除',
  removeConfirm: '移除{name}？',
  removeNote: '这也会删除 bundsh 为它保存的机密和登录。',
  confirmStart: '启动',
  confirmSaveStart: '保存并启动',
  confirmTitle: '启动{name}？',
  confirmBody: '这个程序以你的权限运行，并且在沙箱之外：现在是，之后 bundsh 每次启动时也是。',
  confirmHidden: '页面无法显示它运行的内容。请先在 cordis.patch.yml 中查看这个服务器。',
  labelCommand: '命令',
  labelProgram: '程序',
  labelFolder: '文件夹',
  startFolderNote: '启动 bundsh 时所在的文件夹，它的文件因此能改变这条命令的行为。编辑并保存服务器，改用一个固定的文件夹。',
  testFailed: '测试失败：{message}',
  worksNoTools: '能连上，但没有工具。',
  worksTools: '能连上。工具：{tools}',
  worksMore: ' 等',
  toolOne: '1 个工具',
  toolsCount: '{count} 个工具',
  secretMissing: '缺少一个机密',
  signInNeeded: '需要登录',
  reconnecting: '正在重新连接',
  statusFailed: '失败',
  statusClosed: '已关闭',
  statusOff: '关',
  connecting: '正在连接',
  targetPatched: '它的设置只能在 cordis.patch.yml 中更改。',
  editServer: '编辑{name}',
  save: '保存',
  cancel: '取消',
  close: '关闭',
  name: '名称',
  nameHint: '是每个工具名称的一部分。之后不能更改。',
  kindOfServer: '服务器的类型',
  transportRemote: '远程',
  transportLocal: '本地程序',
  command: '命令',
  commandHint: '程序的名字，或它的完整路径。',
  argsLabel: '参数',
  argsFixedHint: '其中一项为空、有多行或首尾有空格，这个字段无法显示它们。请在 cordis.patch.yml 中更改。',
  argsHint: '每行一条。',
  envLabel: '环境变量',
  envOne: '变量',
  headersLabel: '请求头',
  headerOne: '请求头',
  rowNameAria: '第 {index} 个{one}的名称',
  rowValueAria: '第 {index} 个{one}的值',
  rowRemoveAria: '移除第 {index} 个{one}',
  namePlaceholder: '名称',
  valuePlaceholder: '值',
  savedPlaceholder: '已保存',
  secret: '机密',
  addOne: '添加{one}',
  folder: '文件夹',
  folderPlaceholder: '你的主文件夹',
  folderHint: '程序在哪里运行。请用完整路径。',
  address: '地址',
  signIn: '登录',
  authNone: '不登录',
  authToken: '令牌',
  authOauth: 'OAuth',
  tokenLabel: '令牌',
  oauthNote: '先保存服务器，然后在这个页面上登录。大多数服务器在这里不需要任何内容。',
  clientId: 'Client ID',
  optional: '可选',
  scope: 'Scope',
  problemNameInvalid: '名称需要 1 到 32 个字母、数字、“-”或“_”。',
  problemNameTaken: '另一台服务器已用这个名称，或用了只差大小写、“-”或“_”的名称。',
  problemNameOauth: '用 OAuth 时，名称必须以小写字母开头，且只含小写字母、数字和“-”。',
  problemUrlInvalid: '地址必须以 http:// 或 https:// 开头。',
  problemCommandMissing: '请输入命令。',
  problemTokenMissing: '请输入令牌。',
  problemRowKeyMissing: '每个请求头或变量都需要一个名称。',
  problemRowKeyDuplicate: '两个请求头或变量同名，或名称只差大小写、“-”或“_”。',
  problemRowKeyReserved: '名称“__jsExpr”是保留的。',
  problemRowSecretMissing: '请为每个新机密输入一个值。',
  problemAuthorizationHeader: 'Authorization 请求头由登录设置。请从请求头中移除它，或选择不登录。',
}

export type Key = keyof typeof zh

/** A translate function over the dictionary, with `{name}` interpolation. */
export type Tr = (key: Key, params?: Record<string, string | number>) => string

export const en: Record<Key, string> = {
  nav: 'MCP',
  title: 'MCP',
  intro: 'Connect the agent to the tools of other programs and services.',
  noSupport: 'This profile has no support for MCP servers.',
  yourServers: 'Your servers',
  addServer: 'Add a server',
  noServers: 'No servers yet. A server gives the agent more tools, such as those of an issue tracker or a database.',
  oneMoment: 'One moment…',
  otherServers: 'Other servers',
  othersNote: 'From Claude Code plugins, which you manage under Skills, or from the settings of the engine.',
  useServer: 'Use {name}',
  test: 'Test',
  reconnect: 'Reconnect',
  edit: 'Edit',
  remove: 'Remove',
  removeConfirm: 'Remove {name}?',
  removeNote: 'This also deletes the secrets and the sign-in that bundsh saved for it.',
  confirmStart: 'Start',
  confirmSaveStart: 'Save and start',
  confirmTitle: 'Start {name}?',
  confirmBody: 'This program runs with your permissions and outside the sandbox: now, and each time bundsh starts.',
  confirmHidden: 'The page cannot show what it runs. Look at the server in cordis.patch.yml first.',
  labelCommand: 'Command',
  labelProgram: 'Program',
  labelFolder: 'Folder',
  startFolderNote: 'The folder that bundsh is started in, whose files can then change what the command does. Edit and save the server to use a fixed folder.',
  testFailed: 'The test failed: {message}',
  worksNoTools: 'It works, but has no tools.',
  worksTools: 'It works. Tools: {tools}',
  worksMore: ' and more',
  toolOne: '1 tool',
  toolsCount: '{count} tools',
  secretMissing: 'A secret is missing',
  signInNeeded: 'Sign-in needed',
  reconnecting: 'Reconnecting',
  statusFailed: 'Failed',
  statusClosed: 'Closed',
  statusOff: 'Off',
  connecting: 'Connecting',
  targetPatched: 'Its settings can only be changed in cordis.patch.yml.',
  editServer: 'Edit {name}',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  name: 'Name',
  nameHint: 'Part of the name of each tool. It cannot change later.',
  kindOfServer: 'Kind of server',
  transportRemote: 'Remote',
  transportLocal: 'Local program',
  command: 'Command',
  commandHint: 'The name of a program, or its full path.',
  argsLabel: 'Arguments',
  argsFixedHint: 'One of them is empty, has several lines or has spaces around it, which this field cannot show. Change them in cordis.patch.yml.',
  argsHint: 'One in each line.',
  envLabel: 'Environment variables',
  envOne: 'variable',
  headersLabel: 'Headers',
  headerOne: 'header',
  rowNameAria: 'Name of {one} {index}',
  rowValueAria: 'Value of {one} {index}',
  rowRemoveAria: 'Remove {one} {index}',
  namePlaceholder: 'Name',
  valuePlaceholder: 'Value',
  savedPlaceholder: 'Saved',
  secret: 'Secret',
  addOne: 'Add {one}',
  folder: 'Folder',
  folderPlaceholder: 'Your home folder',
  folderHint: 'Where the program runs. Use the full path.',
  address: 'Address',
  signIn: 'Sign-in',
  authNone: 'No sign-in',
  authToken: 'Token',
  authOauth: 'OAuth',
  tokenLabel: 'Token',
  oauthNote: 'Save the server, then sign in on this page. Most servers need nothing here.',
  clientId: 'Client ID',
  optional: 'Optional',
  scope: 'Scope',
  problemNameInvalid: 'The name needs 1 to 32 letters, digits, "-" or "_".',
  problemNameTaken: 'Another server has this name, or one that differs only in case, "-" or "_".',
  problemNameOauth: 'With OAuth, the name must start with a small letter and hold only small letters, digits and "-".',
  problemUrlInvalid: 'The address must start with http:// or https://.',
  problemCommandMissing: 'Enter a command.',
  problemTokenMissing: 'Enter the token.',
  problemRowKeyMissing: 'Each header or variable needs a name.',
  problemRowKeyDuplicate: 'Two headers or variables have the same name, or names that differ only in case, "-" or "_".',
  problemRowKeyReserved: 'The name "__jsExpr" is reserved.',
  problemRowSecretMissing: 'Enter a value for each new secret.',
  problemAuthorizationHeader: 'The Authorization header is set by the sign-in. Remove it from the headers, or choose no sign-in.',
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
