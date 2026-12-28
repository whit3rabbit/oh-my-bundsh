/**
 * Copy the parts of genui that `packages/genui` uses, from a checkout on this computer:
 *
 *   bun scripts/copy-genui.ts <path of the genui checkout>
 *
 * genui is not on npm, and its WebAssembly file is not in its Git, so this repository keeps both. Build that file there
 * first (`npm run build:wasm` in `bindings/typescript`). Then run `bun scripts/build-genui.ts` here.
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** What `src/client/views.tsx` can draw. The text in `skill.md` teaches exactly these. */
export const COMPONENTS = [
  'Col', 'Row', 'Grid', 'Card', 'Divider',
  'Title', 'Text', 'Caption', 'Badge', 'List', 'Link',
  'Table', 'Chart',
  'Slider', 'SegmentedControl', 'Select', 'Checkbox', 'Input', 'Button',
]

/** What calculators need and the language lacks: it has no power operator, and shows an amount as `$48.5`. */
export const FUNCTIONS = ['Pow', 'Payment', 'Format']

interface Spec {
  root: string
  functions: Record<string, unknown>
  components: Record<string, unknown>
  schema: { properties: Record<string, unknown>; functions: Record<string, unknown>; $defs: Record<string, unknown>; [key: string]: unknown }
}

/** The definitions that `value` points to. */
function references(value: unknown): string[] {
  return [...JSON.stringify(value).matchAll(/"#\/\$defs\/([^"]+)"/gu)].map(match => match[1]!)
}

/** Only the components and functions above, so that a card cannot name what we do not draw. */
export function trim(full: Spec): object {
  // Every order stays as it was: a call maps its arguments to the properties of a component by position.
  const only = <T>(from: Record<string, T>, names: ReadonlySet<string>): Record<string, T> =>
    Object.fromEntries(Object.entries(from).filter(([name]) => names.has(name)))
  const components = new Set(COMPONENTS)
  const all = new Set(Object.keys(full.components))
  // `Node` is a choice between all components. Drop the ones that are gone from it, and from every other choice.
  const prune = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(prune)
    if (value === null || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'anyOf' && Array.isArray(item)
      ? item.filter(choice => !references(choice).some(name => all.has(name) && !components.has(name))).map(prune)
      : prune(item)]))
  }
  const defs = prune(full.schema.$defs) as Record<string, { properties: Record<string, unknown> }>
  // Models write `Text(total)`. genui would refuse a number there and drop the line, although it is clear what to draw.
  for (const name of ['Title', 'Text', 'Caption', 'Badge']) {
    const { text } = defs[name]!.properties as { text: { anyOf?: object[] } }
    defs[name]!.properties.text = { anyOf: [...text.anyOf ?? [text], { type: 'number' }] }
  }
  // Models ask for this after `@Format(x, "currency")`, and `chart.tsx` can draw it.
  const { format } = defs.Chart!.properties as { format: { enum: string[] } }
  defs.Chart!.properties.format = { ...format, enum: [...format.enum, 'currency'] }
  const wanted = new Set(COMPONENTS)
  for (const name of wanted) for (const next of references(defs[name] ?? {})) wanted.add(next)
  for (const name of wanted) {
    if (defs[name] === undefined) throw new Error(`genui has no definition of ${name}`)
    if (all.has(name) && !components.has(name)) throw new Error(`${name} is needed by another component, but is not in the list`)
  }
  const functions = new Set(FUNCTIONS)
  return {
    root: full.root,
    components: only(full.components, components),
    functions: only(full.functions, functions),
    schema: { properties: only(full.schema.properties, components), functions: only(full.schema.functions, functions), $defs: only(defs, wanted) },
  }
}

if (import.meta.main) {
  const checkout = process.argv[2]
  if (checkout === undefined) throw new Error('Usage: bun scripts/copy-genui.ts <path of the genui checkout>')
  const git = (...args: string[]): string => {
    const { exitCode, stdout, stderr } = Bun.spawnSync(['git', '-C', checkout, ...args])
    if (exitCode !== 0) throw new Error(stderr.toString())
    return stdout.toString().trim()
  }
  if (git('status', '--porcelain') !== '') throw new Error('The genui checkout has changes that are not committed, so its commit would not say what was copied.')
  const from = join(resolve(checkout), 'bindings/typescript')
  const plugin = resolve(import.meta.dir, '../packages/genui')
  const vendor = join(plugin, 'src/vendor')
  rmSync(vendor, { recursive: true, force: true })
  mkdirSync(vendor, { recursive: true })
  for (const name of ['src/index.ts', 'src/types.ts', 'genui_ffi.wasm']) copyFileSync(join(from, name), join(vendor, name.replace('src/', '')))
  // genui has its own type check, with other rules than ours. The types it exports still count here.
  writeFileSync(join(vendor, 'index.ts'), `// @ts-nocheck: a copy, made by scripts/copy-genui.ts\n${readFileSync(join(vendor, 'index.ts'), 'utf8')}`)
  copyFileSync(join(resolve(checkout), 'LICENSE'), join(vendor, 'LICENSE'))
  copyFileSync(join(resolve(checkout), 'docs/libraries/NOTICE.md'), join(vendor, 'NOTICE.md'))
  const spec = trim(JSON.parse(readFileSync(join(resolve(checkout), 'docs/libraries/intelligent-ui.json'), 'utf8')) as Spec)
  writeFileSync(join(vendor, 'library.json'), `${JSON.stringify(spec, null, 1)}\n`)
  writeFileSync(join(vendor, 'source.json'), `${JSON.stringify({
    repository: 'https://github.com/whit3rabbit/genui',
    commit: git('rev-parse', 'HEAD'),
    version: (JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')) as { version: string }).version,
    wasmSha256: new Bun.CryptoHasher('sha256').update(readFileSync(join(vendor, 'genui_ffi.wasm'))).digest('hex'),
  }, null, 2)}\n`)
}
