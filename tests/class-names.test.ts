/** The names that `scripts/class-names.ts` gives to CSS classes must not depend on the folder of the checkout. */
import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fixClassNames } from '../scripts/class-names.ts'

const upstream = resolve(import.meta.dir, '../upstream/dsh-bun')
const { transform } = await import(Bun.resolveSync('lightningcss', join(upstream, 'packages/client')))
const root = mkdtempSync(join(tmpdir(), 'bundsh-class-names-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const css = '.terminal .row { color: red }\n.terminal.wide { color: blue }\n'

/** Build a style sheet as the engine does, in a folder where the hash of its path matches `hash`. */
function build(label: string, hash: RegExp): { sheets: string, out: string, css: string } {
  for (let i = 0; i < 100_000; i++) {
    const sheets = join(root, `${label}-${i}`)
    const { code, exports } = transform({ filename: join(sheets, 'page.module.css'), projectRoot: upstream, code: Buffer.from(css), cssModules: { pattern: '[hash]_[local]' } })
    if (!hash.test(exports.terminal.name)) continue
    const out = join(sheets, 'out')
    mkdirSync(out, { recursive: true })
    writeFileSync(join(sheets, 'page.module.css'), css)
    const names = Object.fromEntries(Object.entries(exports as Record<string, { name: string }>).map(([local, { name }]) => [local, name]))
    writeFileSync(join(out, 'client.js'), `export const css = ${JSON.stringify(code.toString())}\nexport const names = ${JSON.stringify(names)}\n`)
    return { sheets, out, css: code.toString() }
  }
  throw new Error(`No path has a hash like ${hash}`)
}

// The hash is in base64. CSS must escape a digit after a leading dash, and lightningcss puts `_` before a leading digit.
for (const [label, hash] of [['letter', /^[a-z]/i], ['digit', /^_\d/], ['dash', /^-[a-z]/i], ['dashes', /^--/], ['dash-digit', /^-\d/]] as const) {
  test(`a hash of the kind "${label}" is replaced in the style sheet and in the names`, async () => {
    const built = build(label, hash)
    if (label === 'dash-digit') expect(built.css).toContain('.-\\3')
    await fixClassNames(built.out, upstream, [built.sheets], 'bundsh-test-')
    const { css: text, names } = await import(join(built.out, 'client.js')) as { css: string, names: Record<string, string> }
    expect(names).toEqual({ terminal: 'bundsh-test-page_terminal', row: 'bundsh-test-page_row', wide: 'bundsh-test-page_wide' })
    expect(text.match(/\.[^\s.{]+/g)).toEqual(['.bundsh-test-page_terminal', '.bundsh-test-page_row', '.bundsh-test-page_terminal', '.bundsh-test-page_wide'])
    expect(readFileSync(join(built.out, 'client.js'), 'utf8')).not.toContain('\\\\')
  })
}
