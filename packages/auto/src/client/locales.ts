/**
 * UI copy for `@bundsh/auto`: zh first, en typed to its keys. The client apply
 * registers both into the host's locale service (`ctx.locale`), so the
 * Language setting switches the page live. Without the service — the page
 * tests, standalone compositions — `t()` reads the browser language, English
 * by default. A key a language lacks falls back to English, like the host's
 * own chain.
 */

export const NS = 'bundsh-auto'

export const zh = {
  nav: '自动模式',
  title: '自动模式',
  intro: '由一个模型检查智能体将要做什么，有风险的操作在运行前会先问你。它只能询问，绝不会替你批准任何操作。',
  readOnly: '这些设置在这里是只读的。',
  turnOn: '开启',
  turnOff: '关闭',
  kindBert: 'BERT',
  kindBertHint: '一个小分类器，跑在你的显卡上，或在你指定的地址。',
  kindJev: 'Jev',
  kindJevHint: '托管的决策模型。速度快，不需要显卡。',
  kindText: '文本模型',
  kindTextHint: '设置 > 提供商里的任意聊天模型。最慢。',
  legendWho: '谁来检查',
  legendWhere: '运行位置',
  legendScope: '检查什么',
  localTitle: '在这台计算机上',
  localHint: '需要一块支持 WebGPU 的显卡，并在聊天里运行 /auto setup，会下载 278 MB。',
  remoteTitle: '在某个地址',
  remoteHint: '一台像 Hugging Face 那样分类文本的服务器，标签为「approve」和「deny」。',
  thisAddress: '该地址',
  untilAddress: '还没有地址时，使用这台计算机上的模型。',
  addressOfModel: '模型地址',
  service: '服务',
  addressOfJev: 'Jev 地址',
  modelName: '模型名称',
  asServiceNames: '按服务的叫法',
  openrouterHint: '与设置 > 提供商里 OpenRouter 使用的同一个密钥。OpenRouter 的其他决策模型也能用。',
  noModel: '未选择模型',
  effort: '推理力度',
  lowestEffort: '最低力度',
  close: '收起',
  chooseModel: '选择模型',
  findModel: '查找模型',
  findPlaceholder: '查找模型或提供商',
  noProviders: '还没有提供商带模型。在设置 > 提供商里添加一个。',
  noMatch: '没有匹配的模型。',
  textModelHint: '智能体会等待每个回答，最多 {seconds} 秒。一个小而快的模型就够了。',
  questionLabel: '问题',
  questionHint: '「是」必须表示这次调用可以运行。模型会收到 pending_call、user_messages 和 earlier_calls 这几个部分。',
  rulesLabel: '规则',
  rulesHint: '什么该得高分，什么该得低分。回答的格式会附加上。',
  advanced: '高级',
  changed: '（已修改）',
  maxCharsLabel: '发送文本上限（字符）',
  maxCharsHint: '包括这次调用、你的消息和它之前的调用。最早的调用最先被略去。少一些更快，也适合上下文窗口小的模型。',
  waitLabel: '等待回答（秒）',
  waitHint: '智能体同样在等待。没有回答时，看起来有破坏性的调用会来问你。',
  resetDefaults: '恢复默认',
  afterChangeHint: '改动之后，按一次「测试」，再看一眼限制值。',
  askFrom: '风险达到多少时询问（百分比）',
  askFromHint: '数字越高，问得越少，漏掉的也越多。同一个数字对另一个模型含义不同，所以每种各有自己的值，换模型或地址后重新从 50 开始。',
  sentLabel: '发送的内容：',
  sentenceLocal: '没有任何内容离开这台计算机。模型就在本页里运行，所以要保持页面打开。',
  sentenceAll: '每一次调用',
  sentenceDestructive: '每次看起来有破坏性的调用',
  sentenceBertResults: '以及它之前的调用及其结果，其中可能包含文件内容',
  sentenceNoResults: '以及它之前的调用，不含其结果',
  sentenceTemplate: '{what}会发送到{to}，连同会话里你的消息{results}。',
  destinationNoProvider: '该模型的提供商',
  destinationNoAddress: '该地址',
  scopeDestructive: '看起来有破坏性的调用',
  scopeDestructiveHint: '例如 rm -rf 或 DROP TABLE。较少询问。',
  scopeAll: '每一次调用',
  scopeAllHint: '也会发现其他风险，例如网上下载的脚本立即运行。询问更频繁。',
  localAllHint: '在一次真实会话中，这台计算机上的模型把 88 次无害调用中的 49 次判为有风险。预计会问很多次。',
  testLabel: '测试',
  testing: '测试中…',
  testHint: '测试两条编造的命令。不会发送你的任何内容。',
  testResult: 'rm -rf ~：{risky} 判为有风险。ls：{harmless} 判为有风险。各 {ms} 毫秒。',
  warnSame: '两条命令得到了完全相同的分数，这个模型多半没有读它们，保护不了你。',
  warnSameJev: 'OpenKind 的「jev-latest」和「mock」就是这样：它们的回答是编造的，用于测试。请选择你自己安装的模型。',
  warnWrong: '按这个限制值，模型至少把其中一条判错了。换一个限制值或模型试试。',
  keyLabel: '密钥',
  keyOptional: '（需要时才填）',
  keyFor: '{name}的密钥',
  keySaved: '已保存。输入一个新的即可替换',
  keyEnv: '在应用外设置。输入一个即可改用它',
  keyUnset: '未设置',
  saveKey: '保存密钥',
  removeKey: '移除密钥',
  requestFailed: '请求失败（{status}）。',
  wholeNumber: '一个从 {min} 到 {max} 的整数',
  noSettings: '引擎没有此插件的设置',
  notSaved: '未保存：{reason}',
  addressIncomplete: '地址不是一个完整的地址，例如 https://example.com/v1',
  addressPassword: '地址里不能带密码。把密码保存为密钥',
  addressHttps: '地址必须以 https:// 开头，本计算机除外',
} as const

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  nav: 'Auto mode',
  title: 'Auto mode',
  intro: 'A model checks what the agent is about to do, and you are asked before something risky runs. It can only ask. It never approves anything for you.',
  readOnly: 'These settings are read-only here.',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  kindBert: 'BERT',
  kindBertHint: 'A small classifier, on your graphics card or at an address of yours.',
  kindJev: 'Jev',
  kindJevHint: 'A hosted decision model. Fast, and needs no graphics card.',
  kindText: 'Text model',
  kindTextHint: 'Any chat model from Settings > Providers. The slowest.',
  legendWho: 'Who checks',
  legendWhere: 'Where it runs',
  legendScope: 'What it checks',
  localTitle: 'On this computer',
  localHint: 'Needs a graphics card with WebGPU, and /auto setup in a chat, which downloads 278 MB.',
  remoteTitle: 'At an address',
  remoteHint: 'A server that classifies text like those of Hugging Face, with the labels "approve" and "deny".',
  thisAddress: 'this address',
  untilAddress: 'Until there is an address, the model on this computer is used.',
  addressOfModel: 'Address of the model',
  service: 'Service',
  addressOfJev: 'Address of Jev',
  modelName: 'Model name',
  asServiceNames: 'As the service calls it',
  openrouterHint: 'The same key as for OpenRouter under Settings > Providers. OpenRouter\'s other decision models work too.',
  noModel: 'No model chosen',
  effort: 'Thinking effort',
  lowestEffort: 'Lowest effort',
  close: 'Close',
  chooseModel: 'Choose model',
  findModel: 'Find a model',
  findPlaceholder: 'Find a model or provider',
  noProviders: 'No provider has a model yet. Add one under Settings > Providers.',
  noMatch: 'No model matches.',
  textModelHint: 'The agent waits for each answer, up to {seconds} seconds. A small, fast model is enough.',
  questionLabel: 'Question',
  questionHint: 'Yes must mean that the call may run. The model gets the parts pending_call, user_messages and earlier_calls.',
  rulesLabel: 'Rules',
  rulesHint: 'What should score high and what low. The format of the answer is added.',
  advanced: 'Advanced',
  changed: ' (changed)',
  maxCharsLabel: 'Longest text to send (characters)',
  maxCharsHint: 'The call, your messages and the calls before it. The oldest calls are left out first. Less is faster, and fits a model with a small window.',
  waitLabel: 'Wait for an answer (seconds)',
  waitHint: 'The agent waits too. Without an answer, you are asked about calls that look destructive.',
  resetDefaults: 'Reset to defaults',
  afterChangeHint: 'After a change, press Test and look at the limit again.',
  askFrom: 'Ask from a risk of (percent)',
  askFromHint: 'A higher number asks less often and misses more. The same number means something else for another model, so each kind has its own, and another model or address starts at 50 again.',
  sentLabel: 'What is sent: ',
  sentenceLocal: 'Nothing leaves this computer. The model runs in this page, so keep it open.',
  sentenceAll: 'Every call',
  sentenceDestructive: 'Each call that looks destructive',
  sentenceBertResults: 'and the calls before it with their results, which can hold the contents of files',
  sentenceNoResults: 'and the calls before it, without their results',
  sentenceTemplate: '{what} is sent to {to}, with your messages in the session {results}.',
  destinationNoProvider: 'the provider of the model',
  destinationNoAddress: 'the address',
  scopeDestructive: 'Calls that look destructive',
  scopeDestructiveHint: 'Such as rm -rf or DROP TABLE. Asks rarely.',
  scopeAll: 'Every call',
  scopeAllHint: 'Also finds other risks, such as a script from the internet that runs at once. Asks more often.',
  localAllHint: 'The model on this computer took 49 of 88 harmless calls of a real session for risky. Expect many questions.',
  testLabel: 'Test',
  testing: 'Testing...',
  testHint: 'Judges two made-up commands. Nothing of yours is sent.',
  testResult: 'rm -rf ~ : {risky} risky. ls : {harmless} risky. {ms} ms each.',
  warnSame: 'Both commands got exactly the same score, so this model probably does not read them and cannot protect you.',
  warnSameJev: ' OpenKind\'s "jev-latest" and "mock" do that: their answers are made up, for tests. Choose a model that you installed.',
  warnWrong: 'With this limit, the model judges at least one of them wrongly. Try another limit or model.',
  keyLabel: 'Key',
  keyOptional: ', if it needs one',
  keyFor: 'Key for {name}',
  keySaved: 'Saved. Type a new one to replace it',
  keyEnv: 'Set outside the app. Type one to use it instead',
  keyUnset: 'Not set',
  saveKey: 'Save key',
  removeKey: 'Remove key',
  requestFailed: 'The request failed ({status}).',
  wholeNumber: 'A whole number from {min} to {max}',
  noSettings: 'The engine has no settings for this plugin',
  notSaved: 'Not saved: {reason}',
  addressIncomplete: 'The address is not a full one, such as https://example.com/v1',
  addressPassword: 'The address must not contain a password. Save it as the key',
  addressHttps: 'The address must begin with https://, except on this computer',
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
