/** Starts the MCP servers of approved plugins, through the engine's own MCP support. */
import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager'
import { trustedPath } from './download.ts'
import { insidePlugin, type Plugin, type ServerPart } from './plugin.ts'

/** A command answers after this long, even when a server is still downloading itself. */
const CONNECT_WAIT = 10_000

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
      // Not `list()` or `whenSettled()`: after an upgrade they tell the state of the old server until its process is gone.
      inner.on('mcp-manager/status', (key, status) => { if (status.state !== 'connecting' || status.attempt > 0) this.started(key) })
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
  stop(id: string): void {
    for (const [key, server] of this.running) {
      if (server.id === id) this.end(key, server.stop)
    }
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
        try { wanted.set(key, { id: plugin.id, entry: await this.settings(plugin, server) }) } catch (error) { this.fail(key, error) }
      }
    }
    for (const [key, { settings, stop }] of this.running) {
      if (settings !== JSON.stringify(wanted.get(key)?.entry)) this.end(key, stop)
    }
    const started: string[] = []
    for (const [key, { id, entry }] of wanted) {
      if (this.running.has(key) || !this.host) continue
      try {
        this.running.set(key, { id, settings: JSON.stringify(entry), stop: this.host.mcpManager.register(key, entry) })
        this.starting.set(key, Promise.withResolvers())
        started.push(key)
      } catch (error) { this.fail(key, error) }
    }
    return started
  }

  private fail(key: string, error: unknown): void {
    const problem = error instanceof Error ? error.message : String(error)
    this.problems.set(key, problem)
    this.ctx.logger.warn(`marketplace: MCP server ${key}: ${problem}`)
  }

  private async settings(plugin: Plugin, { command, args, env, url, headers }: ServerPart): Promise<McpServerRegistration> {
    const PATH = trustedPath(process.env.PATH ?? '', process.cwd())
    const fill = (value: string): string => expand(value, plugin, PATH)
    const table = (values: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, fill(value)]))
    if (command === undefined) return { transport: 'streamable-http', url: fill(url ?? ''), headers: table(headers) }
    const program = fill(command)
    // Never looked up in the working directory: neither the program, nor what it starts itself.
    const path = isAbsolute(program) ? program : /[\\/]/u.test(program) ? insidePlugin(program, plugin.root)
      : await this.ctx.subprocess.resolveExecutable(program, { PATH }).catch(() => { throw new Error(`${program} is not installed`) })
    return {
      transport: 'stdio', command: path, args: args.map(fill), cwd: plugin.root,
      env: { PATH, CLAUDE_PLUGIN_ROOT: plugin.root, CLAUDE_PLUGIN_DATA: plugin.data, ...table(env) },
    }
  }
}

/** Has the plugin in it, so that a plugin cannot take the name of a server that the user set up. The engine allows 32 characters. */
export function serverName(id: string, server: string): string {
  const full = `${id.split('@')[0]}-${server}`
  if (/^[\w-]{1,32}$/u.test(full)) return full
  return `${full.replace(/[^\w-]+/gu, '-').slice(0, 25)}-${createHash('sha256').update(full).digest('hex').slice(0, 6)}`
}

/** The engine looks up `credential` values when it connects: those that the user stored, then environment variables. */
function expand(value: string, plugin: Plugin, PATH: string): string {
  return value.replace(/\$\{([^}]*)\}/gu, (whole, inner: string) => {
    if (inner === 'CLAUDE_PLUGIN_ROOT') return plugin.root
    if (inner === 'CLAUDE_PLUGIN_DATA') return plugin.data
    if (inner === 'PATH') return PATH
    const [, name, fallback] = /^([a-z_]\w*)(?::-(.*))?$/isu.exec(inner) ?? []
    // One server serves every session, so it has no project.
    if (name === undefined || name.startsWith('CLAUDE_')) throw new Error(`it uses ${whole}, which is not supported`)
    return fallback !== undefined && !process.env[name] ? fallback : `\${credential:${name}}`
  })
}
