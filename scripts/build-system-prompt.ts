/**
 * Build what the browser loads for `packages/system-prompt`, using the engine's
 * own client bundle settings. Browsers cannot load TypeScript, so unlike pure
 * host plugins this one commits `lib/client.js`. Run it after `engine:update`
 * or any change to `packages/system-prompt/src/client/`.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const plugin = join(root, 'packages/system-prompt')

/** Resolve `upstream/dsh-bun`, falling back to the main checkout in a linked git worktree. */
function resolveUpstream(): string {
  const local = join(root, 'upstream/dsh-bun')
  if (existsSync(join(local, 'packages/client/tsdown.client.ts'))) return local

  const proc = Bun.spawnSync(['git', 'rev-parse', '--git-common-dir'], { cwd: root })
  if (proc.exitCode === 0) {
    const commonDir = new TextDecoder().decode(proc.stdout).trim()
    const shared = join(dirname(resolve(root, commonDir)), 'upstream/dsh-bun')
    if (existsSync(join(shared, 'packages/client/tsdown.client.ts'))) return shared
  }
  return local
}

/** Compile the browser bundle into `outDir`. */
export async function buildClient(outDir: string): Promise<void> {
  const upstream = resolveUpstream()
  const { clientBundle } = await import(join(upstream, 'packages/client/tsdown.client.ts'))
  const { build } = await import(Bun.resolveSync('tsdown', upstream))
  const config = clientBundle(plugin, [])({ env: {} }).at(-1)
  const useUpstreamTsconfig = upstream !== join(root, 'upstream/dsh-bun')
  await build({
    ...config,
    config: false,
    cwd: plugin,
    outDir,
    logLevel: 'warn',
    sourcemap: false,
    ...(useUpstreamTsconfig ? { tsconfig: join(upstream, 'tsconfig.base.client.json') } : {}),
  })
  await fixClassNames(outDir, upstream)
}

/**
 * Replace absolute-path CSS module hashes with deterministic file-name prefixes
 * so every checkout produces the same `lib/client.js`.
 */
async function fixClassNames(outDir: string, upstream: string): Promise<void> {
  const { transform } = await import(Bun.resolveSync('lightningcss', join(upstream, 'packages/client')))
  const clientDir = join(plugin, 'src/client')
  const prefixes: [string, string][] = readdirSync(clientDir)
    .filter(name => name.endsWith('.module.css'))
    .flatMap((name) => {
      const filename = join(clientDir, name)
      const { exports } = transform({ filename, code: readFileSync(filename), cssModules: { pattern: '[hash]_[local]' } })
      const first = Object.entries(exports as Record<string, { name: string }>)[0]
      if (!first) return []
      const [local, { name: full }] = first
      return [[full.slice(0, -local.length), `bundsh-system-prompt-${name.replace('.module.css', '')}_`]]
    })

  for (const name of readdirSync(outDir)) {
    const file = join(outDir, name)
    let text = readFileSync(file, 'utf8')
    for (const [from, to] of prefixes) text = text.replaceAll(from, to)
    writeFileSync(file, text)
  }
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) {
    console.log(`packages/system-prompt/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
  }
}
