/**
 * Copy the engine's language server packages into `packages/lsp`. Its executable leaves them out, and it cannot import
 * them by name from disk, because it does not read the package.json of what a plugin imports. Run this after
 * `engine:update`; tests/lsp.test.ts fails when the copies are out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const from = resolve(import.meta.dir, '../upstream/dsh-bun')
const to = resolve(import.meta.dir, '../packages/lsp/src/engine')
const names = ['lsp', 'lsp-stdio', 'tool-lsp']

/** What each file should hold, by its path below `to`. Only imports between the three packages change. */
export function engineSources(): Record<string, string> {
  const files: Record<string, string> = { LICENSE: readFileSync(join(from, 'LICENSE'), 'utf8') }
  for (const name of names) {
    const source = join(from, 'packages/lsp', name, 'src')
    for (const file of readdirSync(source)) {
      files[`${name}/${file}`] = readFileSync(join(source, file), 'utf8')
        .replace(/ from '@deepseek-ai\/dsh-(lsp|lsp-stdio|tool-lsp)'/gu, (_, other: string) => ` from '${other === name ? '.' : `../${other}`}/index.ts'`)
    }
  }
  return files
}

export function copiedSources(): Record<string, string> {
  return Object.fromEntries((readdirSync(to, { recursive: true }) as string[]).filter(file => /\.ts$|LICENSE$/u.test(file))
    .map(file => [file.replaceAll('\\', '/'), readFileSync(join(to, file), 'utf8')]))
}

if (import.meta.main) {
  rmSync(to, { recursive: true, force: true })
  for (const [file, text] of Object.entries(engineSources())) {
    mkdirSync(dirname(join(to, file)), { recursive: true })
    writeFileSync(join(to, file), text)
  }
  console.log(`Copied ${names.join(', ')} to ${to}`)
}
