/**
 * Make the Mac app that Homebrew installs: the window, with the engine, the launcher and every plugin inside, so that it
 * needs neither Node nor npm. It holds what npm installs, so both ways give the same files.
 *
 * Usage: `bun scripts/pack-cask.ts <darwin-arm64|darwin-x64> [version]`, on a Mac. Without a version it takes the
 * packages that `pack-npm.ts` left in `dist/npm`. The zip file is written to `dist/cask`.
 */
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const out = join(root, 'dist/cask')
export const APP = 'Oh My BunDSH.app'

function run(command: string[]): void {
  const { exitCode, stderr } = Bun.spawnSync(command, { cwd: out, stdout: 'inherit', stderr: 'pipe' })
  if (exitCode !== 0) throw new Error(`${command.join(' ')} exited with ${exitCode}\n${stderr.toString()}`)
}

/** The `bundsh` command, which Homebrew links to. It does in shell what `bin/bundsh.cjs` does in Node. */
function commandText(platform: string): string {
  return `#!/bin/sh
self=$0
while [ -L "$self" ]; do
  link=$(readlink "$self")
  case $link in
    /*) self=$link ;;
    *) self=$(dirname "$self")/$link ;;
  esac
done
modules=$(cd "$(dirname "$self")/../node_modules" && pwd -P) || exit 1
# Bun would otherwise load .env and bunfig.toml from the current directory, which may be an untrusted repository.
BUN_BE_BUN=1 exec "$modules/@bundsh/engine-${platform}/engine/dsh" --no-env-file "--config=$modules/bundsh/bin/bunfig.toml" "$modules/bundsh/src/cli.ts" "$@"
`
}

/**
 * What the window starts when somebody opens the app. The file cannot name the app's own path, because Homebrew's
 * --appdir can put it anywhere, so the command asks for the path of the window, which is its parent process. An app gets
 * a short PATH from the system, on which the agent would find none of Homebrew's programs.
 */
const LAUNCH = {
  command: ['/bin/sh', '-c', 'window=$(/bin/ps -ww -o comm= -p "$PPID"); PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"; export PATH; exec "${window%/MacOS/*}/Resources/bin/bundsh" "$@"', 'bundsh'],
  title: 'Oh My BunDSH',
}

/** Turn a folder with npm's `node_modules` into the app. Returns the app's path. */
export function layOutApp(dir: string, platform: string): string {
  const modules = join(dir, 'node_modules')
  const window = join(modules, `@bundsh/desktop-${platform}`, APP)
  // npm says nothing when it leaves out an optional package.
  for (const needed of [window, join(modules, `@bundsh/engine-${platform}/engine/dsh`), join(modules, 'bundsh/src/cli.ts')]) {
    if (!existsSync(needed)) throw new Error(`npm did not install ${needed}`)
  }
  // Versions up to 0.0.8 have none.
  if (readFileSync(join(modules, 'bundsh/package.json'), 'utf8').includes('"@bundsh/speech-models"') && !existsSync(join(modules, '@bundsh/speech-models/package.json'))) throw new Error('npm did not install the speech models')
  const app = join(dir, APP)
  const resources = join(app, 'Contents/Resources')
  // A copy: `bundsh desktop` looks for the window in its package.
  cpSync(window, app, { recursive: true })
  for (const extra of ['.bin', '.package-lock.json']) rmSync(join(modules, extra), { recursive: true, force: true })
  renameSync(modules, join(resources, 'node_modules'))
  mkdirSync(join(resources, 'bin'))
  writeFileSync(join(resources, 'bin/bundsh'), commandText(platform))
  chmodSync(join(resources, 'bin/bundsh'), 0o755)
  writeFileSync(join(resources, 'launch.json'), `${JSON.stringify(LAUNCH, undefined, 2)}\n`)
  return app
}

if (import.meta.main) {
  const [platform = '', wanted] = process.argv.slice(2)
  if (!/^darwin-(?:arm64|x64)$/u.test(platform) || wanted && !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(wanted)) throw new Error('usage: bun scripts/pack-cask.ts <darwin-arm64|darwin-x64> [version]')
  const arch = platform.slice('darwin-'.length)
  const stage = join(out, `stage-${arch}`)
  rmSync(stage, { recursive: true, force: true })
  mkdirSync(stage, { recursive: true })

  let version = wanted
  let specs = [`bundsh@${wanted}`]
  if (!version) {
    const npm = join(root, 'dist/npm')
    const packages = (JSON.parse(readFileSync(join(npm, 'packages.json'), 'utf8')) as { name: string; version: string; file: string }[])
      .filter(({ name }) => ['bundsh', `@bundsh/engine-${platform}`, `@bundsh/desktop-${platform}`, '@bundsh/speech-models'].includes(name))
    version = packages.find(({ name }) => name === 'bundsh')?.version
    specs = packages.map(({ file }) => join(npm, file))
  }
  run(['npm', 'install', '--prefix', stage, '--os', 'darwin', '--cpu', arch, '--ignore-scripts', '--no-save', '--no-package-lock', '--no-audit', '--no-fund', ...specs])
  const app = layOutApp(stage, platform)
  // Not a developer's signature, which macOS would trust. It only covers the files that were added to the app: without
  // it, macOS calls a downloaded app damaged and offers no way to open it.
  run(['codesign', '--force', '--sign', '-', app])
  run(['codesign', '--verify', '--strict', app])
  const file = join(out, `bundsh-${version}-macos-${arch}.zip`)
  rmSync(file, { force: true })
  run(['ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app, file])
  console.log(file)
}
