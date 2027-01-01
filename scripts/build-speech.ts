/**
 * Build what the browser loads for `packages/speech`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike most other packages this one ships the result in `lib`. Run it after `engine:update` and after
 * any change to `packages/speech/src/client` or to the files beside it that it imports; tests/speech-page.test.ts fails
 * when `lib` is out of date.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fixClassNames } from './class-names.ts'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const plugin = join(root, 'packages/speech')

/** The worker as one script without imports. It becomes text inside the client, because a plugin can serve no second script. */
export async function workerCode(): Promise<string> {
  const { Rolldown } = await import(Bun.resolveSync('tsdown', upstream))
  const bundle = await Rolldown.rolldown({ input: join(plugin, 'src/client/worker.ts'), cwd: plugin, platform: 'browser', logLevel: 'warn' })
  const { output } = await bundle.generate({ format: 'iife', minify: false, sourcemap: false })
  await bundle.close()
  if (output.length !== 1) throw new Error('The worker must be a single file.')
  return output[0].code
}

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
    plugins: [...config.plugins, {
      name: 'bundsh-worker',
      resolveId: { order: 'pre', handler: (id: string) => id === 'bundsh:worker' ? '\0bundsh-worker' : null },
      load: async (id: string) => id === '\0bundsh-worker' ? { code: `export default ${JSON.stringify(await workerCode())}`, moduleType: 'js' } : null,
    }],
  })
  await fixClassNames(outDir, upstream, [join(plugin, 'src/client')], 'bundsh-speech-')
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  mkdirSync(lib, { recursive: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) console.log(`packages/speech/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
