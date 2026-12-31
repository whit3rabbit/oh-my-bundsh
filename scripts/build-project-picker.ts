/**
 * Build what the browser loads for `packages/project-picker`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike most other packages this one ships the result in `lib`. Run it after `engine:update` and after
 * any change to `packages/project-picker/src/client` or to the files beside it that it imports; tests/project-picker.test.ts fails
 * when `lib` is out of date.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fixClassNames } from './class-names.ts'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const plugin = join(root, 'packages/project-picker')

/** Compile into `outDir`. */
export async function buildClient(outDir: string): Promise<void> {
  // Both come from the submodule, so they are there only after its `bun install`.
  const { clientBundle } = await import(join(upstream, 'packages/client/tsdown.client.ts'))
  const { build } = await import(Bun.resolveSync('tsdown', upstream))
  const config = clientBundle(plugin, [])({ env: {} }).at(-1)
  await build({
    ...config,
    config: false,
    cwd: plugin,
    outDir,
    logLevel: 'warn',
    sourcemap: false,
  })
  await fixClassNames(outDir, upstream, [join(plugin, 'src/client')], 'bundsh-project-picker-')
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  mkdirSync(lib, { recursive: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) console.log(`packages/project-picker/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
