/**
 * Build what the browser loads for `packages/session-info`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike most other packages this one ships the result in `lib`. Run it after `engine:update` and after
 * any change to `packages/session-info/src/client` or to the files beside it that it imports; tests/session-info.test.ts
 * fails when `lib` is out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const plugin = join(root, 'packages/session-info')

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
      return [full.slice(0, -local.length), `bundsh-session-info-${name.replace('.module.css', '')}_`] as const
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
  for (const name of readdirSync(lib)) console.log(`packages/session-info/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
