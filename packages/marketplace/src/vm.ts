/** The Linux VM of the plugin `vm`, as another place for local MCP servers to run. Hooks never run there. */
import { realpathSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager'
import type { Plugin } from './plugin.ts'

/** Provided by `@bundsh/vm` while a server could start in it. */
export interface BundshVm {
  path(folder: string): string
  wrap(server: { command: string; args: string[]; env: Record<string, string>; cwd: string; read: string[]; write: string[] }): Promise<McpServerRegistration>
}

export const vmOf = (ctx: Context): BundshVm | undefined => (ctx.get as (name: string) => unknown)('bundshVm') as BundshVm | undefined

/** Whether the user can choose the VM for this plugin or project now. */
export const offersVm = (ctx: Context, { servers }: Plugin): boolean => vmOf(ctx) !== undefined && Object.values(servers).some(({ command }) => command !== undefined)

/** With its local servers in the VM. Its hooks would run outside, and could run what a server wrote into the plugin's data folder. */
export const inVm = (plugin: Plugin): Plugin => ({ ...plugin, vm: true, hooks: [] })

/** The same path that the VM mounts, so without links. */
export const real = (folder: string): string => { try { return realpathSync(folder) } catch { return folder } }

/** A program that the user installed on this computer is not there, and may be for another system. */
export function checkProgram(program: string, root: string): void {
  if (isAbsolute(program) && !/^\/(?:usr\/)?bin\//u.test(program) && !program.startsWith(`${root}/`)) throw new Error(`${program} is not in the Linux VM. There it must be a file of the plugin or project, or a name such as npx or uvx`)
}
