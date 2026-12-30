/** What a plugin uses that the user has to install, from `bundsh.programs` in its `package.json`. */
import { spawnSync } from 'node:child_process'

export interface Program { command: string; purpose: string; page: string }

/** Only looks for it. A Mac has `/usr/bin/git` also without Git, and starting that one would open an installer. */
function installed(command: string): boolean {
  const file = Bun.which(command)
  if (file === '/usr/bin/git' && process.platform === 'darwin') return spawnSync('/usr/bin/xcode-select', ['-p'], { stdio: 'ignore' }).status === 0
  return file !== null
}

/** Lines to print after a plugin was turned on. */
export function programLines(programs: readonly Program[], has = installed): string[] {
  if (programs.length === 0) return []
  const width = Math.max(...programs.map(({ command }) => command.length))
  return ['It uses programs that you install yourself:', ...programs.map(({ command, purpose, page }) =>
    `  ${command.padEnd(width)}  ${purpose}: ${has(command) ? 'found' : `not found, see ${page}`}`)]
}
