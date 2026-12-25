/**
 * Build what the browser loads for `packages/ghostty`, with the engine's own build settings. Browsers cannot load
 * TypeScript, so unlike every other package this one ships the result, in `lib`. Run it after `engine:update` and after
 * any change to that package; tests/ghostty.test.ts fails when `lib` or the copied engine files are out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const from = join(upstream, 'packages/client/ui-sidebar-terminal/src/client')
const plugin = join(root, 'packages/ghostty')
const copies = join(plugin, 'src/engine')
const names = [
  'TerminalGuide.module.css', 'TerminalGuide.tsx', 'TerminalHandBack.tsx', 'TerminalTitle.module.css', 'TerminalTitle.tsx',
  'face.ts', 'locales.ts', 'terminal-ime.ts', 'terminal-theme.ts', 'terminal.module.css',
]

/** The parts of the built-in terminal that we use unchanged. gespenst has the types of xterm.js, which is not installed here. */
export function engineSources(): Record<string, string> {
  return Object.fromEntries([['LICENSE', join(upstream, 'LICENSE')], ...names.map(name => [name, join(from, name)])]
    .map(([name, file]) => [name, readFileSync(file as string, 'utf8').replace("from '@xterm/xterm'", "from '@gespenst/xterm'")]))
}

export function copiedSources(): Record<string, string> {
  return Object.fromEntries(readdirSync(copies).map(name => [name, readFileSync(join(copies, name), 'utf8')]))
}

/** Compile into `outDir`. */
export async function buildClient(outDir: string): Promise<void> {
  // Both come from the submodule, so they are there only after its `bun install`, which `engine:build` runs.
  const { clientBundle } = await import(join(upstream, 'packages/client/tsdown.client.ts'))
  const { build } = await import(Bun.resolveSync('tsdown', upstream))
  const config = clientBundle(plugin, [])({ env: {} }).at(-1)
  await build({
    ...config,
    config: false,
    cwd: plugin,
    outDir,
    logLevel: 'warn',
    // The map would hold the WASM a second time.
    sourcemap: false,
    // gespenst computes addresses for files that we embed. A script of the Web UI has no `import.meta`, and nothing can be
    // fetched from this address should one of them ever be used.
    define: { ...config.define, 'import.meta.url': '"file:///"', 'import.meta.resolve': 'undefined' },
    plugins: [...config.plugins, {
      name: 'bundsh-wasm',
      load: (id: string) => id.endsWith('.wasm') ? { code: `export default ${JSON.stringify(readFileSync(id).toString('base64'))}`, moduleType: 'js' } : null,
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
  const prefixes = ['src/client', 'src/engine'].flatMap(dir => readdirSync(join(plugin, dir))
    .filter(name => name.endsWith('.module.css'))
    .map((name) => {
      const filename = join(plugin, dir, name)
      const { exports } = transform({ filename, code: readFileSync(filename), cssModules: { pattern: '[hash]_[local]' } })
      const [local, { name: full }] = Object.entries(exports as Record<string, { name: string }>)[0]!
      return [full.slice(0, -local.length), `bundsh-${name.replace('.module.css', '')}_`] as const
    }))
  for (const name of readdirSync(outDir)) {
    const file = join(outDir, name)
    writeFileSync(file, prefixes.reduce((text, [from, to]) => text.replaceAll(from, to), readFileSync(file, 'utf8')))
  }
}

if (import.meta.main) {
  rmSync(copies, { recursive: true, force: true })
  mkdirSync(copies, { recursive: true })
  for (const [name, text] of Object.entries(engineSources())) writeFileSync(join(copies, name), text)
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  await buildClient(lib)
  for (const name of readdirSync(lib)) console.log(`packages/ghostty/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
