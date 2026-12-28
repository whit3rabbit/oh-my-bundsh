/**
 * Build what the browser loads for `packages/genui`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike most other packages this one ships the result in `lib`. Run it after `engine:update` and after
 * any change to `packages/genui/src/client` or to the files beside it that it imports; tests/genui.test.ts fails
 * when `lib` is out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const plugin = join(root, 'packages/genui')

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
  await fixClassNames(outDir)
}

/**
 * The engine's build derives the prefix of a CSS class from the absolute path of its file, so each checkout would build a
 * different `lib`. Name the prefix after the file instead.
 */
async function fixClassNames(outDir: string): Promise<void> {
  const { transform } = await import(Bun.resolveSync('lightningcss', join(upstream, 'packages/client')))
  const prefixes = readdirSync(join(plugin, 'src/client'))
    .filter(name => name.endsWith('.module.css'))
    .map((name) => {
      const filename = join(plugin, 'src/client', name)
      const { exports } = transform({ filename, code: readFileSync(filename), cssModules: { pattern: '[hash]_[local]' } })
      const [local, { name: full }] = Object.entries(exports as Record<string, { name: string }>)[0]!
      return [full.slice(0, -local.length), `bundsh-genui-${name.replace('.module.css', '')}_`] as const
    })
  for (const name of readdirSync(outDir)) {
    const file = join(outDir, name)
    writeFileSync(file, prefixes.reduce((text, [from, to]) => text.replaceAll(from, to), readFileSync(file, 'utf8')))
  }
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  mkdirSync(lib, { recursive: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) console.log(`packages/genui/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
