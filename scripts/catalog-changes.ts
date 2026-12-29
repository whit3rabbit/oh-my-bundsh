/**
 * Take over what the other jobs of `sync-catalog.yml` made, and describe it for the pull request:
 *
 *   bun scripts/catalog-changes.ts <folder> <file for the description>
 *
 * The folder may hold `omniroute/omniroute.generated.ts`, `omniroute/icons` and `prices/prices.json`. The first two come
 * from a job that ran OmniRoute's code, and this runs where a token can write. So it only reads them as data, and never
 * imports them. Without a change it writes no description.
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isRate, type PriceList } from '../packages/session-info/src/prices.ts'
import { checkCatalog, FILE, ICONS, parseCatalog, renderCatalog, REPOSITORY, svgProblem, type Catalog } from './omniroute-file.ts'

const PRICES = 'packages/session-info/prices.json'
const MAX_BYTES = 8_000_000
/** GitHub refuses a description of more than 65,536 characters. */
const MAX_ROWS = 60

/** Their text as code, so that it can neither notify a person nor link an issue. */
const code = (value: unknown): string => `\`${String(value).replaceAll(/[`|\s]+/gu, ' ').slice(0, 200)}\``
const rows = (lines: readonly string[]): string => [...lines.slice(0, MAX_ROWS), ...lines.length > MAX_ROWS ? [`- and ${lines.length - MAX_ROWS} more, see the diff`] : []].join('\n')
const section = (title: string, lines: readonly string[]): string[] => lines.length > 0 ? [`### ${title} (${lines.length})`, rows(lines)] : []

function read(path: string): string {
  const about = lstatSync(path)
  // A link could name any file of this machine.
  if (!about.isFile() || about.size > MAX_BYTES) throw new Error(`${path} is no file that the sync writes.`)
  return readFileSync(path, 'utf8')
}

function describeCatalog(before: Catalog, after: Catalog): string {
  const [old, now] = [before, after].map(({ providers }) => new Map(providers.map(entry => [entry.provider, entry]))) as [Map<string, Catalog['providers'][number]>, Map<string, Catalog['providers'][number]>]
  const moved: string[] = []
  const check: string[] = []
  for (const [id, entry] of now) {
    const was = old.get(id)
    if (was === undefined) continue
    for (const field of ['baseURL', 'api', 'keyURL', 'headers'] as const) {
      const [from, to] = [was[field], entry[field]].map(value => value === undefined ? 'none' : typeof value === 'string' ? value : JSON.stringify(value))
      if (from === to) continue
      moved.push(`- [ ] ${code(id)} ${field}: ${code(from)} → ${code(to)}`)
      if (field === 'baseURL' || field === 'api') check.push(id)
    }
  }
  for (const [id, { headers }] of Object.entries(after.enrichments)) {
    const was = before.enrichments[id]?.headers
    if (!Bun.deepEquals(was, headers)) moved.push(`- [ ] ${code(id)} headers: ${code(JSON.stringify(was) ?? 'none')} → ${code(JSON.stringify(headers) ?? 'none')}`)
  }
  const added = [...now.values()].filter(({ provider }) => !old.has(provider))
  const removed = [...old.values()].filter(({ provider }) => !now.has(provider))
  const contacts = [...new Set([...check, ...added.filter(({ group }) => group !== 'local').map(({ provider }) => provider)])]
  return [
    `## Providers, from [OmniRoute](https://github.com/${REPOSITORY}/tree/${after.commit}) ${code(after.version)}`,
    ...moved.length > 0 ? ['**Changed addresses and headers come first: keys of users go there.** Check that each new one belongs to the same company.'] : [],
    ...section('Changed addresses and headers', moved),
    ...section('Added', added.map(({ provider, displayName, baseURL, label }) => `- [ ] ${code(provider)} ${code(displayName)} ${code(baseURL)}${label ? ` ${code(label)}` : ''}`)),
    ...section('Removed', removed.map(({ provider, displayName }) => `- ${code(provider)} ${code(displayName)}`)),
    ...contacts.length > 0 ? ['Nothing was contacted to make this. To ask only the new addresses whether they exist, without a key, run this on the branch of this pull request:', `\`\`\`sh\nbun scripts/check-providers.ts ${contacts.join(' ')}\n\`\`\``] : [],
    ...moved.length + added.length + removed.length === 0 ? ['Only notes, icons or colors changed.'] : [],
  ].join('\n\n')
}

function takeCatalog(from: string, repo: string): string | undefined {
  const text = read(join(from, 'omniroute.generated.ts'))
  const after = parseCatalog(text)
  checkCatalog(after)
  const wanted = new Set([...after.providers, ...Object.values(after.enrichments)].flatMap(({ icon }) => icon === undefined ? [] : [`${icon}.svg`]))
  const icons = new Map(readdirSync(join(from, 'icons')).sort().map((name) => {
    if (!wanted.delete(name)) throw new Error(`No provider uses the icon ${name}.`)
    const svg = read(join(from, 'icons', name))
    const problem = svgProblem(svg)
    if (problem !== undefined) throw new Error(`${name}: ${problem}`)
    return [name, svg]
  }))
  if (wanted.size > 0) throw new Error(`Icons are missing: ${[...wanted].join(', ')}`)

  const folder = join(repo, ICONS)
  const before = parseCatalog(readFileSync(join(repo, FILE), 'utf8'))
  const present = new Map(readdirSync(folder).sort().map(name => [name, readFileSync(join(folder, name), 'utf8')]))
  if (renderCatalog(before) === text && Bun.deepEquals(present, icons)) return undefined
  writeFileSync(join(repo, FILE), renderCatalog(after))
  rmSync(folder, { recursive: true })
  mkdirSync(folder)
  for (const [name, svg] of icons) writeFileSync(join(folder, name), svg)
  return describeCatalog(before, after)
}

/** A tenth or less, ten times or more, or free on one side only. */
const isOdd = (before: number, after: number): boolean => before !== after && (before === 0 || after === 0 || after / before >= 10 || before / after >= 10)

function takePrices(path: string, repo: string): string | undefined {
  const text = read(path)
  const after = JSON.parse(text) as PriceList
  const before = JSON.parse(readFileSync(join(repo, PRICES), 'utf8')) as PriceList
  const models = ({ providers }: PriceList): number => Object.values(providers).reduce((sum, { models }) => sum + Object.keys(models).length, 0)
  for (const [id, { models }] of Object.entries(after.providers)) {
    for (const [model, row] of Object.entries(models)) if (!Array.isArray(row) || !isRate(row[0]) || !isRate(row[1])) throw new Error(`${id} has no price for ${model}.`)
  }
  if (!/^\d{4}-\d\d-\d\d$/u.test(after.date) || models(after) < models(before) * 0.8) throw new Error(`The new list has ${models(after)} prices, and the old one ${models(before)}.`)
  if (Bun.deepEquals({ ...before, date: '' }, { ...after, date: '' })) return undefined
  writeFileSync(join(repo, PRICES), text)

  const added: string[] = []
  const odd: string[] = []
  const gone = Object.keys(before.providers).filter(id => !Object.hasOwn(after.providers, id)).map(id => `- [ ] ${code(id)}`)
  let [removed, changed] = [0, 0]
  for (const [id, { models }] of Object.entries(after.providers)) {
    const old = before.providers[id]?.models ?? {}
    const fresh = Object.keys(models).filter(model => !Object.hasOwn(old, model))
    if (fresh.length > 0) added.push(`- ${code(id)}: ${fresh.slice(0, 8).map(code).join(', ')}${fresh.length > 8 ? ` and ${fresh.length - 8} more` : ''}`)
    for (const [model, row] of Object.entries(old)) {
      const now = Object.hasOwn(models, model) ? models[model]! : undefined
      if (now === undefined) removed++
      else if (!Bun.deepEquals(row, now)) {
        changed++
        if (isOdd(row[0], now[0]) || isOdd(row[1], now[1])) odd.push(`- [ ] ${code(id)} ${code(model)}: $${row[0]} in, $${row[1]} out → $${now[0]} in, $${now[1]} out`)
      }
    }
  }
  return [
    `## Models and prices, from [models.dev](https://models.dev) on ${after.date}`,
    `${models(after)} prices, before ${models(before)}. ${changed} changed and ${removed} are gone.`,
    ...section('Prices that look like a mistake', odd),
    ...section('Providers without prices now', gone),
    ...section('Providers with new models', added),
  ].join('\n\n')
}

/** Changes the files in `repo`, and says how. Undefined when nothing changed. Throws if anything is wrong, and then `repo` is not to be used. */
export function takeChanges(from: string, repo: string): string | undefined {
  const parts: (string | undefined)[] = []
  if (existsSync(join(from, 'omniroute'))) parts.push(takeCatalog(join(from, 'omniroute'), repo))
  if (existsSync(join(from, 'prices'))) parts.push(takePrices(join(from, 'prices/prices.json'), repo))
  const found = parts.filter(part => part !== undefined)
  return found.length === 0 ? undefined : [
    'Made by [sync-catalog.yml](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/.github/workflows/sync-catalog.yml). The tests start when you click **Approve workflows to run**. The job replaces this branch each week, unless someone else commits to it.',
    ...found,
  ].join('\n\n')
}

if (import.meta.main) {
  const [from, description] = process.argv.slice(2)
  if (!from || !description) throw new Error('usage: bun scripts/catalog-changes.ts <folder> <file for the description>')
  const body = takeChanges(resolve(from), resolve(import.meta.dir, '..'))
  if (body !== undefined) writeFileSync(description, body)
  console.log(body ?? 'Nothing changed.')
}
