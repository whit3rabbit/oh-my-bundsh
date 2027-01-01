/**
 * Finds the MCP servers that the user has in other apps. It only reads, and only when the page asks. The files hold keys,
 * so their values stay here: the page gets a mark in place of each, and `fill()` puts the value back when it saves.
 *
 * Only files in the user's own folders count. Those of a project, such as `.mcp.json`, come with a repository, which
 * could plant a command there.
 *
 * The places are those of https://github.com/whit3rabbit/agent-config (MIT), in docs/agents.
 */
import { createHmac, randomBytes } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { isTable, readEntry, type Entry, type Table } from './entries.ts'
import type { DraftRow, ServerDraft } from './engine/types.ts'
import { HELD, type AppServers, type FoundServer, type Origin } from './shared.ts'

/** Claude Code keeps its history in the same file, so this is generous. */
const MAX_BYTES = 64 * 1024 * 1024

interface App {
  readonly key: string
  readonly label: string
  readonly files: readonly string[]
  /** Where the servers are in the file. The first of these that is there. `mcpServers` when it is not given. */
  readonly at?: readonly (readonly string[])[]
}

/** The logos in `client/source-icons.ts` have the same keys. */
export function apps(env: Readonly<Record<string, string | undefined>> = process.env): readonly App[] {
  const home = env.BUNDSH_MCP_USER_HOME || homedir()
  const named = (variable: string, ...otherwise: string[]): string => env[variable]?.trim() ? resolve(env[variable]) : join(home, ...otherwise)
  const crush = process.platform === 'win32' ? named('APPDATA', 'AppData', 'Roaming') : named('XDG_CONFIG_HOME', '.config')
  return [
    { key: 'claude', label: 'Claude Code', files: [join(named('CLAUDE_CONFIG_DIR'), '.claude.json')] },
    { key: 'codex', label: 'Codex', files: [join(named('CODEX_HOME', '.codex'), 'config.toml')], at: [['mcp_servers']] },
    { key: 'cursor', label: 'Cursor', files: [join(home, '.cursor/mcp.json')] },
    { key: 'gemini', label: 'Gemini', files: [join(home, '.gemini/settings.json')] },
    { key: 'antigravity', label: 'Google Antigravity', files: [join(home, '.gemini/config/mcp_config.json'), join(home, '.gemini/antigravity-cli/mcp_config.json')] },
    { key: 'opencode', label: 'OpenCode', files: [join(home, '.config/opencode/opencode.json'), join(home, '.config/opencode/opencode.jsonc')], at: [['mcp', 'servers'], ['mcp']] },
    { key: 'copilot', label: 'GitHub Copilot', files: [join(home, '.copilot/mcp-config.json')] },
    { key: 'windsurf', label: 'Windsurf', files: [join(home, '.codeium/windsurf/mcp_config.json')] },
    { key: 'crush', label: 'Crush', files: [join(env.CRUSH_GLOBAL_CONFIG?.trim() ? resolve(env.CRUSH_GLOBAL_CONFIG) : join(crush, 'crush'), 'crush.json')], at: [['mcp']] },
    { key: 'qwen', label: 'Qwen Code', files: [join(home, '.qwen/settings.json')] },
    { key: 'openclaw', label: 'OpenClaw', files: [join(home, '.openclaw/openclaw.json')], at: [['mcp', 'servers']] },
    { key: 'hermes', label: 'Hermes Agent', files: [join(named('HERMES_HOME', '.hermes'), 'config.yaml')], at: [['mcp_servers']] },
  ]
}

function parse(file: string, text: string): unknown {
  // Some apps create the file empty.
  if (text.trim() === '') return {}
  if (file.endsWith('.toml')) return Bun.TOML.parse(text)
  if (file.endsWith('.yaml')) return Bun.YAML.parse(text)
  // Also reads plain JSON, and JSON with comments, which several of the apps accept.
  return Bun.JSON5.parse(text)
}

type Read = Entry & { readonly project?: string | undefined }

function entriesOf({ key, at = [['mcpServers']] }: App, document: unknown): Read[] {
  if (!isTable(document)) throw new Error('not a table')
  const read = (servers: Table): Read[] => Object.entries(servers).map(([name, value]) => readEntry(name, value))
  // Not guessed as for pasted JSON: Gemini, for one, also has other settings under `mcp`.
  const found = at.map(path => path.reduce<unknown>((table, name) => isTable(table) ? table[name] : undefined, document)).find(isTable)
  const all = found === undefined ? [] : read(found)
  if (key !== 'claude' || !isTable(document.projects)) return all
  // Those that the user added for one project. They are in the user's own file, not in the project.
  return [...all, ...Object.entries(document.projects).flatMap(([project, settings]) => {
    if (!isTable(settings) || !isTable(settings.mcpServers)) return []
    const off = Array.isArray(settings.disabledMcpServers) ? settings.disabledMcpServers : []
    return read(settings.mcpServers).map((entry): Read => ({ ...entry, project, disabled: entry.disabled || off.includes(entry.name) }))
  })]
}

interface Held { readonly item: FoundServer; readonly draft: ServerDraft | undefined }

/** Changes with each start, so that a digest tells nothing about the values it covers. */
const KEY = randomBytes(32)

function hold(app: string, file: string, entry: Read): Held {
  const { name, project, disabled, draft, blocked } = entry
  const id = JSON.stringify([app, file, project ?? '', name])
  const digest = createHmac('sha256', KEY).update(JSON.stringify([id, entry])).digest('hex')
  const shown = { id, digest, name, disabled, ...project !== undefined && { project } }
  if (draft === undefined) return { item: { ...shown, blocked: blocked ?? '' }, draft }
  const mark = (kind: string) => (row: DraftRow): DraftRow => row.value === '' ? row : { ...row, value: '', ref: `${HELD}${kind}:${row.key}` }
  return {
    item: { ...shown, draft: { ...draft, env: draft.env.map(mark('env')), headers: draft.headers.map(mark('header')), token: '', ...draft.token !== '' && { tokenRef: `${HELD}token` } } },
    draft,
  }
}

async function readApp(app: App): Promise<{ app: AppServers; held: Held[] } | undefined> {
  const { key, label, files } = app
  const held: Held[] = []
  const problems: string[] = []
  const present: string[] = []
  for (const file of files) {
    let text: string
    try {
      if ((await stat(file)).size > MAX_BYTES) throw new Error('too large')
      text = await readFile(file, 'utf8')
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) continue
      present.push(file)
      problems.push(`bundsh cannot read ${file}.`)
      continue
    }
    present.push(file)
    // The parser's own message can quote the text, and so a key.
    try { held.push(...entriesOf(app, parse(file, text)).map(entry => hold(key, file, entry))) } catch { problems.push(`${file} has a mistake in it, so bundsh cannot read it.`) }
  }
  return present.length === 0 ? undefined : { app: { key, label, files: present, problems, servers: held.map(({ item }) => item) }, held }
}

/** Every app that has a settings file here. */
export async function findServers(): Promise<AppServers[]> {
  return (await Promise.all(apps().map(readApp))).flatMap(found => found === undefined ? [] : [found.app])
}

/** Puts the values that the page never had into `draft`. Undefined when the app's settings are not those that the user saw. */
export async function fill(draft: ServerDraft, { app: key, id, digest }: Origin): Promise<ServerDraft | undefined> {
  const app = apps().find(other => other.key === key)
  const source = app && (await readApp(app))?.held.find(({ item }) => item.id === id && item.digest === digest)?.draft
  if (source === undefined) return undefined
  const put = (kind: string, from: readonly DraftRow[]) => (row: DraftRow): DraftRow => {
    if (row.ref === undefined || !row.ref.startsWith(HELD)) return row
    const { ref, ...rest } = row
    // A typed value wins, as it does over a saved secret.
    return row.value === '' ? { ...rest, value: from.find(other => `${HELD}${kind}:${other.key}` === ref)?.value ?? '' } : rest
  }
  const { tokenRef, ...rest } = draft
  return {
    ...rest, env: draft.env.map(put('env', source.env)), headers: draft.headers.map(put('header', source.headers)),
    token: draft.token === '' && tokenRef === `${HELD}token` ? source.token : draft.token,
  }
}
