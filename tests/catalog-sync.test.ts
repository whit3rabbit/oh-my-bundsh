/** What the weekly job may take from OmniRoute and models.dev, and what it tells the person who reviews it. */
import { expect, test } from 'bun:test'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { takeChanges } from '../scripts/catalog-changes.ts'
import { extractAliases, extractSet, FILE, ICONS, isNewer, newestRelease, parseCatalog, renderCatalog, svgProblem, withoutOmniRoute, type Catalog } from '../scripts/omniroute-file.ts'
import { temp } from './helpers.ts'

const root = resolve(import.meta.dir, '..')
const PRICES = 'packages/session-info/prices.json'
const committed = readFileSync(join(root, FILE), 'utf8')

/** A repository with only the files that the job changes, and an empty folder for what the other jobs hand over. */
function setUp(): { repo: string; from: string } {
  const [repo, from] = [temp(), temp()]
  for (const path of [FILE, ICONS, PRICES]) cpSync(join(root, path), join(repo, path), { recursive: true })
  return { repo, from }
}
/** Hands over the committed list after `change`. */
function handOver(from: string, change: (catalog: Catalog) => void, text = (catalog: Catalog): string => renderCatalog(catalog)): void {
  const catalog = structuredClone(parseCatalog(committed))
  change(catalog)
  mkdirSync(join(from, 'omniroute'), { recursive: true })
  cpSync(join(root, ICONS), join(from, 'omniroute/icons'), { recursive: true })
  writeFileSync(join(from, 'omniroute/omniroute.generated.ts'), text(catalog))
}
const first = (catalog: Catalog) => catalog.providers.find(({ group }) => group === 'gateway')!

test('the committed file is exactly what its data gives', () => {
  expect(renderCatalog(parseCatalog(committed))).toBe(committed)
  for (const icon of readdirSync(join(root, ICONS))) expect([icon, svgProblem(readFileSync(join(root, ICONS, icon), 'utf8'))]).toEqual([icon, undefined])
})

test('code in the generated file is refused, wherever it is', () => {
  const evil = 'globalThis.stolen = process.env\n'
  const edits: ((text: string) => string)[] = [
    text => text + evil,
    text => evil + text,
    text => text.replace('export const OMNIROUTE_COMMIT', `${evil}export const OMNIROUTE_COMMIT`),
    text => text.replace('"tags": []', '"tags": [process.env.HOME]'),
    text => text.replace('"tags": []', '"tags": [ ]'),
    text => text.replace(/OMNIROUTE_VERSION = ".*"/u, 'OMNIROUTE_VERSION = "v1 */ x() /*"'),
  ]
  for (const edit of edits) {
    const { repo, from } = setUp()
    handOver(from, () => {}, catalog => edit(renderCatalog(catalog)))
    expect(() => takeChanges(from, repo)).toThrow()
    expect(readFileSync(join(repo, FILE), 'utf8')).toBe(committed)
  }
})

test('an entry that could send a key in the clear, or change a sign-in, is refused', () => {
  const edits: ((entry: Record<string, any>) => void)[] = [
    (entry) => { entry.baseURL = 'http://api.example.com/v1' },
    (entry) => { entry.baseURL = 'https://user:pass@api.example.com/v1' },
    (entry) => { entry.keyURL = 'javascript:alert(1)' },
    (entry) => { entry.provider = '../x' },
    (entry) => { entry.api = 'other' },
    (entry) => { entry.headers = { Authorization: 'x' } },
    (entry) => { entry.headers = { 'X-Ok': 'a\r\nb' } },
    // It would send prompts to a hosted service without a key, and only our own list may say that.
    (entry) => { entry.keyless = true },
    (entry) => { entry.icon = '../../secret' },
    (entry) => { entry.surprise = 1 },
  ]
  for (const edit of edits) {
    const { repo, from } = setUp()
    handOver(from, catalog => edit(first(catalog) as unknown as Record<string, any>))
    expect(() => takeChanges(from, repo), String(edit)).toThrow()
  }
})

test('icons that could run or load something are refused', () => {
  const svg = (inside: string, more = ''): string => `<svg xmlns="http://www.w3.org/2000/svg" ${more}>${inside}</svg>`
  expect(svgProblem(svg('<path d="M0 0" fill="url(#a)"/>'))).toBeUndefined()
  for (const bad of [
    svg('<script>x</script>'), svg('', 'onload="x"'), svg('', 'ONLOAD = x'), svg('<path/onclick="x"/>'), svg('<foreignObject/>'), svg('<image href="https://a.example/x.png"/>'),
    svg('<a xlink:href="javascript:x"/>'), svg('<path fill="url(https://a.example)"/>'), svg('<path style="fill:URL( \'//a.example\')"/>'), svg('<path style="fill:u\\72l(//a.example)"/>'), svg('<style>@import "x"</style>'),
    svg('<path style="fill:image-set(\'https://a.example\' 1x)"/>'), svg('<path style="mask:-webkit-Image-Set( \'//a.example\' 1x)"/>'), svg('<path style="mask:image(\'//a.example\')"/>'),
    svg('<path fill="&#117;rl(//a.example)"/>'), `<!DOCTYPE svg [<!ENTITY a "b">]>${svg('')}`, `<?xml-stylesheet href="x"?>${svg('')}`, 'plain text', svg('x'.repeat(70_000)),
  ]) expect([bad.slice(0, 90), svgProblem(bad)]).toEqual([bad.slice(0, 90), expect.any(String)])

  const { repo, from } = setUp()
  handOver(from, () => {})
  writeFileSync(join(from, 'omniroute/icons/ollama.svg'), svg('<script/>'))
  expect(() => takeChanges(from, repo)).toThrow('ollama.svg')
  // A link could name any file of the machine that has the token.
  const linked = setUp()
  handOver(linked.from, () => {})
  symlinkSync('/etc/hosts', join(linked.from, 'omniroute/icons/zz.svg'))
  expect(() => takeChanges(linked.from, linked.repo)).toThrow('zz.svg')
})

test('the report starts with the addresses that changed, and names what came and went', () => {
  const { repo, from } = setUp()
  let [moved, old, gone] = ['', '', '']
  handOver(from, (catalog) => {
    const gateways = catalog.providers.filter(({ group }) => group === 'gateway')
    Object.assign(gateways[0]!, { baseURL: 'https://new.example/v1' });
    [moved, gone] = [gateways[0]!.provider, gateways[1]!.provider]
    old = parseCatalog(committed).providers.find(({ provider }) => provider === moved)!.baseURL!
    catalog.providers.splice(catalog.providers.indexOf(gateways[1]!), 1)
    catalog.providers.push({ ...gateways[2]!, provider: 'brand-new', displayName: 'New `@someone` #1', baseURL: 'https://brand.example/v1' })
    catalog.version = 'v3.8.57'
  })
  const body = takeChanges(from, repo)!
  expect(body.indexOf('Changed addresses')).toBeLessThan(body.indexOf('brand-new'))
  for (const text of [`\`${moved}\``, old, 'https://new.example/v1', `\`${gone}\``, '`https://brand.example/v1`', 'v3.8.57', `bun scripts/check-providers.ts ${moved} brand-new`]) expect(body).toContain(text)
  // Their text must not notify anyone or link an issue of ours.
  expect(body.replaceAll(/`[^`]*`/gu, '')).not.toMatch(/@someone|#1\b/u)
  expect(readFileSync(join(repo, FILE), 'utf8')).toContain('https://new.example/v1')
})

test('new models and odd prices are reported, and a new date alone is no change', () => {
  const { repo, from } = setUp()
  const list = JSON.parse(readFileSync(join(root, PRICES), 'utf8')) as { date: string; providers: Record<string, { models: Record<string, any[]> }>; facts: Record<string, unknown> }
  const hand = (value: unknown): void => {
    mkdirSync(join(from, 'prices'), { recursive: true })
    writeFileSync(join(from, 'prices/prices.json'), typeof value === 'string' ? value : JSON.stringify(value))
  }
  hand({ ...list, date: '2099-01-01' })
  expect(takeChanges(from, repo)).toBeUndefined()

  const next = structuredClone(list)
  const [changed] = Object.entries(next.providers.openai!.models).find(([, [input]]) => input > 0)!
  next.providers.openai!.models[changed]![0] *= 10
  next.providers.openai!.models['gpt-brand-new'] = [1, 2, null, null]
  delete next.providers.groq
  hand(next)
  const body = takeChanges(from, repo)!
  for (const text of ['`gpt-brand-new`', `\`${changed}\``, '`groq`']) expect(body).toContain(text)
  expect(JSON.parse(readFileSync(join(repo, PRICES), 'utf8'))).toEqual(next)

  for (const wrong of ['not json', {}, { ...list, providers: {} }, { ...list, providers: { openai: { models: { a: ['1', 2] } } } }, { ...list, providers: { openai: list.providers.openai } }]) {
    hand(wrong)
    expect(() => takeChanges(from, setUp().repo)).toThrow()
  }
})

test('nothing handed over is no change', () => {
  const { repo, from } = setUp()
  expect(takeChanges(from, repo)).toBeUndefined()
  handOver(from, () => {})
  expect(takeChanges(from, repo)).toBeUndefined()
  expect(existsSync(join(repo, ICONS, 'ollama.svg'))).toBe(true)
})

test('a hint about the settings of OmniRoute itself is left out', () => {
  expect(withoutOmniRoute('Create a key (fr_...) on the dashboard, then paste it here. Headless: set OMNIROUTE_PROVIDER_ENV_KEYS=true.')).toBe('Create a key (fr_...) on the dashboard, then paste it here.')
  expect(withoutOmniRoute('Only with OmniRoute')).toBe('')
  expect(withoutOmniRoute('Free tier: 10 requests a minute')).toBe('Free tier: 10 requests a minute')
})

test('a list that OmniRoute renamed stops the sync, instead of letting everything through', () => {
  expect([...extractSet('export const IDS = new Set(["a", \'b\'])', 'IDS')]).toEqual(['a', 'b'])
  for (const source of ['', 'export const OTHER = new Set(["a"])', 'export const IDS = new Set([])']) expect(() => extractSet(source, 'IDS')).toThrow('IDS')
  expect(extractAliases('const LOCAL_SVG_ALIASES: X = { a: "b" }')).toEqual({ a: 'b' })
  expect(() => extractAliases('const ALIASES = { a: "b" }')).toThrow('LOCAL_SVG_ALIASES')
})

test('the job follows the newest release, and never goes back', () => {
  const release = (tag_name: string, more: object = {}) => ({ tag_name, draft: false, prerelease: false, ...more })
  expect(newestRelease([release('radar-export-latest'), release('v3.8.9'), release('v3.8.56'), release('v3.8.54-hotfix.1'), release('v3.9.0', { prerelease: true }), release('v4.0.0', { draft: true })])).toBe('v3.8.56')
  expect(() => newestRelease([release('nightly')])).toThrow()
  // Our first copy came from a branch, before the release that ends it.
  expect(isNewer('ahead', 'release/v3.8.57', 'v3.8.57')).toBe(true)
  expect(isNewer('behind', 'release/v3.8.57', 'v3.8.56')).toBe(false)
  expect(isNewer('identical', 'v3.8.57', 'v3.8.57')).toBe(false)
  // A release that was squashed has no common history with the branch, so its number decides.
  expect(isNewer('diverged', 'release/v3.8.57', 'v3.8.57')).toBe(true)
  expect(isNewer('diverged', 'v3.8.57', 'v3.8.57')).toBe(false)
  expect(isNewer('diverged', 'v3.10.0', 'v3.9.9')).toBe(false)
})
