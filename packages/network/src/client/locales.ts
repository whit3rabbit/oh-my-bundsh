/**
 * UI copy for `@bundsh/network`: zh first, en typed to its keys. The client
 * apply registers both into the host's locale service (`ctx.locale`), so the
 * Language setting switches the page live. Without the service — the page
 * tests, standalone compositions — `t()` reads the browser language, English
 * by default. A key a language lacks falls back to English, like the host's
 * own chain.
 */

export const NS = 'bundsh-network'

export const zh = {
  nav: '网络',
  title: '网络',
  intro: 'bundsh 自身发送和接收的内容。点击一个请求查看其内部。',
  tabLive: '实时',
  tabDns: 'DNS',
  tabAudit: '审计',
  filterPlaceholder: '按主机或地址筛选',
  filterLabel: '筛选',
  thisComputer: '本计算机',
  notConnected: '未连接到 bundsh。正在重试。',
  socketsError: '无法读取系统的连接列表：{error}。',
  outcomeOpen: '打开中',
  outcomeClosed: '已关闭',
  outcomeFailed: '失败',
  outcomeStatusOpen: '{status}，打开中',
  ownerNone: '无会话',
  ownerSubagent: '{name} 的子智能体',
  toPort: '到端口 {port}',
  sentReceived: '已发送 {sent}，已接收 {received}',
  tagNewHost: '新主机',
  tagIncoming: '连入',
  tagUnreported: '未报告',
  maxRowsNote: '最新的 {max} 条，共 {total} 条。用筛选查找其余的。',
  loading: '加载中',
  copied: '已复制',
  copyCurl: '复制为 cURL',
  noReportContent: 'Bun 不报告这类请求的内容。',
  sentTitle: '已发送',
  receivedTitle: '已接收',
  sentHeaders: '发送的标头',
  receivedHeaders: '接收的标头',
  tlsAlpn: 'ALPN',
  tlsVersion: '版本',
  tlsCipher: '加密套件',
  tlsSni: '服务器名称',
  tlsIssuer: '颁发者',
  tlsValidTo: '有效期至',
  contentNothing: '无内容',
  bytesNotText: '{bytes} 字节，不是文本',
  cutNote: '只显示了开头。全部共 {bytes} 字节。',
  countOpen: '{open} 个打开中，共 {shown} 个',
  countHidden: '，{hidden} 个在本计算机上，未显示',
  showAll: '显示全部',
  onlyFailed: '只看失败的',
  onlyUnusual: '只看异常的',
  resume: '继续',
  pause: '暂停',
  emptyFailed: '没有失败的请求。',
  emptyUnusual: '没有异常：没有新主机，没有人连入 bundsh，也没有 Bun 未报告的请求。',
  emptyFilter: '没有符合筛选条件的内容。',
  emptyLocal: '目前只有本计算机上的连接。勾选「本计算机」即可看到。',
  emptyYet: '还没有内容。请求一发生就会显示在这里。',
  dnsNone: '还没有域名查询',
  dnsNoneLocal: '，本机的除外',
  dnsNoneHint: '。复用的连接，或经过代理的连接，不需要查询。',
  dnsFailed: '{failed} 次失败，共 {count} 次',
  engineAnswered: '引擎回答了 {status}。',
  logReadError: '无法读取日志。{reason}',
  saveLog: '保存日志',
  saveLogHint: '把 bundsh 连接过哪些主机、何时连接，写入这台计算机上的一个文件，保留 14 天。',
  saveInside: '同时保存内容',
  saveInsideHint: '你的消息、代码和回答都会进入这些文件。已知的密钥和 token 会被遮住，但藏在文本中间的密钥不会。',
  saveInsideSwitch: '保存内容',
  auditWriteError: '无法写入日志：{error}。bundsh 会在下一次连接时重试。',
  countSaved: '{count} 条已保存',
  withoutLocal: '，不含本计算机上的',
  refresh: '刷新',
  export: '导出',
  clear: '清空',
  emptyAuditOn: '还没有符合条件的内容。',
  emptyAuditOff: '日志未开启，也没有符合条件的内容。',
  modalTitle: '删除日志？',
  close: '关闭',
  modalDescription: '这会删除所有会话保存下来的连接记录，包括其中的内容。无法撤销。',
  cancel: '取消',
  delete: '删除',
  limitsSummary: '它看不到什么',
  limitsBundsh: '只监视 bundsh 自身。它启动的程序，例如 shell 命令、MCP 服务器和智能体的浏览器，会建立自己的连接，不在这里显示。',
  limitsNoSockets: '在这个系统上，bundsh 无法检查 Bun 未报告的连接，也看不到谁连入了它。',
  limitsSockets: '系统的连接列表每秒比对一次。Bun 未报告的短暂连接可能被漏掉。',
  limitsNewHost: '「新主机」指自 bundsh 启动以来；若日志开启，则指自日志开始以来。',
  limitsWebsockets: 'WebSocket 的内容，以及少数以其他方式发出的请求的内容，不会显示。',
} as const

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  nav: 'Network',
  title: 'Network',
  intro: 'What bundsh itself sends and receives. Click a request to look inside.',
  tabLive: 'Live',
  tabDns: 'DNS',
  tabAudit: 'Audit',
  filterPlaceholder: 'Filter by host or address',
  filterLabel: 'Filter',
  thisComputer: 'This computer',
  notConnected: 'Not connected to bundsh. Trying again.',
  socketsError: 'The system\'s list of connections cannot be read: {error}.',
  outcomeOpen: 'open',
  outcomeClosed: 'closed',
  outcomeFailed: 'failed',
  outcomeStatusOpen: '{status}, open',
  ownerNone: 'No session',
  ownerSubagent: 'Subagent of {name}',
  toPort: 'to port {port}',
  sentReceived: '{sent} sent, {received} received',
  tagNewHost: 'new host',
  tagIncoming: 'coming in',
  tagUnreported: 'not reported',
  maxRowsNote: 'The latest {max} of {total}. Use the filter to find others.',
  loading: 'Loading',
  copied: 'Copied',
  copyCurl: 'Copy as cURL',
  noReportContent: 'Bun does not report the content of this kind of request.',
  sentTitle: 'Sent',
  receivedTitle: 'Received',
  sentHeaders: 'Sent headers',
  receivedHeaders: 'Received headers',
  tlsAlpn: 'ALPN',
  tlsVersion: 'Version',
  tlsCipher: 'Cipher',
  tlsSni: 'Server name',
  tlsIssuer: 'Issuer',
  tlsValidTo: 'Valid until',
  contentNothing: 'Nothing',
  bytesNotText: '{bytes} bytes that are not text',
  cutNote: 'Only the start is shown. All of it was {bytes} bytes.',
  countOpen: '{open} open, {shown} in all',
  countHidden: ', {hidden} on this computer hidden',
  showAll: 'Show all',
  onlyFailed: 'Only failed',
  onlyUnusual: 'Only unusual',
  resume: 'Resume',
  pause: 'Pause',
  emptyFailed: 'Nothing that failed.',
  emptyUnusual: 'Nothing unusual: no new host, nobody who connected to bundsh, and nothing that Bun did not report.',
  emptyFilter: 'Nothing matches the filter.',
  emptyLocal: 'Only connections on this computer so far. Tick This computer to see them.',
  emptyYet: 'Nothing yet. Requests appear here as they happen.',
  dnsNone: 'No lookups yet',
  dnsNoneLocal: ', apart from those for this computer',
  dnsNoneHint: '. A connection that is used again, or that goes through a proxy, needs none.',
  dnsFailed: '{failed} of {count} failed',
  engineAnswered: 'The engine answered {status}.',
  logReadError: 'Cannot read the log. {reason}',
  saveLog: 'Save a log',
  saveLogHint: 'Writes who bundsh was connected to, and when, to a file on this computer, for 14 days.',
  saveInside: 'Save what is inside, too',
  saveInsideHint: 'Your messages, code and the answers are then in these files. Known keys and tokens are masked, but a secret in the middle of a text is not.',
  saveInsideSwitch: 'Save what is inside',
  auditWriteError: 'The log cannot be written: {error}. bundsh tries again with the next connection.',
  countSaved: '{count} saved',
  withoutLocal: ', without those on this computer',
  refresh: 'Refresh',
  export: 'Export',
  clear: 'Clear',
  emptyAuditOn: 'Nothing saved that matches yet.',
  emptyAuditOff: 'The log is off and has nothing that matches.',
  modalTitle: 'Delete the log?',
  close: 'Close',
  modalDescription: 'This deletes the saved connections of all sessions, with what was inside them. It cannot be undone.',
  cancel: 'Cancel',
  delete: 'Delete',
  limitsSummary: 'What this cannot see',
  limitsBundsh: 'Only bundsh itself is watched. Programs that it starts, such as shell commands, MCP servers and the agent\'s browser, make connections of their own that are not shown.',
  limitsNoSockets: 'On this system, bundsh cannot check for connections that Bun did not report, or see who connected to it.',
  limitsSockets: 'The system\'s own list is compared once a second. A shorter connection that Bun did not report can be missed.',
  limitsNewHost: '"New host" means since bundsh started, or since the log began if it is on.',
  limitsWebsockets: 'The content of WebSockets and of a few requests made in another way is not shown.',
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
