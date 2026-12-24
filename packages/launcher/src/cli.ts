#!/usr/bin/env -S bun --no-env-file --config=/dev/null
// Those flags matter: Bun otherwise loads .env and bunfig.toml from the current directory, so starting
// bundsh inside an untrusted repository would run that repository's code.
import { bundshHome, findEngine, installEngine, releaseUrl } from './engine.ts'
import { PROFILE, prepareProfile } from './profile.ts'

const HELP = `Usage:
  bundsh setup            download and verify the pinned dsh-bun engine
  bundsh [args...]        start the agent's Web UI (bundsh --help lists its options)
  bundsh plugin <args>    manage your own plugins, for example: bundsh plugin add <package>
  bundsh help             show this text

Environment:
  BUNDSH_HOME      state directory (default ~/.bundsh)
  BUNDSH_DSH_BIN   use this dsh-bun executable instead of the pinned one
`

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

async function main(args: string[]): Promise<number> {
  const home = bundshHome()
  if (args[0] === 'help') {
    process.stdout.write(HELP)
    return 0
  }
  if (args[0] === 'setup') {
    console.error(`Downloading from ${releaseUrl} (about 300 MB)`)
    console.error(`Installed ${await installEngine(home)}`)
    return 0
  }
  const engine = findEngine(home)
  if (!engine) {
    console.error('The dsh-bun engine is not installed. Run: bundsh setup')
    return 1
  }
  prepareProfile(home)
  return args[0] === 'plugin'
    ? start(engine, home, ['plugin', '--profile', PROFILE, ...args.slice(1)])
    : start(engine, home, ['--profile', PROFILE, ...args])
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error(`bundsh: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
