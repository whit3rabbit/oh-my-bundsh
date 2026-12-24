/**
 * Build or update the dsh-bun engine in `upstream/dsh-bun`.
 *
 * `build` compiles the checked-out commit and stages it in `dist/engine`. `update` moves the submodule to the newest
 * commit of its branch; build, test and commit the new pointer afterwards.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writeAnchor } from '../packages/launcher/src/engine.ts'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const branch = 'privacy'

function run(command: string[], cwd = upstream, env: Record<string, string> = {}): void {
  const { exitCode } = Bun.spawnSync(command, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] })
  if (exitCode !== 0) throw new Error(`${command.join(' ')} exited with ${exitCode}`)
}

function commit(): string {
  return Bun.spawnSync(['git', 'log', '-1', '--format=%h %s'], { cwd: upstream }).stdout.toString().trim()
}

function checkout(): void {
  if (!existsSync(join(upstream, 'package.json'))) run(['git', 'submodule', 'update', '--init', '--depth', '1', 'upstream/dsh-bun'], root)
}

async function build(): Promise<void> {
  checkout()
  // CI=true skips the postinstall that sets up Git hooks and edits Git configuration.
  run([process.execPath, 'install', '--frozen-lockfile'], upstream, { CI: 'true' })
  rmSync(join(upstream, 'dist'), { recursive: true, force: true })
  run([process.execPath, 'run', 'build:binary'])
  const { copyTargetRipgrep } = await import(join(upstream, 'scripts/target-ripgrep.ts')) as { copyTargetRipgrep: (root: string, triple: string, to: string[]) => void }
  const [exe, os] = process.platform === 'win32' ? ['.exe', 'pc-windows-msvc'] : ['', process.platform === 'darwin' ? 'apple-darwin' : 'unknown-linux-gnu']
  copyTargetRipgrep(upstream, `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-${os}`, [join(upstream, 'dist', `rg${exe}`)])
  writeAnchor(join(upstream, 'dist'))
  // Moved, not copied: the native modules take several hundred megabytes.
  const engine = join(root, 'dist/engine')
  mkdirSync(join(root, 'dist'), { recursive: true })
  rmSync(engine, { recursive: true, force: true })
  renameSync(join(upstream, 'dist'), engine)
  console.log(`Built ${engine} from ${commit()}`)
}

function update(): void {
  checkout()
  const before = commit()
  // `git submodule update --remote` fails in a shallow clone, which knows only the default branch.
  run(['git', 'fetch', '--depth', '1', 'origin', branch])
  run(['git', 'checkout', '--detach', '--quiet', 'FETCH_HEAD'])
  const after = commit()
  console.log(before === after ? `Already at ${after}` : `${before}\n-> ${after}\nNow run engine:build and the tests, then commit upstream/dsh-bun.`)
}

const command = process.argv[2]
if (command === 'build') await build()
else if (command === 'update') update()
else throw new Error('usage: bun scripts/engine.ts <build|update>')
