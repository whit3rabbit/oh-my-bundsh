/**
 * Build what the browser loads for `packages/sidebar`. Browsers cannot load TypeScript, so this package ships the result,
 * in `lib`. Run it after any change to `packages/sidebar/src`; tests/sidebar.test.ts fails when `lib` is out of date.
 *
 * Adapted from tsdown.config.ts and scripts/build-mermaid-frame-asset.mjs of DSH-better-sidebar (MIT, see
 * packages/sidebar/LICENSE). The build tools are the engine's, from the submodule.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { CHUNK_NAMES } from '../packages/sidebar/src/host/bundle-route.ts'

const root = resolve(import.meta.dir, '..')
const upstream = join(root, 'upstream/dsh-bun')
const plugin = join(root, 'packages/sidebar')
const id = '@bundsh/sidebar'
const require = createRequire(join(plugin, 'package.json'))

/** What the Web UI shares with every plugin. All else goes into our files. */
const externals = [
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'cordis',
  '@deepseek-ai/dsh-client-ui-slots/client', '@deepseek-ai/dsh-client-ui-primitives/client',
]
/** Engine packages without state of their own, which may be copied into a bundle. The engine's build has the same list. */
const inline = /^@deepseek-ai\/dsh-(host-apiproxy|session|llm|tools|brand)(\/|$)/
const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]))

const folder = (name: string, from = require): string => dirname(from.resolve(`${name}/package.json`))
const mermaidRequire = createRequire(join(folder('mermaid'), 'package.json'))
const alias = {
  // The entry that `require` selects cannot be tree-shaken, which adds 6 MB of icons.
  'react-icons/si': join(folder('react-icons'), 'si/index.mjs'),
  'react-icons/vsc': join(folder('react-icons'), 'vsc/index.mjs'),
}
const mermaidAlias = {
  // Mermaid asks for an older KaTeX with known vulnerabilities. Upstream overrides it as well.
  'katex': join(folder('katex'), 'dist/katex.mjs'),
  // The entry for Node imports `node:crypto`.
  'uuid': join(folder('uuid', mermaidRequire), 'dist/index.js'),
}

const boundary = {
  name: 'bundsh-boundary',
  resolveId(source: string) {
    if (builtins.has(source)) throw new Error(`${source} cannot run in a browser`)
    if (source.startsWith('@deepseek-ai/') && !externals.includes(source) && !inline.test(source))
      throw new Error(`${source} would become a second copy of an engine package. Use its service instead`)
    return null
  },
}

/** Files of other projects that end up in `lib`. */
const used = new Set<string>()
const collect = {
  name: 'bundsh-used',
  generateBundle(_: unknown, output: Record<string, { modules?: Record<string, unknown> }>) {
    for (const { modules } of Object.values(output)) for (const name of Object.keys(modules ?? {})) if (name.includes('node_modules')) used.add(name)
  },
}

/** The license of every package in `lib`, with its text. */
function notices(): string {
  const found = new Map<string, string>()
  for (const file of used) {
    let folder = dirname(resolve(plugin, file.replace(/^\0[^:]*:/, '').replace(/\.mjs$/, '')))
    // Some packages have a package.json without a name in a folder of their own.
    while (!(existsSync(join(folder, 'package.json')) && JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version)) {
      if (basename(folder) === 'node_modules' || folder === dirname(folder)) throw new Error(`No package.json for ${file}`)
      folder = dirname(folder)
    }
    const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    if (found.has(`${name} ${version}`)) continue
    const text = readdirSync(folder).filter(entry => /^(?:licen[cs]e|copying|notice)/iu.test(entry) && !/\.[jt]s$/u.test(entry)).sort()
      .map(entry => readFileSync(join(folder, entry), 'utf8').replaceAll('\r\n', '\n').trim())
    if (text.length === 0) {
      // A few packages have their license only in the README.
      const readme = readdirSync(folder).find(entry => /^readme/iu.test(entry))
      const section = readme && /^#+ *licen[cs]e[^\n]*\n+([\s\S]*?)(?=^#|$(?![\s\S]))/imu.exec(readFileSync(join(folder, readme), 'utf8'))?.[1]?.trim()
      if (!section) throw new Error(`No license text for ${name}`)
      text.push(section)
    }
    found.set(`${name} ${version}`, `## ${name} ${version}\n\nLicense: ${license ?? 'see below'}\n${text.map(part => `\n~~~text\n${part}\n~~~\n`).join('')}`)
  }
  return `# Third-party notices\n\nThe files in this folder contain these packages. Written by scripts/build-sidebar.ts.\n\n${[...found].sort(([a], [b]) => a < b ? -1 : 1).map(([, text]) => text).join('\n')}`
}

/** Style sheets become code that hands them to `collectStyle`, so that they go away with the plugin. */
async function styles(chunk: boolean) {
  const { transform } = await import(Bun.resolveSync('lightningcss', join(upstream, 'packages/client')))
  const [before, after] = ['\0bundsh-css:', '.mjs']
  return {
    name: 'bundsh-css',
    resolveId(source: string, importer?: string) {
      if (source === 'bundsh-sidebar:styles') return join(plugin, 'src/client/shell/styles.ts')
      if (!source.endsWith('.css')) return null
      const from = importer?.startsWith(before) ? resolve(plugin, importer.slice(before.length, -after.length)) : importer
      const file = source.startsWith('.') ? resolve(dirname(from as string), source) : isAbsolute(source) ? source : require.resolve(source)
      // The name ends up in a comment of the output, which must not depend on the checkout.
      return before + relative(plugin, file) + after
    },
    load(virtual: string) {
      if (!virtual.startsWith(before)) return null
      const name = virtual.slice(before.length, -after.length)
      const file = resolve(plugin, name)
      // In a chunk, `collectStyle` is a parameter of the function around the file.
      const collect = (css: string): string => `${chunk ? '' : 'import { collectStyle } from "bundsh-sidebar:styles";\n'}collectStyle(${JSON.stringify(`${id}/${basename(file)}`)}, ${JSON.stringify(css)});`
      if (!file.endsWith('.module.css')) return `${collect(readFileSync(file, 'utf8'))}\nexport default "";`
      const { code, exports } = transform({
        // The hash of the class names comes from this name too.
        filename: name, code: readFileSync(file), cssModules: { pattern: '[hash]_[local]' }, minify: true,
      })
      const imports = new Map<string, string>()
      type Reference = { type: string, name: string, specifier: string }
      // Sorted, because lightningcss returns them in another order each time.
      const classes = Object.entries(exports as Record<string, { name: string, composes: Reference[] }>).sort(([a], [b]) => a < b ? -1 : 1).map(([local, { name: full, composes }]) => {
        const names = composes.map((reference) => {
          if (reference.type !== 'dependency') return JSON.stringify(reference.name)
          if (!imports.has(reference.specifier)) imports.set(reference.specifier, `composed${imports.size}`)
          return `${imports.get(reference.specifier)}[${JSON.stringify(reference.name)}]`
        })
        return `${JSON.stringify(local)}: [${[JSON.stringify(full), ...names].join(', ')}].join(' ')`
      })
      return [
        ...[...imports].map(([specifier, name]) => `import ${name} from ${JSON.stringify(specifier)};`),
        collect(code.toString()), `export default {${classes.join(', ')}};`,
      ].join('\n')
    },
  }
}

/**
 * The page in which Mermaid draws: a sandboxed frame without an origin, which cannot fetch anything, so all of Mermaid is
 * in it. Built here instead of kept in `src`, where it would be 3.5 MB of generated code.
 */
async function mermaidFrame(): Promise<string> {
  const { rolldown } = await import(Bun.resolveSync('rolldown', dirname(Bun.resolveSync('tsdown', upstream))))
  // Mermaid's own single file has the older KaTeX in it, so bundle the modules. They have more exports than the default one.
  const entry = '\0mermaid-frame'
  const bundle = await rolldown({
    input: entry,
    platform: 'browser',
    resolve: { alias: mermaidAlias },
    plugins: [{
      name: 'bundsh-mermaid-entry',
      resolveId: (source: string) => source === entry ? entry : null,
      load: (file: string) => file === entry ? `export { default } from ${JSON.stringify(require.resolve('mermaid'))}` : null,
    }, collect],
  })
  const { output } = await bundle.generate({ format: 'iife', name: 'mermaid', exports: 'default', codeSplitting: false, minify: true })
  await bundle.close()
  if (output.length !== 1) throw new Error('The Mermaid frame must be one script')
  const script = (source: string): string => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>mermaid frame</title>
<style>
  html, body { margin: 0; padding: 0; background: transparent; width: 1200px; }
  body { font: 13px/1.5 system-ui, sans-serif; }
</style>
</head>
<body>
${script(output[0].code)}
${script(readFileSync(join(plugin, 'src/client/editor/mermaid-frame-page.js'), 'utf8'))}
</body>
</html>
`
}

/** Compile into `outDir`. */
export async function buildSidebar(outDir: string): Promise<void> {
  const { build } = await import(Bun.resolveSync('tsdown', upstream))
  used.clear()
  const frame = await mermaidFrame()
  const generated = {
    name: 'bundsh-mermaid-frame',
    load: (file: string) => file.endsWith('mermaid-frame-asset.generated.ts') ? `export const MERMAID_FRAME_HTML = ${JSON.stringify(frame)}` : null,
  }
  const one = async (entry: string, file: string, banner: string, footer: string, chunk: boolean): Promise<void> => build({
    config: false,
    cwd: plugin,
    entry: { [basename(file, '.js')]: entry },
    outDir,
    format: 'cjs',
    platform: 'browser',
    dts: false,
    sourcemap: false,
    clean: false,
    logLevel: 'warn',
    deps: { neverBundle: externals, alwaysBundle: (name: string) => externals.includes(name) ? undefined : true },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.MODE': '"production"',
      'import.meta.env': '{"MODE":"production"}',
      'import.meta.resolve': 'undefined',
    },
    inputOptions: { resolve: { conditionNames: ['browser', 'import', 'require', 'default'], alias: { ...alias, ...mermaidAlias } } },
    plugins: [boundary, await styles(chunk), generated, collect],
    outputOptions: {
      entryFileNames: file, banner, footer, intro: 'var module = { exports: {} }; var exports = module.exports;', codeSplitting: false,
      // Documentation comments were a fifth of client.js. Names and layout stay as they are. License comments stay too.
      comments: { legal: true, annotation: true, jsdoc: false },
    },
  })
  await one('src/client/index.tsx', 'client.js', `window.__ModuleLoader__.load({ id: ${JSON.stringify(id)}, factory: (require) => {`, 'return module.exports; } });', false)
  for (const name of CHUNK_NAMES) {
    await one(`src/client/chunks/${name}.tsx`, `client-${name}.js`,
      `globalThis.__dshChunks__ = globalThis.__dshChunks__ || {}; globalThis.__dshChunks__[${JSON.stringify(name)}] = (require, collectStyle) => {`,
      'return module.exports; };', true)
  }
  writeFileSync(join(outDir, 'THIRD-PARTY-NOTICES.md'), notices())
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  await buildSidebar(lib)
  for (const name of readdirSync(lib)) console.log(`packages/sidebar/lib/${name}  ${Bun.file(join(lib, name)).size} bytes`)
}
