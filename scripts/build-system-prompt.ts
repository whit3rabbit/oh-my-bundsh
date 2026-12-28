/**
 * Build what the browser loads for `packages/system-prompt`, using the engine's
 * own client bundle settings. Browsers cannot load TypeScript, so unlike pure
 * host plugins this one commits `lib/client.js`. Run it after `engine:update`
 * or any change to `packages/system-prompt/src/client/`.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fixClassNames } from './class-names.ts'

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
  await fixClassNames(outDir, upstream, [join(plugin, 'src/client')], 'bundsh-system-prompt-')
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) {
    console.log(`packages/system-prompt/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
  }
}
