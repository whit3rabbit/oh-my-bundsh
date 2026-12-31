/**
 * Build or update the dsh-bun engine in `upstream/dsh-bun`.
 *
 * `build` compiles the checked-out commit and stages it in `dist/engine`. `update` moves the submodule to the newest
 * commit of its branch; build, test and commit the new pointer afterwards. `pin` writes the newest finished release to
 * `upstream.json`, which is what `bundsh setup` and the npm packages use, and `pin --check` fails if it is not there yet,
 * or if the submodule, with which the tests run, is at another commit than that release.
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

/** The commit of the submodule in what `git ls-tree` prints. The checkout itself can be empty, or somewhere else. */
export function submoduleCommit(tree: string): string {
  const commit = /^160000 commit ([0-9a-f]{40,64})\t/mu.exec(tree)?.[1]
  if (!commit) throw new Error('This commit has no submodule upstream/dsh-bun')
  return commit
}

/** Why the engine that the tests build is not the one that users get, or undefined if it is. */
export function engineMismatch(tag: string, shipped: string, tested: string): string | undefined {
  if (shipped === tested) return undefined
  return `The tests run with another engine than users get:
  upstream/dsh-bun is at ${tested}
  ${tag} is ${shipped}
If the release is the right one, move the submodule, then build, test and commit it:
  git -C upstream/dsh-bun fetch --depth 1 origin ${shipped} && git -C upstream/dsh-bun checkout --detach ${shipped}
If the submodule is, release that commit in ${pinned.repository} first, then run: bun run engine:pin`
}

async function github<T>(path: string): Promise<T> {
  // The token only raises GitHub's rate limit, which the runners share.
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(`https://api.github.com/repos/${pinned.repository}/${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path} of ${pinned.repository}`)
  return await response.json() as T
}

async function checkPin(newest: Pin): Promise<void> {
  const problems: string[] = []
  if (!Bun.deepEquals(newest, pinned as Pin)) problems.push(`upstream.json has ${pinned.tag}, but the newest release of ${pinned.repository} is ${newest.tag}, or its files changed. Run: bun run engine:pin`)
  const tree = Bun.spawnSync(['git', 'ls-tree', 'HEAD', 'upstream/dsh-bun'], { cwd: root, stderr: 'inherit' })
  // GitHub follows an annotated tag to its commit here. The address of the tag itself would give the tag's own hash.
  const { sha } = await github<{ sha: string }>(`commits/refs/tags/${pinned.tag}`)
  const mismatch = engineMismatch(pinned.tag, sha, submoduleCommit(tree.stdout.toString()))
  if (mismatch) problems.push(mismatch)
  // Together, because a new pin usually needs a new submodule too.
  if (problems.length > 0) throw new Error(problems.join('\n\n'))
  console.log(`${pinned.tag} is the newest release of ${pinned.repository}, and upstream/dsh-bun is at its commit ${sha}`)
}

async function pin(check: boolean): Promise<void> {
  const newest = newestPin(await github<Release[]>('releases?per_page=50'))
  if (check) return checkPin(newest)
  if (Bun.deepEquals(newest, pinned as Pin)) return console.log(`${pinned.tag} is the newest release of ${pinned.repository}`)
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
