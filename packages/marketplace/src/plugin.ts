/** Reads the parts of a plugin from its folder: skills, commands, MCP servers and hooks. Runs nothing. */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import { below, type Extras } from './catalog.ts'
import { contains } from './download.ts'
import { matcherDiagnostic } from './engine/hook-protocol/matcher.ts'
import type { CommandHook } from './engine/hook-protocol/types.ts'
import { inEnglish, type Say } from './language.ts'

export interface SkillPart {
  name: string
  description: string
  file: string
  /** Where the paths in its text start. */
  folder: string
  command: boolean
  model: boolean
  user: boolean
}

export interface ServerPart {
  command?: string
  args: string[]
  env: Record<string, string>
  url?: string
  headers: Record<string, string>
}

export const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact'] as const
export type HookEvent = (typeof EVENTS)[number]
export interface HookPart extends CommandHook { event: HookEvent; matcher?: string; async: boolean }

export interface Plugin {
  id: string
  root: string
  /** Its own folder for files it writes. */
  data: string
  skills: SkillPart[]
  servers: Record<string, ServerPart>
  hooks: HookPart[]
  /** These are the files of a project that the user opened, not of an installed plugin. */
  project?: true
  /** Its local servers may run only in the Linux VM. */
  vm?: true
  /** What bundsh does not run, for the user to know. */
  leftOut: string[]
}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTable = (value: unknown): value is Record<string, string> => isRecord(value) && Object.values(value).every(item => typeof item === 'string')
const list = (value: unknown): unknown[] => value === undefined ? [] : Array.isArray(value) ? value : [value]
const isFolder = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false
const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false

export function readPlugin(id: string, root: string, data: string, extras: Extras): Plugin {
  const plugin: Plugin = { id, root, data, skills: [], servers: {}, hooks: [], leftOut: [] }
  const attempt = (what: string, read: () => void): void => {
    try { read() } catch (error) { plugin.leftOut.push(`${what}: ${(error as Error).message}`) }
  }
  let manifest: Json = {}
  attempt('plugin.json', () => {
    const file = join(root, '.claude-plugin/plugin.json')
    if (!existsSync(file)) return
    const parsed = json(file)
    if (!isRecord(parsed)) throw new Error('it is not an object')
    manifest = parsed
  })
  const path = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('it is not a path')
    return join(root, below(value))
  }

  // One repository can hold several plugins that share a folder, so what the catalog lists is all there is.
  const skillPaths = extras.skills === undefined ? ['skills', ...list(manifest.skills)] : list(extras.skills)
  for (const item of skillPaths) attempt('skills', () => readSkills(path(item), plugin))
  if (extras.skills === undefined && plugin.skills.length === 0 && isFile(join(root, 'SKILL.md'))) attempt('skills', () => readSkills(root, plugin))
  const commandPaths = extras.commands !== undefined ? list(extras.commands) : manifest.commands !== undefined ? list(manifest.commands) : ['commands']
  for (const item of commandPaths) attempt('commands', () => readCommands(path(item), plugin))

  const sources = (value: unknown, extra: unknown, standard: string): unknown[] => {
    const files = [...isFile(join(root, standard)) ? [standard] : [], ...list(value), ...list(extra)]
    const keyOf = (item: string): string | undefined => {
      try { return below(item) } catch { return undefined }
    }
    // plugin.json and marketplace.json often name the standard file too, and its hooks/servers must not run twice.
    return files.filter((item, index) => {
      if (typeof item !== 'string') return true
      const key = keyOf(item)
      if (key === undefined) return true
      return files.findIndex(other => typeof other === 'string' && keyOf(other) === key) === index
    })
  }
  const load = (item: unknown): unknown => typeof item === 'string' ? json(path(item)) : item
  attempt('MCP servers', () => {
    for (const item of sources(manifest.mcpServers, extras.mcpServers, '.mcp.json')) attempt('MCP servers', () => readServers(load(item), plugin))
  })
  attempt('hooks', () => {
    for (const item of sources(manifest.hooks, extras.hooks, 'hooks/hooks.json')) attempt('hooks', () => readHooks(load(item), plugin))
  })
  for (const [name, found] of [
    ['agents', isFolder(join(root, 'agents')) || manifest.agents !== undefined],
    ['language servers', isFile(join(root, '.lsp.json')) || manifest.lspServers !== undefined],
    ['output styles', isFolder(join(root, 'output-styles')) || manifest.outputStyles !== undefined],
  ] as const) if (found) plugin.leftOut.push(`${name}: not supported`)
  plugin.leftOut = [...new Set(plugin.leftOut)]
  return plugin
}

/** More than this is no settings file, and nobody reads it before allowing it. */
const MAX_PROJECT_FILE = 256 * 1024

/** Only what runs programs or connects to servers. Files that are not there, or cannot be used, count as empty. */
export function readProject(root: string): Plugin {
  const plugin: Plugin = { id: 'project', root, data: '', project: true, skills: [], servers: {}, hooks: [], leftOut: [] }
  const read = (path: string, use: (value: Json) => void): void => {
    const file = join(root, path)
    try {
      if (!isFile(file)) return
      if (statSync(file).size > MAX_PROJECT_FILE) throw new Error('it is too large')
      const value = json(file)
      if (!isRecord(value)) throw new Error('it is not an object')
      use(value)
    } catch (error) { plugin.leftOut.push(`${path}: ${(error as Error).message}`) }
  }
  read('.mcp.json', (value) => { if (value.mcpServers !== undefined) readServers(value, plugin) })
  let off = false
  for (const path of ['.claude/settings.json', '.claude/settings.local.json']) {
    read(path, (value) => {
      off ||= value.disableAllHooks === true
      if (value.hooks !== undefined) readHooks({ hooks: value.hooks }, plugin)
    })
  }
  if (off) plugin.hooks = []
  return plugin
}

/** The keys of the user that the MCP servers ask for by name. */
export function secretsOf({ servers }: Plugin): string[] {
  const texts = Object.values(servers).flatMap(({ command = '', args, env, url = '', headers }) => [command, ...args, url, ...Object.values(env), ...Object.values(headers)])
  const names = texts.flatMap(text => [...text.matchAll(/\$\{([a-z_]\w*)(?::-[^}]*)?\}/giu)].map(([, name = '']) => name))
  return [...new Set(names)].filter(name => name !== 'PATH' && !name.startsWith('CLAUDE_')).sort()
}

const json = (file: string): unknown => {
  if (!isFile(file)) throw new Error(`there is no ${basename(file)}`)
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { throw new Error(`${basename(file)} is not valid JSON`) }
}

/** `folder` is one skill, or holds several. */
function readSkills(folder: string, plugin: Plugin): void {
  const folders = isFile(join(folder, 'SKILL.md')) ? [folder]
    : isFolder(folder) ? readdirSync(folder).sort().map(name => join(folder, name)).filter(path => isFile(join(path, 'SKILL.md'))) : []
  for (const path of folders) {
    const file = join(path, 'SKILL.md')
    if (plugin.skills.some(skill => skill.file === file)) continue
    const { data, body } = frontmatter(readFileSync(file, 'utf8'))
    const name = slug(string(data.name) ?? basename(path))
    if (name === '') continue
    plugin.skills.push({
      name, file, folder: path, command: false, description: string(data.description) ?? summary(body) ?? name,
      model: data['disable-model-invocation'] !== true, user: data['user-invocable'] !== false,
    })
  }
}

/** Only the user starts a command. In Claude Code the model may too, but there the plugin's author can limit its tools. */
function readCommands(path: string, plugin: Plugin): void {
  const files = isFile(path) ? [path] : isFolder(path)
    ? (readdirSync(path, { recursive: true }) as string[]).sort().map(name => join(path, name)).filter(file => file.endsWith('.md') && isFile(file)) : []
  for (const file of files) {
    if (plugin.skills.some(skill => skill.file === file)) continue
    const name = slug((isFolder(path) ? relative(path, file) : basename(file)).replace(/\.md$/u, ''))
    if (name === '') continue
    const { data, body } = frontmatter(readFileSync(file, 'utf8'))
    plugin.skills.push({ name, file, folder: dirname(file), command: true, description: string(data.description) ?? summary(body) ?? name, model: false, user: true })
  }
}

function readServers(value: unknown, plugin: Plugin): void {
  if (!isRecord(value)) throw new Error('the list of MCP servers is not an object')
  for (const [name, server] of Object.entries(isRecord(value.mcpServers) ? value.mcpServers : value)) {
    const { command, args = [], env = {}, url, headers = {}, type } = isRecord(server) ? server : {}
    const stdio = typeof command === 'string' && (type === undefined || type === 'stdio')
    const http = typeof url === 'string' && (type === 'http' || type === 'streamable-http')
    if (!stdio && !http) plugin.leftOut.push(`MCP server ${name}: only stdio and http servers are supported`)
    else if (!Array.isArray(args) || !args.every(arg => typeof arg === 'string') || !isTable(env) || !isTable(headers)) plugin.leftOut.push(`MCP server ${name}: its settings are not valid`)
    else plugin.servers[name] = stdio ? { command, args, env, headers: {} } : { url: url as string, args: [], env: {}, headers }
  }
}

function readHooks(value: unknown, plugin: Plugin): void {
  if (!isRecord(value)) throw new Error('the list of hooks is not an object')
  // Themes and other parts of Claude Code's own interface use this file without any hook.
  const events = 'hooks' in value ? value.hooks : 'modules' in value ? {} : value
  if (!isRecord(events)) return
  for (const [event, groups] of Object.entries(events)) {
    if (!Array.isArray(groups)) continue
    if (!(EVENTS as readonly string[]).includes(event)) {
      plugin.leftOut.push(`${event} hooks: bundsh has no such event`)
      continue
    }
    for (const group of groups) {
      if (!isRecord(group) || !Array.isArray(group.hooks)) continue
      const matcher = typeof group.matcher === 'string' && event !== 'UserPromptSubmit' && event !== 'Stop' ? group.matcher : undefined
      const problem = matcherDiagnostic(matcher, 'claude-code')
      if (problem !== undefined) {
        plugin.leftOut.push(`${event} hook: ${problem}`)
        continue
      }
      for (const hook of group.hooks) {
        // A condition or another shell that is ignored would run the hook where its author did not want it.
        if (!isRecord(hook) || (hook.type ?? 'command') !== 'command' || typeof hook.command !== 'string'
          || hook.if !== undefined || hook.args !== undefined || (hook.shell ?? 'bash') !== 'bash') {
          plugin.leftOut.push(`${event} hook: only plain shell commands are supported`)
          continue
        }
        plugin.hooks.push({
          event: event as HookEvent, command: hook.command, async: hook.async === true,
          ...matcher !== undefined && { matcher },
          ...typeof hook.timeout === 'number' && Number.isFinite(hook.timeout) && hook.timeout > 0 && { timeoutSec: Math.min(hook.timeout, 86_400) },
        })
      }
    }
  }
}

const string = (value: unknown): string | undefined => typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
const summary = (body: string): string | undefined => body.split('\n').map(line => line.replace(/^#+\s*/u, '').trim()).find(line => line !== '')?.slice(0, 200)

export function slug(text: string): string {
  const name = text.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '')
  return isSkillName(name) ? name : ''
}

/** With `strict`, fails where the engine's own reader of skill files does. */
export function frontmatter(text: string, strict = false): { data: Json; body: string } {
  const openLen = text.startsWith('---\r\n') ? 5 : text.startsWith('---\n') ? 4 : 0
  const rest = openLen === 0 ? '' : text.slice(openLen)
  const close = openLen === 0 ? null : /^---[ \t]*(?:\r?\n|$)/mu.exec(rest)
  if (!close) {
    if (strict) throw new Error('it does not start with a --- block')
    return { data: {}, body: text }
  }
  const head = rest.slice(0, close.index)
  const body = rest.slice(close.index + close[0].length)
  try {
    const data = Bun.YAML.parse(head)
    if (isRecord(data)) return { data, body }
  } catch {
    if (strict) throw new Error('its --- block is not valid YAML. Text that contains ": " needs quotes')
    // Claude Code accepts such text, and many plugins have it.
    return { data: Object.fromEntries([...head.matchAll(/^([\w-]+):[ \t]+(.+)$/gmu)].map(([, key, value]) => [key, value === 'true' ? true : value === 'false' ? false : value])), body }
  }
  if (strict) throw new Error('its --- block has no fields')
  return { data: {}, body }
}

/** The name of a skill file, or why the engine would ignore it. */
export function checkSkill(text: string): { name: string; description: string } | { problem: string } {
  try {
    const { data: { name, description } } = frontmatter(text, true)
    if (typeof name !== 'string' || typeof description !== 'string' || name === '' || description === '') throw new Error('it has no name or no description')
    if (!isSkillName(name)) throw new Error(`"${name}" is not a valid name. Use a-z, 0-9 and single dashes`)
    return { name, description }
  } catch (error) {
    return { problem: (error as Error).message }
  }
}

/** The text that the model gets for a skill. */
export function renderSkill(part: SkillPart, name: string, plugin: Plugin): string {
  const text = frontmatter(readFileSync(part.file, 'utf8')).body.trim()
    .replaceAll('${CLAUDE_PLUGIN_ROOT}', plugin.root).replaceAll('${CLAUDE_PLUGIN_DATA}', plugin.data).replaceAll('${CLAUDE_SKILL_DIR}', part.folder)
  const notes = [
    ...part.command && !/\$(?:ARGUMENTS|\d)/u.test(text) ? [`The user may have typed more after /${name}. It belongs to the request.`] : [],
    .../\$(?:ARGUMENTS|\d)/u.test(text) ? [`$ARGUMENTS stands for what the user typed after /${name}, and $1, $2 and so on for its words.`] : [],
    // Claude Code runs these before the model sees the text. Here they need the approval that any command needs.
    .../!`[^`]+`/u.test(text) ? ['Text like !`command` stands for the output of that command. Run it with your shell tool first.'] : [],
  ]
  return [...notes, text].join('\n\n')
}

/** Everything of a plugin that runs on this computer or connects to a server, in full, for the user to judge. */
export function describePrograms({ servers, hooks, vm }: Plugin, say: Say = inEnglish): string[] {
  const table = (key: 'programSends' | 'programWith', values: Record<string, string>): string => Object.keys(values).length === 0 ? '' : `\n    ${say(key, { values: Object.entries(values).map(([name, value]) => `${plain(name)}=${plain(value)}`).join(', ') })}`
  return [
    ...Object.entries(servers).map(([name, { command, args, env, url, headers }]) => command === undefined
      ? say('programConnects', { name: plain(name), address: plain(url ?? '') }) + table('programSends', headers)
      : say('programRuns', { name: plain(name), command: [command, ...args].map(word => /^[\w@%+=:,./${}-]+$/u.test(word) ? word : JSON.stringify(plain(word))).join(' ') }) + (vm ? ' (in the Linux VM)' : '') + table('programWith', env)),
    ...hooks.map(({ event, matcher, command }) => say('programHook', { event: `${event}${matcher ? ` (${plain(matcher)})` : ''}`, command: plain(command) })),
  ]
}

/** Shows characters that could hide or reorder text on the user's screen. */
export const plain = (text: string): string => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, character => character === '\n' ? '\\n' : `\\u{${character.codePointAt(0)?.toString(16)}}`)

/** `command` of a server as an absolute path, when it names a file of the plugin. */
export function insidePlugin(command: string, root: string): string {
  const realRoot = (() => { try { return realpathSync.native(root) } catch { return root } })()
  const path = resolve(root, command)
  if (!contains(root, path)) throw new Error('its command is outside the plugin')
  const realPath = (() => { try { return realpathSync.native(path) } catch { return path } })()
  if (!contains(realRoot, realPath)) throw new Error('its command is outside the plugin')
  return realPath
}
