/**
 * Lists and changes the MCP servers of the profile. Each is a row of its patch file, as if written by hand, so servers
 * added by hand are here too, and all keep running without this plugin.
 *
 * Adapted from the engine's Connectors bundle (`packages/experimental/client-ui-connectors/src/index.ts`), without its
 * connectors and import. The order of the steps matters: a refused step must not leave a secret or a grant behind, nor
 * delete one that another server uses.
 */
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Context } from '@deepseek-ai/cordis'
import type ConfigEditor from '@deepseek-ai/dsh-config-editor'
import { credentialKey, credentialRef as reference, type CredentialKey, type CredentialProvider } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-mcp-account'
import type McpServerManager from '@deepseek-ai/dsh-mcp-manager'
import { Config as ServerRowConfig } from '@deepseek-ai/dsh-mcp-manager/server'
import type { ChangeResult, PluginEntryId, PluginManager } from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@deepseek-ai/dsh-subprocess'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import z from '@deepseek-ai/schemastery'
import { fill, findServers } from './apps.ts'
import { serverCopy } from './engine/server-copy.ts'
import { entryFromDraft, entryRefs, holdsExpression, ownedRefs, validateDraft } from './engine/server-form.ts'
import type { CustomServerStatus, CustomServerView, ServerDraft } from './engine/types.ts'
import { PROBLEMS, type AppServers, type Origin, type Program, type State, type TestResult } from './shared.ts'

/** The engine's plugin that runs one server for as long as its row is on. */
const SERVER_ROW = '@deepseek-ai/dsh-mcp-manager/server'

type Row = ReturnType<ConfigEditor['configuration']>[number]
type RowConfig = Readonly<Record<string, JsonValue>>

interface ServerRow {
  readonly entry: Row['entry']
  /** Also when the form cannot edit it. */
  readonly config: RowConfig | undefined
  readonly view: CustomServerView
}

interface Services {
  readonly editor: ConfigEditor
  readonly plugins: PluginManager
  readonly credentials: CredentialProvider
  readonly manager: McpServerManager
}

/** The engine's build has it, the published types do not yet: the variables of a program that no folder of a repository can fill. */
interface TrustedPath { trustedPathEnv(directories: readonly string[]): Promise<Readonly<Record<string, string>>> }

interface Change extends Services { readonly rows: readonly ServerRow[] }

/** `conflict` means that the servers changed since the page read them. */
export class ServersError extends Error {
  constructor(message: string, readonly conflict = false, cause?: unknown) { super(message, { cause }) }
}

const conflict = (cause?: unknown): ServersError => new ServersError('The servers changed elsewhere. Look at them again, then repeat the change.', true, cause)
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

function record(value: unknown): RowConfig | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as RowConfig : undefined
}

function editable(config: RowConfig | undefined): RowConfig | undefined {
  if (config === undefined || typeof config.serverName !== 'string') return undefined
  if (config.transport !== 'stdio' && config.transport !== 'streamable-http') return undefined
  return holdsExpression(config) ? undefined : config
}

async function stateOf(entry: Row['entry']): Promise<CustomServerStatus> {
  try {
    if (entry.disabled) return { state: 'off' }
    await entry.fiber?.await()
  } catch (error) {
    return { state: 'failed', error: messageOf(error) }
  }
  // FiberState.ACTIVE, which has no value at run time outside the engine's own build.
  return entry.fiber?.state === 2 ? { state: 'on' } : { state: 'failed', error: 'It did not start.' }
}

async function readRow({ entry, inserted }: Row): Promise<ServerRow> {
  const config = record(entry.options.config)
  const { id } = entry.options
  const raw = editable(config)
  return { entry, config, view: { id, name: typeof config?.serverName === 'string' ? config.serverName : id, ...await stateOf(entry), ...raw && { raw }, inherited: !inserted } }
}

const readRows = (editor: ConfigEditor): Promise<ServerRow[]> =>
  Promise.all(editor.configuration().filter(row => row.entry.options.name === SERVER_ROW).map(readRow))

/** What a server starts or contacts, whatever its name and secrets are. */
function targetOf(server: { readonly transport?: unknown; readonly command?: unknown; readonly args?: unknown; readonly url?: unknown }): string {
  return JSON.stringify(server.transport === 'stdio' ? [server.command, server.args ?? []] : [server.url])
}

function revisionOf(rows: readonly ServerRow[]): string {
  return createHash('sha256').update(JSON.stringify(rows.map(({ view, config }) => [view.id, config, view.state === 'off', view.inherited]))).digest('hex')
}

export class Servers {
  private tail: Promise<unknown> = Promise.resolve()

  constructor(private readonly ctx: Context) {
    ctx.inject(['mcpAccounts', 'configEditor'], (scope) => { showAccounts(scope) })
  }

  async state(): Promise<State> {
    const services = this.services()
    if (services === undefined) return { available: false }
    const rows = await readRows(services.editor)
    const held = new Map(services.manager.list().map(server => [server.name, server]))
    const names = new Set(rows.map(row => row.view.name))
    return {
      available: true,
      revision: revisionOf(rows),
      servers: rows.map(({ view }) => ({ ...view, ...view.state === 'on' && { connection: held.get(view.name)?.status } })),
      others: [...held.values()].filter(server => !names.has(server.name)).map(({ name, status }) => ({ name, connection: status })),
    }
  }

  /** What `command` starts. Refuses one that the folder bundsh was started in could have planted. */
  async program(command: string, cwd: string): Promise<Program> {
    const folder = cwd.trim() || homedir()
    if (!isAbsolute(folder)) throw new ServersError('The folder must be a full path.')
    const name = command.trim()
    if (!isAbsolute(name) && /[\\/]/u.test(name)) throw new ServersError('The command must be the name of a program or its full path.')
    const { subprocess } = this.ctx
    // The engine looks the name up again at each start, in its own PATH, so both lookups have to agree.
    const safe = await (subprocess as typeof subprocess & TrustedPath).trustedPathEnv([])
    const [found, trusted] = await Promise.all([undefined, safe].map(env => subprocess.resolveExecutable(name, env).catch(() => undefined)))
    if (found === undefined) throw new ServersError(`"${name}" is not installed, or bundsh cannot find it.`)
    if (found !== trusted) throw new ServersError(`"${name}" would start ${found}, which belongs to the folder that bundsh was started in. Enter the full path of the program that you mean.`)
    return { path: found, folder }
  }

  /** The servers of the user's other apps, and which of them are here already. */
  async found(): Promise<AppServers[]> {
    const [apps, rows] = await Promise.all([findServers(), readRows(this.need().editor)])
    const here = new Map(rows.flatMap(({ view }) => view.raw === undefined ? [] : [[targetOf(view.raw), view.name]]))
    return apps.map(app => ({
      ...app, servers: app.servers.map((server) => {
        const added = server.draft === undefined ? undefined : here.get(targetOf(server.draft))
        return added === undefined ? server : { ...server, added }
      }),
    }))
  }

  /** Save a new server, or the one that `id` names. With an `origin`, take the values that the page never had from that app. */
  save(given: ServerDraft, revision: string, id?: string, origin?: Origin): Promise<void> {
    return this.serial(async () => {
      const input = origin === undefined ? given : await fill(given, origin)
      if (input === undefined) throw new ServersError('The settings of the other app changed since you opened this. Close it, look at them again, then add the server.')
      const change = await this.begin(revision)
      const row = id === undefined ? undefined : change.rows.find(other => other.view.id === id)
      if (id !== undefined && (row?.view.raw === undefined || row.view.name !== input.name)) throw new ServersError('This server cannot be edited. It is gone, or its settings are of a kind that the page cannot show.')
      const problems = validateDraft(input, change.rows.filter(other => other !== row).map(other => other.view.name), row?.view.raw)
      if (problems.length > 0) throw new ServersError(problems.map(problem => PROBLEMS[problem]).join(' '))
      // Without a folder, the engine would use the one bundsh was started in. There `npx` runs what a repository has in node_modules.
      const draft = input.transport === 'stdio' ? { ...input, cwd: (await this.program(input.command, input.cwd)).folder } : input
      await write(change, draft, row)
    })
  }

  remove(id: string, revision: string): Promise<void> {
    return this.serial(async () => {
      const change = await this.begin(revision)
      const row = rowOf(change, id)
      const { name, raw: previous } = row.view
      // Before any other step, so that it keeps its grant.
      if (row.view.inherited) throw new ServersError('Another part of the setup adds this server, so it can only be switched off.')
      if (previous?.oauth !== undefined) await dropGrant(change, row)
      await step(() => change.editor.remove(row.entry))
      const foreign = foreignRefs(change.rows.filter(other => other !== row))
      await release(change, previous === undefined ? [] : ownedRefs(name, previous).filter(ref => !foreign.has(ref)))
    })
  }

  setEnabled(id: string, enabled: boolean, revision: string): Promise<void> {
    return this.serial(async () => {
      const change = await this.begin(revision)
      const row = rowOf(change, id)
      const { raw } = row.view
      if (enabled && raw?.transport === 'stdio') await this.program(String(raw.command ?? ''), String(raw.cwd ?? ''))
      const refusal = switchRefusal(await step(() => change.plugins.setPluginEnabled(row.entry.id as PluginEntryId, enabled)))
      if (refusal !== undefined) throw new ServersError(refusal)
    })
  }

  async test(name: string, signal: AbortSignal): Promise<TestResult> {
    const { manager } = this.need()
    const result = await step(() => manager.probe(name, { signal }))
    return result.ok ? { ok: true, tools: result.toolNames, truncated: result.truncated } : { ok: false, message: result.message }
  }

  async reconnect(name: string): Promise<void> {
    const { manager } = this.need()
    await step(() => manager.restart(name))
  }

  private services(): Services | undefined {
    const editor = this.ctx.get('configEditor')
    const plugins = this.ctx.get('pluginManager')
    const credentials = this.ctx.get('credentials')
    const manager = this.ctx.get('mcpManager')
    return editor && plugins && credentials && manager ? { editor, plugins, credentials, manager } : undefined
  }

  private need(): Services {
    const services = this.services()
    if (services === undefined) throw new ServersError('This profile has no support for MCP servers.')
    return services
  }

  private async begin(revision: string): Promise<Change> {
    const services = this.need()
    const rows = await step(() => readRows(services.editor))
    if (revisionOf(rows) !== revision) throw conflict()
    return { ...services, rows }
  }

  /** One change after the other, so that each sees what the one before it left. */
  private serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.tail.then(run)
    this.tail = next.then(() => undefined, () => undefined)
    return next
  }
}

async function step<T>(run: () => T | Promise<T>): Promise<T> {
  try { return await run() } catch (error) { throw new ServersError(messageOf(error), false, error) }
}

/** The grant goes first, then comes the row, then the new secrets, and last go the secrets that the row no longer uses. */
async function write(change: Change, draft: ServerDraft, row: ServerRow | undefined): Promise<void> {
  const { name } = draft
  const previous = row?.view.raw
  // A draft may keep only the secrets that its row already uses, so that it cannot reach another one.
  const used = new Set(previous === undefined ? [] : entryRefs(previous))
  const named = [...draft.headers, ...draft.env].map(item => item.ref).concat(draft.tokenRef)
  if (named.some(ref => ref !== undefined && !used.has(ref))) throw new ServersError('The server names a stored secret that is not its own.')
  const { entry: shaped, secrets } = entryFromDraft(draft, previous)
  // The engine's rules trim the arguments and drop empty ones, which makes another command of them.
  const entry = draft.transport === 'stdio' ? { ...shaped, args: [...draft.args] } : shaped
  const foreign = foreignRefs(change.rows.filter(other => other !== row))
  if (ownedRefs(name, entry).some(ref => foreign.has(ref))) throw new ServersError('Another server uses a stored secret of this name.')
  // A row that is off is written without a start, which would check this.
  await step(() => { z.resolve(entry, ServerRowConfig, {}) })
  if (row !== undefined && previous?.oauth !== undefined && entry.oauth === undefined) await dropGrant(change, row)
  if (row === undefined) await step(() => change.editor.insert({ id: `mcp-server-${name}`, name: SERVER_ROW, config: entry }))
  else await replace(change, row, entry)
  for (const { ref, value } of secrets) await step(() => change.credentials.set(reference(ref), value))
  const kept = new Set(ownedRefs(name, entry))
  await release(change, previous === undefined ? [] : ownedRefs(name, previous).filter(ref => !kept.has(ref) && !foreign.has(ref)))
}

function rowOf(change: Change, id: string): ServerRow {
  const row = change.rows.find(other => other.view.id === id)
  if (row === undefined) throw conflict()
  return row
}

async function replace(change: Change, row: ServerRow, entry: RowConfig): Promise<void> {
  const seen = { stale: false }
  try {
    await change.editor.editRow(row.entry, (current) => {
      // Someone else can change the row between the check of the revision and the lock on the profile.
      seen.stale = !isDeepStrictEqual(current, row.config)
      if (seen.stale) throw new Error('the row changed')
      return entry
    })
  } catch (error) {
    throw seen.stale ? conflict(error) : new ServersError(messageOf(error), false, error)
  }
}

function grantKey(config: RowConfig | undefined): CredentialKey | undefined {
  const [scope, id, ...rest] = String(record(config?.oauth)?.credentialKey ?? '').split('/')
  if (!scope || !id || rest.length > 0) return undefined
  // The engine refuses a server with any other key, so nothing is stored under one.
  try { return credentialKey(scope, id) } catch { return undefined }
}

/** The manager signs out a server that is on, which closes its connection first. It does not know one that is off. */
async function dropGrant(change: Change, row: ServerRow): Promise<void> {
  if (row.view.state === 'on') {
    await step(() => change.manager.signOut(row.view.name))
    return
  }
  const key = grantKey(row.config)
  if (key === undefined) return
  const shared = change.rows.some(other => other !== row && grantKey(other.config) === key)
    || change.manager.list().some(server => server.configured && `mcp-client/${server.name}` === key)
  if (!shared) await step(() => change.credentials.deleteRecord(key))
}

/** The stored secrets that other rows use, also those that the form cannot read. */
const foreignRefs = (others: readonly ServerRow[]): Set<string> => new Set(others.flatMap(({ config }) => config === undefined ? [] : entryRefs(config)))

async function release(change: Change, refs: readonly string[]): Promise<void> {
  for (const ref of refs) await step(() => change.credentials.unset(reference(ref)))
}

function switchRefusal({ application, error }: ChangeResult): string | undefined {
  switch (application) {
    case 'applied': return undefined
    case 'restart-required': return 'The switch is saved. It takes effect once you restart bundsh.'
    case 'overridden': return 'A patch above the profile decides whether this server is on.'
    default: return error?.diagnostic ?? error?.code ?? 'The engine did not apply the switch.'
  }
}

/** Offer the engine's sign-in for each server with OAuth that is on, for as long as it is. */
function showAccounts(scope: Context): void {
  const shown = new Map<string, () => void>()
  let ended = false
  let tail = Promise.resolve()
  const follow = async (): Promise<void> => {
    const rows = await readRows(scope.configEditor)
    if (ended) return
    const wanted = new Set(rows.filter(({ view }) => view.state === 'on' && view.raw?.oauth !== undefined).map(({ view }) => view.name))
    for (const [name, withdraw] of shown) {
      if (wanted.has(name)) continue
      withdraw()
      shown.delete(name)
    }
    for (const name of wanted) {
      if (shown.has(name)) continue
      try { shown.set(name, scope.mcpAccounts.register({ server: name, copy: serverCopy(name) })) } catch (error) {
        scope.logger.warn(`mcp: no sign-in for ${name}: ${messageOf(error)}`)
      }
    }
  }
  const changed = (): void => { tail = tail.then(follow).catch((error: unknown) => { scope.logger.warn(`mcp: ${messageOf(error)}`) }) }
  // Each change of a row, by this plugin or by hand, reloads the configuration.
  scope.on('app-boot/config-reload' as 'plugin-manager/changed', changed)
  scope.on('plugin-manager/changed', changed)
  scope.effect(() => () => {
    ended = true
    for (const withdraw of shown.values()) withdraw()
  }, 'bundsh-mcp: accounts')
  changed()
}
