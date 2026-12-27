/**
 * Build or update the dsh-bun engine in `upstream/dsh-bun`.
 *
 * `build` compiles the checked-out commit and stages it in `dist/engine`. `update` moves the submodule to the newest
 * commit of its branch; build, test and commit the new pointer afterwards. `pin` writes the newest finished release to
 * `upstream.json`, which is what `bundsh setup` and the npm packages use, and `pin --check` fails if it is not there yet.
 */
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Asset, writeAnchor } from '../packages/launcher/src/engine.ts'
import pinned from '../packages/launcher/upstream.json' with { type: 'json' }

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

interface Pin { repository: string; tag: string; platforms: Record<string, Asset & { desktop?: Asset }> }

/** The desktop window of a release, named after the target like the runtime archive. dsh-bun builds none for Linux on ARM. */
function windowAsset(platform: string, runtime: string): string | undefined {
  if (platform === 'linux-arm64') return undefined
  return runtime.replace(/^dsh-runtime-(.+)\.tar\.gz$/u, `dsh-desktop-$1${platform.startsWith('win32') ? '.exe' : ''}`)
}

export interface Release { tag_name: string; draft: boolean; published_at: string; assets: { name: string; digest: string | null }[] }

/** The pin for the newest privacy release that has every file for every platform. Others are still being uploaded. */
export function newestPin(releases: Release[]): Pin {
  const newestFirst = releases.filter(release => release.tag_name.endsWith('-privacy') && !release.draft)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
  for (const release of newestFirst) {
    const missing: string[] = []
    const find = (asset: string): Asset => {
      const digest = release.assets.find(({ name }) => name === asset)?.digest
      if (!digest) missing.push(asset)
      return { asset, sha256: digest?.replace(/^sha256:/u, '') ?? '' }
    }
    const platforms = Object.fromEntries(Object.entries(pinned.platforms).map(([platform, { asset }]) => {
      const window = windowAsset(platform, asset)
      return [platform, { ...find(asset), ...window ? { desktop: find(window) } : {} }]
    }))
    if (missing.length === 0) return { repository: pinned.repository, tag: release.tag_name, platforms }
    console.warn(`Skipped ${release.tag_name}: it lacks ${missing.join(', ')}`)
  }
  throw new Error(`${pinned.repository} has no finished privacy release`)
}

async function pin(check: boolean): Promise<void> {
  // The token only raises GitHub's rate limit, which the runners share.
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(`https://api.github.com/repos/${pinned.repository}/releases?per_page=50`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the releases of ${pinned.repository}`)
  const newest = newestPin(await response.json() as Release[])
  if (Bun.deepEquals(newest, pinned as Pin)) return console.log(`${pinned.tag} is the newest release of ${pinned.repository}`)
  if (check) throw new Error(`upstream.json has ${pinned.tag}, but the newest release of ${pinned.repository} is ${newest.tag}, or its files changed. Run: bun run engine:pin`)
  const inline = ({ asset, sha256 }: Asset): string => `"asset": ${JSON.stringify(asset)}, "sha256": ${JSON.stringify(sha256)}`
  const platforms = Object.entries(newest.platforms).map(([platform, { desktop, ...runtime }]) =>
    `    ${JSON.stringify(platform)}: { ${inline(runtime)}${desktop ? `,\n      "desktop": { ${inline(desktop)} }` : ''} }`)
  writeFileSync(join(root, 'packages/launcher/upstream.json'), `{\n  "repository": ${JSON.stringify(newest.repository)},\n  "tag": ${JSON.stringify(newest.tag)},\n  "platforms": {\n${platforms.join(',\n')}\n  }\n}\n`)
  console.log(`${pinned.tag}\n-> ${newest.tag}`)
}

if (import.meta.main) {
  const command = process.argv[2]
  if (command === 'build') await build()
  else if (command === 'update') update()
  else if (command === 'pin') await pin(process.argv[3] === '--check')
  else throw new Error('usage: bun scripts/engine.ts <build|update|pin [--check]>')
}
