#!/usr/bin/env -S bun --no-env-file --config=/dev/null
// Those flags matter: Bun otherwise loads .env and bunfig.toml from the current directory, so starting
// bundsh inside an untrusted repository would run that repository's code.
import { bundshHome, findEngine, hasOtherEngine, installedEngine, installEngine, releaseUrl } from './engine.ts'
import { listPlugins, setPlugin } from './plugins.ts'
import { hasOwnPlugins, PROFILE, prepareProfile } from './profile.ts'

const HELP = `Usage:
  bundsh setup                    download and verify the pinned dsh-bun engine
  bundsh [args...]                start the agent's Web UI (bundsh --help lists its options)
  bundsh plugin list              show the plugins that ship with bundsh
  bundsh plugin enable <name>     turn one of them on
  bundsh plugin disable <name>    turn one of them off
  bundsh plugin <args>            manage your own plugins, for example: bundsh plugin add <package>
  bundsh help                     show this text

Environment:
  BUNDSH_HOME      state directory (default ~/.bundsh)
  BUNDSH_DSH_BIN   use this dsh-bun executable instead of the pinned one
`

/** Install the pinned engine. Safe to repeat: it downloads nothing when that release is there. */
async function setup(home: string): Promise<void> {
  const installed = installedEngine(home)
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

async function start(engine: string, home: string, args: string[]): Promise<number> {
  const child = Bun.spawn([engine, ...args], {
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
  return 0
}

async function main(args: string[]): Promise<number> {
  const home = bundshHome()
  if (args[0] === 'help') {
    process.stdout.write(HELP)
    return 0
  }
  if (args[0] === 'setup') {
    await setup(home)
    return 0
  }
  const engine = findEngine(home)
  if (!engine) {
    console.error(hasOtherEngine(home) ? 'This bundsh needs a newer engine. Run: bundsh setup' : 'The dsh-bun engine is not installed. Run: bundsh setup')
    return 1
  }
  prepareProfile(home)
  if (args[0] !== 'plugin') return start(engine, home, ['--profile', PROFILE, ...args])
  return await plugin(engine, home, args.slice(1)) ?? start(engine, home, ['plugin', '--profile', PROFILE, ...args.slice(1)])
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error(`bundsh: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
