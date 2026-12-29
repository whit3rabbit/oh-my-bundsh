/**
 * Copy the rules of the engine's form for MCP servers into `packages/mcp`. They belong to its Connectors bundle, which
 * dsh-bun leaves out of its executable because of the services that the bundle promotes. Run this after
 * `engine:update`; tests/mcp.test.ts fails when the copies are out of date.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const upstream = resolve(import.meta.dir, '../upstream/dsh-bun')
const from = join(upstream, 'packages/experimental/client-ui-connectors/src')
const to = resolve(import.meta.dir, '../packages/mcp/src/engine')

export function engineSources(): Record<string, string> {
  return {
    LICENSE: readFileSync(join(upstream, 'LICENSE'), 'utf8'),
    ...Object.fromEntries(['server-copy.ts', 'server-form.ts', 'types.ts'].map(name => [name, readFileSync(join(from, name), 'utf8')])),
  }
}

export function copiedSources(): Record<string, string> {
  return Object.fromEntries(readdirSync(to).map(name => [name, readFileSync(join(to, name), 'utf8')]))
}

if (import.meta.main) {
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  for (const [name, text] of Object.entries(engineSources())) writeFileSync(join(to, name), text)
  console.log(`Copied the form's rules to ${to}`)
}
