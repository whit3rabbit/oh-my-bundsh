/** Starts the MCP servers of approved plugins, through the engine's own MCP support. */
import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager'
import { trustedPath } from './download.ts'
import { insidePlugin, type Plugin, type ServerPart } from './plugin.ts'
import { checkProgram, real, vmOf } from './vm.ts'

/** A command answers after this long, even when a server is still downloading itself. */
export const CONNECT_WAIT = 10_000

/** What `${PATH}` stands for in the Linux VM. */
const VM_PATH = '/home/user/.local/bin:/usr/local/bin:/usr/bin:/bin'

export class Servers {
  private readonly running = new Map<string, { id: string; settings: string; stop(): void }>()
  /** Those whose first attempt to connect is not over. */
  private readonly starting = new Map<string, PromiseWithResolvers<void>>()
  readonly problems = new Map<string, string>()
  private queue = Promise.resolve()
  private wanted: Plugin[] = []
  private host: Context | undefined

  constructor(private readonly ctx: Context) {
    // Not every profile has MCP support.
    ctx.inject(['mcpManager'], (inner) => {
      this.host = inner
      inner.effect(() => () => {
        this.host = undefined
        this.running.clear()
        for (const key of this.starting.keys()) this.started(key)
      }, 'bundsh-marketplace: servers')
      // Ignore 'closed'/'disabled' so a prior server finishing teardown cannot resolve a restarting waiter.
      inner.on('mcp-manager/status', (key, status) => {
        if (status.state === 'closed' || status.state === 'disabled') return
        if (status.state !== 'connecting' || status.attempt > 0) this.started(key)
      })
      void this.sync(this.wanted)
    })
  }

  /** Run the servers of these plugins and no others. Returns those that it started, which are not connected yet. */
  sync(plugins: Plugin[]): Promise<string[]> {
    this.wanted = plugins
    const work = this.queue.then(() => this.apply(plugins)).catch((error: unknown) => {
      this.ctx.logger.warn(`marketplace: ${String(error)}`)
      return []
    })
    this.queue = work.then(() => undefined)
    return work
  }

  /** Until these servers offer their tools or failed to, but not for long. */
  async settled(keys: string[]): Promise<void> {
    const waits = keys.flatMap(key => this.starting.get(key)?.promise ?? [])
    if (waits.length === 0) return
    const { promise, resolve } = Promise.withResolvers<void>()
    const timer = setTimeout(resolve, CONNECT_WAIT)
    await Promise.race([Promise.all(waits), promise])
    clearTimeout(timer)
  }

  private started(key: string): void {
    this.starting.get(key)?.resolve()
    this.starting.delete(key)
  }

  /** Before the plugin's files are replaced or deleted. The next `sync` starts what should run. */
  stop(id: string): Promise<void> {
    const work = this.queue.then(() => {
      for (const [key, server] of this.running) {
        if (server.id === id) this.end(key, server.stop)
      }
    }).catch((error: unknown) => {
      this.ctx.logger.warn(`marketplace: ${String(error)}`)
    })
    this.queue = work
    return work
  }

  private end(key: string, stop: () => void): void {
    stop()
    this.running.delete(key)
    this.started(key)
  }

  private async apply(plugins: Plugin[]): Promise<string[]> {
    if (!this.host) return []
    const wanted = new Map<string, { id: string; entry: McpServerRegistration }>()
    this.problems.clear()
    for (const plugin of plugins) {
      for (const [name, server] of Object.entries(plugin.servers)) {
        const key = serverName(plugin.id, name)
        if (wanted.has(key)) {
          this.fail(key, 'another plugin has a server with this name')
          continue
        }
        try { wanted.set(key, { id: plugin.id, entry: await settingsOf(this.ctx, plugin, server) }) } catch (error) { this.fail(key, error) }
      }
    }
    for (const [key, { settings, stop }] of this.running) {
      if (settings !== JSON.stringify(wanted.get(key)?.entry)) this.end(key, stop)
    }
    const started: string[] = []
    for (const [key, { id, entry }] of wanted) {
      if (this.running.has(key) || !this.host) continue
      const waiter = Promise.withResolvers<void>()
      this.starting.set(key, waiter)
      try {
        const stop = this.host.mcpManager.register(key, entry)
        this.running.set(key, { id, settings: JSON.stringify(entry), stop })
        started.push(key)
      } catch (error) {
        this.starting.delete(key)
        this.fail(key, error)
      }
    }
    return started
  }

  private fail(key: string, error: unknown): void {
    const problem = error instanceof Error ? error.message : String(error)
    this.problems.set(key, problem)
    this.ctx.logger.warn(`marketplace: MCP server ${key}: ${problem}`)
  }
}

/** Whether the user has this key, stored in bundsh or in the environment. */
export async function hasKey(ctx: Context, name: string): Promise<boolean> {
  if (process.env[name]) return true
  const credentials = ctx.get('credentials') as { describe?: (ref: string) => Promise<{ configured: boolean }> } | undefined
  if (credentials?.describe === undefined) return false
  try { return (await credentials.describe(name)).configured } catch { return false }
}

/** What the engine needs to start a server of a plugin, or of a project. */
export async function settingsOf(ctx: Context, plugin: Plugin, { command, args, env, url, headers }: ServerPart): Promise<McpServerRegistration> {
  // The engine fills in `${...}` in the folder and the variables too.
  if (plugin.root.includes('${')) throw new Error('its folder has "${" in its name, which is not supported')
  const started = trustedPath(process.env.PATH ?? '', process.cwd())
  const PATH = plugin.project ? trustedPath(started, plugin.root) : started
  const hasCredential = (name: string): Promise<boolean> => hasKey(ctx, name)
  if (plugin.vm && command !== undefined) return inLinuxVm(ctx, plugin, { command, args, env }, hasCredential)
  const fill = (value: string): Promise<string> => expand(value, plugin, PATH, hasCredential)
  const table = async (values: Record<string, string>): Promise<Record<string, string>> =>
    Object.fromEntries(await Promise.all(Object.entries(values).map(async ([key, value]) => [key, await fill(value)] as const)))
  if (command === undefined) return { transport: 'streamable-http', url: await fill(url ?? ''), headers: await table(headers) }
  const program = await fill(command)
  // Never looked up in the working directory: neither the program, nor what it starts itself.
  const path = isAbsolute(program) ? program : /[\\/]/u.test(program) ? insidePlugin(program, plugin.root)
    : await ctx.subprocess.resolveExecutable(program, { PATH }).catch(() => { throw new Error(`${program} is not installed`) })
  return {
    transport: 'stdio', command: path, args: await Promise.all(args.map(fill)), cwd: plugin.root,
    env: { PATH, ...plugin.project ? { CLAUDE_PROJECT_DIR: plugin.root } : { CLAUDE_PLUGIN_ROOT: plugin.root, CLAUDE_PLUGIN_DATA: plugin.data }, ...await table(env) },
  }
}

/** Never falls back to a start without the VM: that is not what the user allowed. */
async function inLinuxVm(ctx: Context, plugin: Plugin, { command, args, env }: Pick<ServerPart, 'args' | 'env'> & { command: string }, hasCredential: (name: string) => Promise<boolean>): Promise<McpServerRegistration> {
  const vm = vmOf(ctx)
  if (vm === undefined) throw new Error('it may run only in the Linux VM, which is not there. Turn on the plugin vm and type /vm')
  const root = real(plugin.root)
  const write = plugin.project ? [] : [real(plugin.data)]
  const guest: Plugin = { ...plugin, root: vm.path(root), data: plugin.project ? '' : vm.path(real(plugin.data)) }
  const fill = (value: string): Promise<string> => expand(value, guest, VM_PATH, hasCredential)
  const program = await fill(command)
  checkProgram(program, guest.root)
  const declared = Object.fromEntries(await Promise.all(Object.entries(env).map(async ([key, value]) => [key, await fill(value)] as const)))
  return vm.wrap({
    command: !isAbsolute(program) && /[\\/]/u.test(program) ? vm.path(insidePlugin(program, root)) : program,
    args: await Promise.all(args.map(fill)),
    env: { ...plugin.project ? { CLAUDE_PROJECT_DIR: guest.root } : { CLAUDE_PLUGIN_ROOT: guest.root, CLAUDE_PLUGIN_DATA: guest.data }, ...declared },
    cwd: root, read: [root], write,
  })
}

/** Has the plugin in it, so that a plugin cannot take the name of a server that the user set up. The engine allows 32 characters. */
export function serverName(id: string, server: string): string {
  const full = `${id.split('@')[0]}-${server}`
  if (/^[\w-]{1,32}$/u.test(full)) return full
  return `${full.replace(/[^\w-]+/gu, '-').slice(0, 25)}-${createHash('sha256').update(full).digest('hex').slice(0, 6)}`
}

/** The engine looks up `credential` values when it connects: those that the user stored, then environment variables. */
async function expand(value: string, plugin: Plugin, PATH: string, hasCredential: (name: string) => Promise<boolean>): Promise<string> {
  const matches = [...value.matchAll(/\$\{([^}]*)\}/gu)]
  if (matches.length === 0) return value
  let out = ''
  /** The same without our references, to find one that the parts around them make up, as in `${A:-$}{credential:B}`. */
  let rest = ''
  let last = 0
  const add = (text: string): void => { out += text; rest += text }
  for (const match of matches) {
    const [whole, inner = ''] = match
    const index = match.index ?? 0
    add(value.slice(last, index))
    last = index + whole.length
    if (inner.includes('${')) throw new Error(`it uses ${whole}, which is not supported`)
    if (plugin.project && inner === 'CLAUDE_PROJECT_DIR') add(plugin.root)
    else if (plugin.project && inner.startsWith('CLAUDE_')) throw new Error(`it uses ${whole}, which is not supported`)
    else if (inner === 'CLAUDE_PLUGIN_ROOT') add(plugin.root)
    else if (inner === 'CLAUDE_PLUGIN_DATA') add(plugin.data)
    else if (inner === 'PATH') add(PATH)
    else {
      const [, name, fallback] = /^([a-z_]\w*)(?::-(.*))?$/isu.exec(inner) ?? []
      // One server serves every session, so it has no project.
      if (name === undefined || name.startsWith('CLAUDE_')) throw new Error(`it uses ${whole}, which is not supported`)
      if (fallback !== undefined && !(await hasCredential(name))) add(fallback)
      else {
        out += `\${credential:${name}}`
        rest += ' '
      }
    }
  }
  add(value.slice(last))
  if (rest.includes('${')) throw new Error('it puts together the name of a key, which is not supported')
  return out
}
