/**
 * The `lsp`, `lsp_diagnostics` and `lsp_rename` tools plus the `/lsp` command. The first tool and the protocol
 * client are the engine's own packages, which its executable leaves out. This plugin adds the other two, loads
 * user config files from `DSH_HOME`, confines every server in the sandbox with writable XDG directories, and
 * supports live reload via `/lsp reload`.
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-subprocess'
import type {} from '@deepseek-ai/dsh-system-prompt'
import z from '@deepseek-ai/schemastery'
import { describeUnavailable, registerLspCommand } from './commands.ts'
import {
  loadUserConfigLayers,
  resolveServerConfigs,
  type ConfigLayer,
  type RawServerConfig,
  type ServerRecord,
} from './config.ts'
import { registerDiagnostics } from './diagnostics.ts'
import * as stdio from './engine/lsp-stdio/index.ts'
import * as tool from './engine/tool-lsp/index.ts'
import { registerRename } from './rename.ts'
import { defaultDeniedReadPaths, defaultServers, trustedPath } from './servers.ts'
import { FreshLsp } from './service.ts'

export const name = 'bundsh-lsp'

export const inject = ['commands', 'fs', 'sandbox', 'subprocess', 'systemPrompt', 'tools', 'workingDirectory']

export interface Config {
  /** Servers to add or partially override (merged onto built-in defaults). */
  servers: Record<string, RawServerConfig>
  /** Names of servers (or built-in aliases) to leave out. */
  disable: string[]
}

// Lists and maps are empty by default, which would replace the arguments of a built-in server that the user only enables.
const strings = z.array(String).default(undefined as never)
const stringMap = z.dict(String).default(undefined as never)

export const Config: z<Partial<Config>, Config> = z.object({
  servers: z.dict(z.object({
    command: z.string(),
    args: strings,
    extensions: stringMap,
    extensionToLanguage: stringMap,
    fileTypes: strings,
    languageId: z.string(),
    env: stringMap,
    initializationOptions: z.any(),
    initOptions: z.any(),
    configuration: z.any(),
    settings: z.any(),
    emptyWhileLoading: z.boolean(),
    disabled: z.boolean(),
    rootMarkers: strings,
    network: z.union(['none', 'inherit'] as const),
  })).default({}),
  disable: z.array(String).default([]),
})

export async function apply(ctx: Context, config: Config): Promise<void> {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  mkdirSync(home, { recursive: true })
  // The sandbox refuses a directory whose path goes through a link.
  const dshHome = realpathSync(home)
  const state = join(dshHome, 'lsp')
  const freshLsp = new FreshLsp(ctx, { slow: [], extensions: [] })
  let currentRecords: ServerRecord[] = []
  let activeFork: ReturnType<Context['plugin']> | undefined
  let reloadQueue: Promise<readonly ServerRecord[]> = Promise.resolve([])

  async function mountRuntime(): Promise<readonly ServerRecord[]> {
    const warn = (message: string): void => {
      ctx.logger.warn(`bundsh-lsp: ${message}`)
    }
    const PATH = trustedPath(process.env.PATH ?? '', process.cwd())
    const userLayers = loadUserConfigLayers(dshHome, warn)
    const layers: ConfigLayer[] = [
      ...userLayers,
      ...Object.keys(config.servers).length > 0 || config.disable.length > 0
        ? [{ source: 'patch' as const, servers: config.servers, disable: config.disable }]
        : [],
    ]
    const records = resolveServerConfigs(defaultServers(state, PATH), layers, warn)
    const pending = records.filter(record => record.status === 'pending' && record.server !== undefined)
    const found = await Promise.all(pending.map(async (record) => {
      const server = record.server!
      const env = { PATH, ...server.env }
      try {
        const executable = await ctx.subprocess.resolveExecutable(server.command, env)
        record.resolvedCommand = executable
        return [{ record, executable }]
      } catch {
        record.status = 'missing'
        record.reason = `"${server.command}" not found on PATH`
        if (record.userConfigured) warn(`${record.id}: ${server.command} is not installed`)
        return []
      }
    }))

    // Higher-precedence layers claim extensions first so ties never hit LSP_CONFLICT. Within a layer the order of the
    // records decides, not which executable was found first, so the same configuration always gives the same servers.
    const resolved = found.flat().sort((a, b) => b.record.priority - a.record.priority)
    const claimed = new Map<string, string>()
    const ready: Record<string, stdio.LspLocalServerConfig> = {}
    const slow: string[] = []
    const quick: string[] = []

    await Promise.all(resolved.map(async ({ record, executable }) => {
      const server = record.server!
      const activeExtensions: Record<string, string> = {}
      const losers: string[] = []
      for (const [ext, lang] of Object.entries(server.extensions)) {
        const owner = claimed.get(ext)
        if (owner === undefined) {
          claimed.set(ext, record.id)
          activeExtensions[ext] = lang
        } else {
          losers.push(owner)
        }
      }
      if (Object.keys(activeExtensions).length === 0) {
        record.status = 'overridden'
        record.reason = `extensions claimed by ${[...new Set(losers)].sort().join(', ')}`
        return
      }
      record.status = 'active'
      record.activeExtensions = activeExtensions

      // A server reads a repository that may be hostile, so it can write only to its own directory and the temporary
      // one. Give every confined server writable XDG cache/data/state dirs inside that directory.
      const directory = join(state, record.id)
      const cacheDir = join(directory, 'cache')
      const dataDir = join(directory, 'data')
      const stateDir = join(directory, 'state')
      mkdirSync(cacheDir, { recursive: true })
      mkdirSync(dataDir, { recursive: true })
      mkdirSync(stateDir, { recursive: true })
      if (server.sandboxFiles) {
        for (const [relPath, content] of Object.entries(server.sandboxFiles)) {
          const target = join(directory, relPath)
          mkdirSync(dirname(target), { recursive: true })
          writeFileSync(target, content)
        }
      }
      const env = {
        PATH,
        XDG_CACHE_HOME: cacheDir,
        XDG_DATA_HOME: dataDir,
        XDG_STATE_HOME: stateDir,
        ...server.env,
      }
      const policy: Parameters<typeof ctx.sandbox.confine>[1] & { network?: 'none' | 'inherit'; denyReadPaths?: readonly string[] } = {
        mode: 'workspace-write',
        workspaceRoot: directory,
        network: server.network ?? 'none',
        denyReadPaths: defaultDeniedReadPaths(dshHome),
      }
      const { argv: [command, ...args] } = await ctx.sandbox.confine(
        [executable, ...server.args ?? []],
        policy,
      )
      const runnerCommand = typeof command === 'string' && !command.includes('/') && !command.includes('\\')
        ? (await ctx.subprocess.resolveExecutable(command, { PATH }).catch(() => command))
        : (command as string)
      ready[record.id] = {
        command: runnerCommand,
        args,
        env,
        extensionToLanguage: activeExtensions,
        initializationOptions: server.initializationOptions ?? null,
        configuration: server.configuration ?? null,
      }
      if (server.emptyWhileLoading) slow.push(record.id)
      else quick.push(record.id)
    }))

    // Dispose the previous runtime fork before mounting the new one so providers and tools re-register cleanly.
    const previous = activeFork
    activeFork = undefined
    if (previous !== undefined) await previous.dispose()
    if (disposed) return []

    const extensionsOf = (ids: readonly string[]): string[] =>
      ids.flatMap(id => Object.keys(ready[id]?.extensionToLanguage ?? {})).sort()
    const allExtensions = extensionsOf(Object.keys(ready))
    const nextUnavailableReason = (filePath: string): string | undefined => describeUnavailable(records, filePath)
    freshLsp.configure({
      slow,
      extensions: allExtensions,
      unavailableReason: nextUnavailableReason,
    })

    if (Object.keys(ready).length > 0) {
      // `use()` was called `plugin()` before engine 0.4.1. The old name still works, but is deprecated.
      const fork = ctx.use((inner) => {
        for (const [id, server] of Object.entries(ready)) {
          const own = inner.isolate('subprocess')
          own.provide('subprocess', freshLsp.countStarts(id, inner.subprocess))
          own.use(stdio, { servers: { [id]: server } })
        }
        inner.use(tool, {})
        inner.systemPrompt.section({
          name: 'bundsh:lsp',
          order: inner.systemPrompt.getSectionOrder('TOOL_LSP'),
          text: `lsp works only for files that end in ${allExtensions.join(', ')}. For other files use grep. References can be incomplete in a project without its usual configuration file, such as tsconfig.json, go.mod or compile_commands.json.`,
        })
        if (quick.length > 0) registerDiagnostics(inner, extensionsOf(quick).join(', '))
        registerRename(inner, allExtensions.join(', '))
      })
      activeFork = fork
      try {
        await fork.await()
        if (disposed) {
          activeFork = undefined
          await fork.dispose()
          return []
        }
      } catch (error) {
        activeFork = undefined
        await fork.dispose()
        const failedRecords = records.map(record => record.status === 'active'
          ? { ...record, status: 'invalid' as const, reason: error instanceof Error ? error.message : String(error) }
          : record)
        currentRecords = failedRecords
        freshLsp.configure({
          slow: [],
          extensions: [],
          unavailableReason: filePath => describeUnavailable(currentRecords, filePath),
        })
        throw error
      }
    }
    currentRecords = records
    return currentRecords
  }

  let disposed = false
  function reload(): Promise<readonly ServerRecord[]> {
    const next = reloadQueue.then(mountRuntime, mountRuntime)
    reloadQueue = next
    return next
  }

  ctx.effect(() => () => {
    disposed = true
    const fork = activeFork
    activeFork = undefined
    if (fork !== undefined) return fork.dispose()
  }, 'bundsh-lsp.runtime')

  registerLspCommand(ctx, {
    dshHome,
    records: () => currentRecords,
    reload,
  })

  await reload()
}
