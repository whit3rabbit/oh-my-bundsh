/**
 * Copy the engine's hook protocol into `packages/marketplace`. Its executable leaves the package out. Run this after
 * `engine:update`; tests/marketplace.test.ts fails when the copy is out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const from = resolve(import.meta.dir, '../upstream/dsh-bun')
const to = resolve(import.meta.dir, '../packages/marketplace/src/engine/hook-protocol')
/** Not events.ts, nor index.ts which exports it: the released engine cannot read a session that holds those events. */
const names = ['codec.ts', 'detached.ts', 'errors.ts', 'matcher.ts', 'merge.ts', 'runner.ts', 'types.ts']

export function engineSources(): Record<string, string> {
  return {
    LICENSE: readFileSync(join(from, 'LICENSE'), 'utf8'),
    ...Object.fromEntries(names.map(name => [name, readFileSync(join(from, 'packages/experimental/hook-protocol/src', name), 'utf8')])),
  }
}

export function copiedSources(): Record<string, string> {
  return Object.fromEntries(readdirSync(to).map(name => [name, readFileSync(join(to, name), 'utf8')]))
}

if (import.meta.main) {
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  for (const [name, text] of Object.entries(engineSources())) writeFileSync(join(to, name), text)
  console.log(`Copied ${names.length} files to ${to}`)
}
