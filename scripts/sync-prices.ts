/**
 * Write the prices that ship with `packages/session-info`, from models.dev (MIT). It goes online. Run it before a
 * release: users see these prices until they fetch newer ones.
 */
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { catalog } from '../packages/providers/src/catalog.ts'
import { providerIn, readList } from '../packages/session-info/src/prices.ts'

const root = resolve(import.meta.dir, '..')
const response = await fetch('https://models.dev/api.json')
if (!response.ok) throw new Error(`models.dev answered ${response.status}`)
const all = readList(await response.json(), new Date().toISOString().slice(0, 10))

const { builtinProviders } = await import(Bun.resolveSync('@earendil-works/pi-ai/providers/all', join(root, 'upstream/dsh-bun/packages/llm/llm-pi-ai'))) as { builtinProviders(): readonly { id: string }[] }
// Only the providers that bundsh offers. The list that a user fetches has all of them.
const wanted = new Set([
  ...builtinProviders().map(({ id }) => providerIn(all, id, undefined)),
  ...catalog.map(({ provider, baseURL }) => providerIn(all, provider, baseURL)),
])
const providers = Object.fromEntries(Object.entries(all.providers).filter(([id]) => wanted.has(id)).sort(([a], [b]) => a < b ? -1 : 1))
// One provider on each line, so that a diff shows whose prices changed.
const lines = Object.entries(providers).map(([id, provider]) => `${JSON.stringify(id)}:${JSON.stringify(provider)}`)
const file = join(root, 'packages/session-info/prices.json')
writeFileSync(file, `{"date":${JSON.stringify(all.date)},"providers":{\n${lines.join(',\n')}\n}}\n`)
console.log(`${lines.length} providers, ${Object.values(providers).reduce((sum, { models }) => sum + Object.keys(models).length, 0)} models, ${Bun.file(file).size} bytes`)
