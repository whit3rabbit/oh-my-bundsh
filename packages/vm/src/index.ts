/**
 * /vm: a Linux VM (unkernel, Linux compiled to WebAssembly) for MCP servers of others. Each runs in a process of its own,
 * with the folders that it is given and public addresses, and with nothing else of this computer. Only `/vm setup yes`
 * downloads the VM. `marketplace` reaches it through the optional service `bundshVm`, which is there only while a server
 * could start: a missing VM must leave a server off, never start it without one.
 */
import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { devNull, homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import type { McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager'
import type {} from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-subprocess'
import z from '@deepseek-ai/schemastery'
import { Files, megabytes } from './files.ts'
import { guestPath } from './paths.ts'
import { SERVERS } from './pins.ts'
import { ENV_PREFIX } from './shared.ts'

export const name = 'bundsh-vm'

export const inject = ['commands', 'subprocess']

export interface Config {
  /** Load the files from here instead, each by its name in `pins.ts`. They must be the same files. */
  mirror: string
}

export const Config: z<Partial<Config>, Config> = z.object({ mirror: z.string().default('') })

const RUNNER = join(import.meta.dir, '../lib/vm-runner.js')
/** The first start installs the server, which took up to two minutes on a busy computer. */
const STARTUP_MS = 600_000
const USAGE = 'Usage: /vm [status | setup | update | remove]'

/** A server as its author wrote it, with paths of the VM. */
export interface VmServer {
  command: string
  args: string[]
  env: Record<string, string>
  /** Folders of this computer. The server can read them, and write only to those in `write`. It starts in `cwd`, which must be in one of them. */
  cwd: string
  read: string[]
  write: string[]
}

export interface BundshVm {
  /** Where a folder of this computer is in the VM. */
  path(folder: string): string
  wrap(server: VmServer): Promise<McpServerRegistration>
}

export function apply(ctx: Context, { mirror }: Config): void {
  const files = new Files(process.env.DSH_HOME ?? join(homedir(), '.dsh'), mirror)
  const closing = new AbortController()
  let setup: Promise<void> | undefined
  let withdraw: (() => void) | undefined
  ctx.effect(() => () => { closing.abort() }, 'bundsh-vm: setup')

  /**
   * The engine's own sandbox around our process, where there is one. It is for the case that a program gets out of the VM:
   * it then can write only where the runner may. Windows would not let it write to a second folder, so it has none there.
   */
  async function confined(argv: string[], writable: string[]): Promise<string[]> {
    const sandbox = process.platform === 'win32' ? undefined : ctx.get('sandbox')
    if (sandbox === undefined) return argv
    try {
      const [workspaceRoot = '', ...additionalWritableRoots] = writable.map(folder => realpathSync(folder))
      const [command = '', ...args] = (await sandbox.confine(argv, { mode: 'workspace-write', workspaceRoot, additionalWritableRoots })).argv
      const program = /[\\/]/u.test(command) ? command : await ctx.subprocess.resolveExecutable(command, { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' })
      return [program, ...args]
    } catch (error) {
      ctx.logger.info(`vm: runs without the engine's sandbox around it: ${String(error)}`)
      return argv
    }
  }

  // The engine acts as plain Bun here. Without these flags it would read settings of the folder that it starts in.
  const runner = (...args: string[]): string[] => [process.execPath, '--no-env-file', `--config=${devNull}`, RUNNER, ...args]

  const service: BundshVm = {
    path: guestPath,
    async wrap({ command, args, env, cwd, read, write }) {
      if (!files.ready()) throw new Error('the Linux VM is not set up. Type /vm')
      if (/^(?:docker|podman)$/u.test(command)) throw new Error(`${command} does not run in the Linux VM`)
      const bad = Object.keys(env).find(key => !/^[a-z_]\w*$/iu.test(key))
      if (bad !== undefined) throw new Error(`its variable ${JSON.stringify(bad)} has a name that Linux does not take`)
      for (const folder of [cwd, ...read, ...write]) guestPath(folder)
      const servers = join(files.root, SERVERS)
      mkdirSync(servers, { recursive: true, mode: 0o700 })
      const own = [files.root, process.execPath, RUNNER, cwd, ...read, ...write]
      // The engine fills in `${...}` in all of these.
      if (own.some(path => path.includes('${'))) throw new Error('a folder has "${" in its name, which is not supported')
      const argv = await confined(runner(
        'serve', '--root', files.root, '--cwd', cwd,
        ...read.flatMap(folder => ['--read', folder]), ...write.flatMap(folder => ['--write', folder]), ...Object.keys(env).flatMap(key => ['--env', key]),
        // Each in its own argument, because the engine puts the user's keys into them as they are.
        '--', command, ...args,
      ), [servers, ...write])
      return {
        transport: 'stdio', command: argv[0] as string, args: argv.slice(1), cwd: files.root, startupTimeoutMs: STARTUP_MS,
        env: { ...Object.fromEntries(Object.entries(env).map(([key, value]) => [ENV_PREFIX + key, value])), BUN_BE_BUN: '1' },
      }
    },
  }

  /** Another bundsh can set the VM up or remove it too. */
  const offer = (): void => {
    if (files.ready()) withdraw ??= ctx.provide('bundshVm' as never, service as never)
    else {
      withdraw?.()
      withdraw = undefined
    }
  }
  offer()

  async function prepare(signal: AbortSignal): Promise<void> {
    const handle = ctx.subprocess.spawn({
      argv: await confined(runner('prepare', '--root', files.root), [files.root]), cwd: files.root, signal, graceMs: 1_000,
      env: { BUN_BE_BUN: '1' }, stdio: { stdin: 'ignore', stdout: { maxBytes: 4_096 }, stderr: { maxBytes: 4_096 } },
    })
    const { exitCode } = await handle.done
    signal.throwIfAborted()
    if (exitCode !== 0) throw new Error(handle.collected.stderr?.readFrom(0).text.trim() || `exit code ${exitCode}`)
  }

  async function install(signal: AbortSignal): Promise<void> {
    if (!existsSync(RUNNER)) throw new Error(`${RUNNER} is missing. Install bundsh again.`)
    await files.download(signal)
    if (!files.ready()) await prepare(signal)
    files.tidy()
    offer()
  }

  function status(): string {
    if (setup) return 'The Linux VM is being set up.'
    offer()
    if (!files.ready()) return 'The Linux VM is not set up. /vm setup says what it downloads.'
    const servers = files.servers()
    return [
      'The Linux VM is ready. When a plugin or a project wants to run MCP servers, you can choose it for them.',
      ...servers.length === 0 ? [] : [`Installed in it:\n${servers.map(server => `- ${server.name}: ${server.megabytes} MB`).join('\n')}`, '/vm update installs them again, in their newest version, when they start the next time.'],
    ].join('\n')
  }

  function announce(): string {
    const missing = files.missing()
    if (missing.length === 0 && files.ready()) return status()
    return [
      `/vm setup yes downloads ${megabytes(missing.reduce((sum, { bytes }) => sum + bytes, 0))} MB and makes a disk of about 300 MB from it:`,
      ...missing.map(({ name, url, bytes }) => `- ${name}, ${bytes < 1e6 ? 'less than 1' : megabytes(bytes)} MB, from ${url}`),
      'GitHub sends its files from release-assets.githubusercontent.com. Each file is checked. Later, each server downloads its own packages in the VM, from npm, PyPI or a Git server, and Python from GitHub.',
      'The Linux kernel and Git in it are under the GPL-2.0. Their sources are at https://github.com/pithings/unkernel and https://snapshot.debian.org/package/git/.',
    ].join('\n')
  }

  ctx.effect(() => ctx.commands.register({
    name: 'vm',
    description: 'A Linux VM for the MCP servers of plugins and projects',
    input: { hint: 'status | setup | update | remove' },
    async handler({ rawInput, signal }): Promise<CommandResult> {
      const [action = 'status', answer] = rawInput.trim().split(/\s+/u).filter(word => word !== '')
      try {
        if (action === 'status') return { kind: 'success', text: status() }
        if (action === 'setup') {
          if (answer !== 'yes') return { kind: 'success', text: announce() }
          setup ??= install(AbortSignal.any([signal, closing.signal])).finally(() => { setup = undefined })
          await setup
          return { kind: 'success', text: status() }
        }
        if (action === 'update') {
          files.dropServers()
          return { kind: 'success', text: 'Each server is installed again when it starts the next time. Those that run go on until then.' }
        }
        if (action === 'remove') {
          if (setup) throw new Error('it is being set up')
          files.remove()
          offer()
          return { kind: 'success', text: 'The Linux VM is gone. Servers that may run only in it do not start again. Those that run now end with bundsh.' }
        }
        return { kind: 'error', text: USAGE }
      } catch (error) {
        return { kind: 'error', text: `Linux VM: ${error instanceof Error ? error.message : String(error)}` }
      }
    },
  }), 'bundsh-vm: command')
}
