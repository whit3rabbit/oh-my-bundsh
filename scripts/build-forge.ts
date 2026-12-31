/**
 * Build what the browser loads for `packages/forge`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike most other packages this one ships the result in `lib`. Run it after `engine:update` and after
 * any change to `packages/forge/src/client` or to the files beside it that it imports; tests/forge.test.ts fails
 * when `lib` is out of date.
 */
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fixClassNames } from './class-names.ts'

const root = resolve(import.meta.dir, '..')
const plugin = join(root, 'packages/forge')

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

/** Compile into `outDir`. */
export async function buildClient(outDir: string): Promise<void> {
  const upstream = resolveUpstream()
  // Both come from the submodule, so they are there only after its `bun install`.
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
  await fixClassNames(outDir, upstream, [join(plugin, 'src/client')], 'bundsh-forge-')
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  mkdirSync(lib, { recursive: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) console.log(`packages/forge/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
