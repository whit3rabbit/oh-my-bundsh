/**
 * The `lsp`, `lsp_diagnostics` and `lsp_rename` tools. The first tool and the protocol client are the engine's own
 * packages, which its executable leaves out. This plugin adds the other two, and decides which language servers there
 * are, how they are found, and what they may do.
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-subprocess'
import type {} from '@deepseek-ai/dsh-system-prompt'
import * as stdio from './engine/lsp-stdio/index.ts'
import * as tool from './engine/tool-lsp/index.ts'
import z from '@deepseek-ai/schemastery'
import { registerDiagnostics } from './diagnostics.ts'
import { registerRename } from './rename.ts'
import { defaultServers, trustedPath, type Server } from './servers.ts'
import { FreshLsp } from './service.ts'

export const name = 'bundsh-lsp'

export const inject = ['fs', 'sandbox', 'subprocess', 'systemPrompt', 'tools', 'workingDirectory']

export interface Config {
  /** Servers to add. One with the name of a default server replaces it. */
  servers: Record<string, Server>
  /** Names of default servers to leave out. */
  disable: string[]
}

export const Config: z<Partial<Config>, Config> = z.object({
  servers: z.dict(z.object({
    command: z.string().required(),
    args: z.array(String).default([]),
    extensions: z.dict(String).required(),
    env: z.dict(String).default({}),
    initializationOptions: z.any(),
    configuration: z.any(),
    emptyWhileLoading: z.boolean().default(false),
  })).default({}),
  disable: z.array(String).default([]),
})

export async function apply(ctx: Context, config: Config): Promise<void> {
  const state = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'lsp')
  const PATH = trustedPath(process.env.PATH ?? '', process.cwd())
  const servers = { ...defaultServers(state, PATH), ...config.servers }
  for (const server of config.disable) delete servers[server]

  // Extensions belong to one server each. The user's own servers take theirs from the default ones.
  const claimed = new Set(Object.values(config.servers).flatMap(server => Object.keys(server.extensions)))
  const ready: Record<string, stdio.LspLocalServerConfig> = {}
  await Promise.all(Object.entries(servers).map(async ([id, server]) => {
    const env = { PATH, ...server.env }
    const extensions = config.servers[id] ? server.extensions
      : Object.fromEntries(Object.entries(server.extensions).filter(([extension]) => !claimed.has(extension)))
    if (Object.keys(extensions).length === 0) return
    let executable: string
    try {
      executable = await ctx.subprocess.resolveExecutable(server.command, env)
    } catch {
      if (config.servers[id]) ctx.logger.warn(`${id}: ${server.command} is not installed`)
      return
    }
    // A server reads a repository that may be hostile, so it can write only to its own directory and the temporary
    // one. The engine's client starts whatever it is given, so give it the confined command.
    const directory = join(state, id)
    mkdirSync(directory, { recursive: true })
    const { argv: [command, ...args] } = await ctx.sandbox.confine(
      [executable, ...server.args ?? []], { mode: 'workspace-write', workspaceRoot: directory })
    ready[id] = {
      command: command as string, args, env, extensionToLanguage: extensions,
      initializationOptions: server.initializationOptions ?? null, configuration: server.configuration ?? null,
    }
  }))
  // The model should not see a tool that can only fail.
  if (Object.keys(ready).length === 0) return

  const extensions = (ids: string[]): string[] => ids.flatMap(id => Object.keys(ready[id]?.extensionToLanguage ?? {})).sort()
  const slow = Object.keys(ready).filter(id => servers[id]?.emptyWhileLoading)
  const quick = Object.keys(ready).filter(id => !slow.includes(id))
  ctx.plugin(FreshLsp, { slow, extensions: extensions(Object.keys(ready)) })
  ctx.plugin(stdio, { servers: ready })
  ctx.plugin(tool, {})
  ctx.systemPrompt.section({
    name: 'bundsh:lsp',
    order: ctx.systemPrompt.getSectionOrder('TOOL_LSP'),
    text: `lsp works only for files that end in ${extensions(Object.keys(ready)).join(', ')}. For other files use grep. References can be incomplete in a project without its usual configuration file, such as tsconfig.json, go.mod or compile_commands.json.`,
  })
  ctx.inject(['lsp'], (inner) => {
    if (quick.length > 0) registerDiagnostics(inner, extensions(quick).join(', '))
    registerRename(inner, extensions(Object.keys(ready)).join(', '))
  })
}
