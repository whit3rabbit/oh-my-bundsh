#!/usr/bin/env -S bun --no-env-file --config=/dev/null
// Those flags matter: Bun otherwise loads .env and bunfig.toml from the current directory, so starting
// bundsh inside an untrusted repository would run that repository's code.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import manifest from '../package.json' with { type: 'json' }
import upstream from '../upstream.json' with { type: 'json' }
import { checkLibraries, findDesktop, hasIcon, installIcon, removeIcon, writeLaunchFile } from './desktop.ts'
import { bundshHome, findEngine, hasOtherEngine, installedEngine, installEngine, packagedEngine, releaseUrl } from './engine.ts'
import { removeCommand, updateCommand } from './installation.ts'
import { forgetMerged, listPlugins, pluginHint, programsOf, setPlugin } from './plugins.ts'
import { hasOwnPlugins, PROFILE, prepareProfile } from './profile.ts'
import { purge, purgeable, removeInstallation } from './uninstall.ts'

// bin/bundsh.cjs sets it to run this file. Inherited, it would start the engine as Bun instead of as the agent.
delete process.env.BUN_BE_BUN

const HELP = `Usage:
  bundsh setup                    download the engine, only needed in a clone: npm installs it with bundsh
  bundsh [args...]                start the agent's Web UI (bundsh --help lists its options)
  bundsh desktop [args...]        the same in a window of its own instead of the browser
  bundsh desktop --install        add an icon that opens the window: in ~/Applications, the Start menu or the app menu
  bundsh plugin list              show the plugins that ship with bundsh
  bundsh plugin enable <name>     turn one of them on
  bundsh plugin disable <name>    turn one of them off
  bundsh plugin <args>            manage your own plugins, for example: bundsh plugin add <package>
  bundsh uninstall [--purge]      remove what bundsh wrote to this computer. Keeps your sessions, settings and
                                  keys, unless you add --purge
  bundsh version                  show the version of bundsh and of its engine, for a bug report. Also --version
  bundsh help                     show this text

Environment:
  BUNDSH_HOME         state directory (default ~/.bundsh)
  BUNDSH_DSH_BIN      use this dsh-bun executable instead of the pinned one
  BUNDSH_DESKTOP_BIN  use this window for bundsh desktop
`

/** Install the pinned engine. Safe to repeat: it downloads nothing when that release is there. */
async function setup(home: string): Promise<void> {
  const installed = packagedEngine() ?? installedEngine(home)
  if (installed) {
    console.error(`Already installed: ${installed}`)
    return
  }
  console.error(`Downloading ${releaseUrl}`)
  // Ctrl+C, also when pressed twice, would otherwise end this process before it deletes the partial download.
  const stop = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stop.abort(new Error('setup was stopped')) })
  let shown = ''
  const engine = await installEngine(home, {
    signal: stop.signal,
    onProgress: (received, total) => {
      if (!process.stderr.isTTY) return
      const text = `${Math.floor(received / 1e6)}${total ? ` of ${Math.ceil(total / 1e6)}` : ''} MB`
      if (text !== shown) process.stderr.write(`\r${shown = text}`)
    },
  }).finally(() => { if (shown) process.stderr.write('\n') })
  console.error(`Installed ${engine}`)
}

/** Start the engine, or the window that starts this launcher again. */
async function start(program: string, home: string, args: string[]): Promise<number> {
  const child = Bun.spawn([program, ...args], {
    stdio: ['inherit', 'inherit', 'inherit'],
    env: { ...process.env, DSH_HOME: home },
  })
  // Ctrl+C already reaches the child through the terminal. Stay alive until it has shut down.
  process.on('SIGINT', () => {})
  for (const signal of ['SIGTERM', 'SIGHUP'] as const) process.on(signal, () => { child.kill(signal) })
  // Bun reports a child killed by a signal as 128 plus the signal number.
  return child.exited
}

/** The plugin commands for what ships with bundsh. Undefined means the engine handles the command. */
async function plugin(engine: string, home: string, [command, name, ...rest]: string[]): Promise<number | undefined> {
  if (command === 'list' && name === undefined) {
    const plugins = await listPlugins(engine, home)
    const width = Math.max(...plugins.map(({ short }) => short.length))
    for (const { short, on, description } of plugins) console.log(`${on ? 'on ' : 'off'}  ${short.padEnd(width)}  ${description}`)
    // Plugins the user added follow, listed by the engine's package manager. It fails when there are none.
    return hasOwnPlugins(home) ? undefined : 0
  }
  if (command !== 'enable' && command !== 'disable') return undefined
  if (name === undefined || rest.length > 0) throw new Error(`usage: bundsh plugin ${command} <name>`)
  const changed = await setPlugin(engine, home, name, command === 'enable')
  const state = command === 'enable' ? 'on' : 'off'
  // Under Bun the engine does not reload its configuration while it runs.
  console.log(changed ? `${name} is now ${state}. Restart bundsh if it is running.` : `${name} is already ${state}`)
  if (command === 'enable') for (const line of programsOf(name)) console.log(line)
  return 0
}

async function desktop(home: string, args: string[]): Promise<number> {
  const window = findDesktop()
  checkLibraries(window)
  if (args[0] === '--install') {
    if (args.length > 1) throw new Error('usage: bundsh desktop --install')
    console.log(`Created ${installIcon(home, window)}`)
    return 0
  }
  // An update of Node or bundsh can move every path that the icon holds.
  if (hasIcon(home)) installIcon(home, window)
  return start(window, home, ['--launch', writeLaunchFile(home), ...args])
}

/** What stays behind, because it is not in our directory. */
const LEFT_BEHIND: Partial<Record<NodeJS.Platform, string>> = {
  darwin: `If you used Computer Use, macOS keeps its permissions. Remove them in System Settings > Privacy & Security.
If you used "bundsh desktop", its web view keeps a cache and cookies in the WebKit, Caches and HTTPStorages folders of ~/Library, under io.github.whit3rabbit.bundsh.`,
  linux: 'If you used "bundsh desktop", its web view keeps a cache and cookies in ~/.local/share/ai.deepseek.harness.bun, which the dsh-bun app uses too.',
  win32: `The sandbox leaves its permission entries on the folders that bundsh worked in.
If you used "bundsh desktop", its web view keeps a cache and cookies in %LOCALAPPDATA%\\ai.deepseek.harness.bun, which the dsh-bun app uses too.`,
}

function uninstall(home: string, options: string[]): void {
  const unknown = options.find(option => !['--purge', '--yes'].includes(option))
  if (unknown !== undefined) throw new Error('usage: bundsh uninstall [--purge [--yes]]')
  if (options.includes('--purge')) {
    const entries = purgeable(home)
    if (entries.length > 0) {
      console.error(`This deletes ${home} for good, with your sessions, settings, API keys and own skills:\n  ${entries.join('\n  ')}\nQuit bundsh first if it is running.`)
      if (!options.includes('--yes')) {
        if (!process.stdin.isTTY) throw new Error('add --yes to confirm. Nothing was deleted')
        if (prompt('Type "delete" to confirm:') !== 'delete') throw new Error('nothing was deleted')
      }
      purge(home)
    }
    // Also when the directory is gone already.
    removeIcon(home)
    console.error(`Deleted ${home}`)
  } else {
    const kept = removeInstallation(home)
    if (kept !== undefined) console.error(`${kept} is a link or a file that bundsh did not make, so it was left alone, with any engine that it points to. Delete it yourself if you want to.`)
    if (existsSync(home)) console.error(`Your sessions, settings and keys are still in ${home}. To delete them too: bundsh uninstall --purge`)
  }
  const left = LEFT_BEHIND[process.platform]
  if (left) console.error(left)
  // Not done here: this program runs from that package, and Windows does not delete a program that runs.
  if (packagedEngine()) console.error(`To remove the program: ${removeCommand()}`)
}

/** What to name in a bug report. It starts nothing, so it also works when the engine is missing or broken. */
function versionText(): string {
  const override = process.env.BUNDSH_DSH_BIN?.trim()
  return `bundsh ${manifest.version}\nengine ${override ? `${resolve(override)}, from BUNDSH_DSH_BIN instead of ${upstream.tag}` : upstream.tag}\n`
}

async function main(args: string[]): Promise<number> {
  if (['--version', '-V', 'version'].includes(args[0] ?? '')) {
    process.stdout.write(versionText())
    return 0
  }
  const home = bundshHome()
  if (args[0] === 'help' || args[0] === 'desktop' && ['--help', '-h'].includes(args[1] ?? '')) {
    process.stdout.write(HELP)
    return 0
  }
  if (args[0] === 'setup') {
    await setup(home)
    return 0
  }
  if (args[0] === 'uninstall') {
    uninstall(home, args.slice(1))
    return 0
  }
  // An error, so that a script does not take the answer for an update.
  if (args[0] === 'update') throw new Error(`this command updates nothing itself. Quit bundsh if it is running, then run:\n${updateCommand(packagedEngine() !== undefined)}`)
  // The Web UI takes options only, and would complain about a number of arguments. An option can have a value, so only the first counts.
  if (args[0] !== undefined && !args[0].startsWith('-') && !['desktop', 'plugin'].includes(args[0])) throw new Error(`unknown command "${args[0]}". Run: bundsh help`)
  const engine = findEngine(home)
  if (!engine) {
    console.error(hasOtherEngine(home) ? 'This bundsh needs a newer engine. Run: bundsh setup' : 'The dsh-bun engine is not installed. Run: bundsh setup')
    return 1
  }
  if (args[0] === 'desktop') return desktop(home, args.slice(1))
  const isNew = prepareProfile(home)
  forgetMerged(home)
  if (isNew && args[0] !== 'plugin') console.error(pluginHint())
  if (args[0] !== 'plugin') return start(engine, home, ['--profile', PROFILE, ...args])
  return await plugin(engine, home, args.slice(1)) ?? start(engine, home, ['plugin', '--profile', PROFILE, ...args.slice(1)])
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error(`bundsh: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
