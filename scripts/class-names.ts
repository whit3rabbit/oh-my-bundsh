/** Shared by the scripts that build browser code with the engine's settings. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The engine's build derives the prefix of a CSS class from the absolute path of its file, so each checkout would build a
 * different `lib`. Name the prefix after the file instead: `prefix`, then the name of the style sheet. `dirs` are the
 * folders with the style sheets, `upstream` is the engine's checkout, whose lightningcss made the names.
 */
export async function fixClassNames(outDir: string, upstream: string, dirs: string[], prefix: string): Promise<void> {
  const { transform } = await import(Bun.resolveSync('lightningcss', join(upstream, 'packages/client')))
  const prefixes = dirs.flatMap(dir => readdirSync(dir).filter(name => name.endsWith('.module.css')).flatMap((name) => {
    const filename = join(dir, name)
    const { exports } = transform({ filename, code: readFileSync(filename), cssModules: { pattern: '[hash]_[local]' } })
    const first = Object.entries(exports as Record<string, { name: string }>)[0]
    if (!first) return []
    const [local, { name: full }] = first
    const from = full.slice(0, -local.length)
    const to = `${prefix}${name.replace('.module.css', '')}_`
    // CSS must escape a digit after a leading dash: `-1x_` is `-\31 x_` in the style sheet, whose text is in a string of
    // the script, which doubles the backslash. The names beside it are not escaped. No other hash needs an escape.
    return [[from, to], [from.replace(/^-(\d)/u, '-\\\\3$1 '), to]] as const
  }))
  for (const name of readdirSync(outDir)) {
    const file = join(outDir, name)
    writeFileSync(file, prefixes.reduce((text, [from, to]) => text.replaceAll(from, to), readFileSync(file, 'utf8')))
  }
}
