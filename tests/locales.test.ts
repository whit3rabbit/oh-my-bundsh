/** Every text that we ship in English exists in the seven other languages, with the same placeholders, commands and links. It cannot tell whether a translation is right. */
import { describe, expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const LANGUAGES = ['zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'] as const
type Table = Record<string, string>
type Tables = Record<(typeof LANGUAGES)[number] | 'en', Table>

const packages = join(import.meta.dir, '../packages')
const tables: [string, Tables][] = []
const own = (module: Record<string, unknown>): Tables => Object.fromEntries(['en', ...LANGUAGES].map(language => [language, module[language] as Table])) as Tables

// Wherever a plugin keeps its words, so that a new package is covered without a change here.
for (const file of new Bun.Glob('*/src/**/locales.ts').scanSync(packages)) tables.push([file, own(await import(join(packages, file)) as Record<string, unknown>)])
for (const [name, folder] of [['page', 'locale'], ['words', 'words']] as const) {
  for (const entry of readdirSync(packages)) {
    if (!existsSync(join(packages, entry, folder, 'en.json'))) continue
    const read = (language: string): Table => {
      const value = JSON.parse(readFileSync(join(packages, entry, folder, `${language}.json`), 'utf8')) as Table & { meta: Table }
      return name === 'page' ? value.meta : value
    }
    tables.push([`${entry}/${folder}`, Object.fromEntries(['en', ...LANGUAGES].map(language => [language, read(language)])) as Tables])
  }
}
// The sidebar loads each language when it is needed, and the gallery is one file without a build.
const sidebar = join(packages, 'sidebar/src/client/locales')
const lazy = await Promise.all(['index', 'ja', 'es', 'fr', 'de', 'ru', 'pt'].map(name => import(join(sidebar, `${name}.ts`)) as Promise<Record<string, unknown>>))
tables.push(['sidebar', own(Object.assign({}, ...lazy) as Record<string, unknown>)])
tables.push(['gallery', own(Object.fromEntries([...readFileSync(join(packages, 'gallery/client.js'), 'utf8')
  .matchAll(/^ {4}const ([a-z]{2}) = (\{\n[\s\S]*?\n {4}\})$/gmu)].map(([, language, body]) => [language, new Function(`return ${body}`)() as Table])))])

/** What a translation must keep as it is, in any order. */
const fixed = (text: string): string[] => [...new Set(text.match(/\{\w+\}|`[^`]+`|\*\*|https?:\/\/[\w./#?=&%-]*\w|(?<![\w./~])\/[a-z][\w-]+|(?<![\w-])--[a-z][\w-]+|\b[A-Z]+_[A-Z_]+\b|[\w./~-]+\.(?:json|ya?ml|md|toml|zip|css|env)\b/gu) ?? [])].sort()

/** Texts that are the same in a language, such as names. Keys of English that need no form in another language are here too. */
const SAME = new Set<string>([])
const EMPTY = new Set<string>([])
const OTHER_TOKENS = new Set<string>([])

test('finds the texts of the plugins', () => {
  expect(tables.length).toBeGreaterThan(50)
  for (const name of ['sidebar', 'gallery', 'pet/words', 'mcp/src/client/locales.ts', 'marketplace/src/locales.ts', 'commands/src/rewind/locales.ts']) {
    expect(Object.keys(tables.find(([entry]) => entry === name)?.[1].en ?? {}).length).toBeGreaterThan(10)
  }
})

describe.each(tables)('%s', (name, { en, ...others }) => {
  test.each([...LANGUAGES])('%s', (language) => {
    const other = others[language]
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort())
    const problems: string[] = []
    for (const [key, english] of Object.entries(en)) {
      const text = other[key] as string
      const id = `${name} ${key}`
      if (!text.trim() && english.trim() && !EMPTY.has(id)) problems.push(`${id}: is empty`)
      if (text === english && /[a-z]{2}/iu.test(english.replaceAll(/\{\w+\}/gu, '')) && !SAME.has(english)) problems.push(`${id}: is still English: ${english}`)
      if (!OTHER_TOKENS.has(id) && String(fixed(text)) !== String(fixed(english))) problems.push(`${id}: has ${String(fixed(text)) || 'nothing'} where English has ${String(fixed(english)) || 'nothing'}`)
      // They would hide in the words and break a search.
      if (/[\u200b\u00ad\ufeff]/u.test(text)) problems.push(`${id}: has an invisible character`)
    }
    expect(problems).toEqual([])
  })
})

/** The engine returns the label that the user clicked, so two equal ones would be one answer. */
test.each(['en', ...LANGUAGES] as const)('the answers of each question differ: %s', (language) => {
  const of = (name: string): Table => (tables.find(([entry]) => entry === name) as [string, Tables])[1][language]
  const market = of('marketplace/src/locales.ts')
  const rewind = of('commands/src/rewind/locales.ts')
  for (const [table, keys] of [
    [market, ['projectAll', 'projectOnlyServers', 'projectOnlyHooks', 'projectNone', 'projectLater']],
    [market, ['installAll', 'installText', 'installCancel']],
    [market, ['skillDeleteYes', 'skillDeleteNo']],
    [rewind, ['undoOne', 'undoMany', 'cancel']],
    [rewind, ['redoOne', 'redoMany', 'cancel']],
  ] as const) expect(new Set(keys.map(key => table[key])).size).toBe(keys.length)
})

/** A missing language is a type error there, because `t()` needs all seven. */
test('the messages of the launcher hold the same values in every language', () => {
  let messages = 0
  for (const file of new Bun.Glob('*.ts').scanSync(join(packages, 'launcher/src'))) {
    const source = readFileSync(join(packages, 'launcher/src', file), 'utf8')
    for (const [, body] of source.matchAll(/\bzh: ([\s\S]*?\bpt: [^\n]*(?:\n(?!\s*\}\)?)[^\n]*)*)/gu)) {
      const values = (body as string).split(/^\s*(?:ja|es|fr|de|ru|pt): /mu).map(text => [...new Set(text.match(/\$\{\w[^}]*\}|(?<![\w-])--[a-z][\w-]+|\bbundsh (?:help|setup|uninstall|plugin [a-z]+)\b|\b[A-Z]+_[A-Z_]+\b/gu) ?? [])].sort())
      if (values.length !== 7) continue
      messages++
      for (const value of values) expect(value).toEqual(values[0] as string[])
    }
  }
  expect(messages).toBeGreaterThan(50)
})

/** The engine half writes these sentences in English, and the page finds their translation by that text. */
test.each(['auto', 'git', 'mcp', 'router'])('%s: the page knows the sentences as the engine half writes them', (name) => {
  const root = join(packages, name, 'src')
  const source = [...new Bun.Glob('**/*.ts').scanSync(root)].filter(file => !file.endsWith('locales.ts') && !file.endsWith('host-text.ts'))
    .map(file => readFileSync(join(root, file), 'utf8')).join('\n').replaceAll("\\'", "'").replaceAll('\\$', '$')
  const { en } = (tables.find(([entry]) => entry === `${name}/src/client/locales.ts`) as [string, Tables])[1]
  const sentences = Object.entries(en).filter(([key]) => /^host[.A-Z]/u.test(key))
  expect(sentences.length).toBeGreaterThan(5)
  const gone = sentences.flatMap(([key, text]) => text.split(/(?<!\$)\{\w+\}/u).filter(part => /\w{2}/u.test(part) && !source.includes(part)).map(part => `${key}: ${part}`))
  expect(gone).toEqual([])
})
