/**
 * Write the prices, and what each model can do, that ship with `packages/session-info`, from models.dev (MIT). It goes
 * online. `.github/workflows/sync-catalog.yml` runs it each week: users see these until they fetch newer ones.
 */
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { catalog } from '../packages/providers/src/catalog.ts'
import { providerIn, readList, type PriceList } from '../packages/session-info/src/prices.ts'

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
const count = (list: PriceList['providers']): number => Object.values(list).reduce((sum, { models }) => sum + Object.keys(models).length, 0)
const [present, total] = [count((await Bun.file(file).json() as PriceList).providers), count(providers)]
if (total < present * 0.8) throw new Error(`models.dev has only ${total} prices, and the last list had ${present}. If that is right, change this check.`)
// Of every provider: a model that only others list today can be on one of ours tomorrow. A line for each first letter.
const facts = Object.entries(Object.groupBy(Object.entries(all.facts ?? {}), ([key]) => key[0]!)).sort(([a], [b]) => a < b ? -1 : 1)
  .map(([, some]) => some!.map(([key, about]) => `${JSON.stringify(key)}:${JSON.stringify(about)}`).join(','))
writeFileSync(file, `{"date":${JSON.stringify(all.date)},"providers":{\n${lines.join(',\n')}\n},"facts":{\n${facts.join(',\n')}\n}}\n`)
console.log(`${lines.length} providers, ${total} models, ${Bun.file(file).size} bytes`)
