import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUILTIN } from '../packages/themes/src/builtin.ts'
import { contrast, parseColor, type Rgba } from '../packages/themes/src/color.ts'
import { readVariables } from '../packages/themes/src/css-tokens.ts'
import { COLORS, RADII, readTheme, REQUIRED, SYNTAX, type Mode } from '../packages/themes/src/format.ts'
import { exportTheme, importTheme, type ThemeFile } from '../packages/themes/src/import.ts'
import { bootStyle, compile, type Compiled } from '../packages/themes/src/palette.ts'
import { type Preview, type State, type ThemeCard, ThemeLibrary } from '../packages/themes/src/library.ts'
import { MAX_THEMES, ThemeStore } from '../packages/themes/src/store.ts'
import { buildClient } from '../scripts/build-themes.ts'
import { type App, freshEnv, launch, packages, temp } from './helpers.ts'

const engineSource = join(import.meta.dir, '../upstream/dsh-bun/packages')
const file = (value: unknown, name = 'theme.json'): ThemeFile => ({ name, text: typeof value === 'string' ? value : JSON.stringify(value) })
const template = JSON.parse(readFileSync(join(packages, 'themes/template/theme.json'), 'utf8')) as Record<string, any>
const theme = (more: object = {}): Record<string, unknown> => ({ ...template, id: 'mine', name: 'Mine', ...more })
const dark = { bg: '#101418', surface: '#181e24', accent: '#7cc4ff' }
const light = { bg: '#fafafa', surface: '#ffffff', accent: '#1f5fa8' }
const color = (compiled: Compiled, mode: Mode, name: string): Rgba => parseColor(compiled[mode]?.[name] ?? '') as Rgba

/** Colors as the engine names them, as community themes have them. */
const tokens = (bg: string, text: string): Record<string, string> => ({ '--dsw-alias-bg-base': bg, '--dsw-alias-bg-layer-1': bg, '--dsw-alias-label-primary': text, '--dsw-alias-brand-primary': '#7050c0', '--dsw-radius-md': '6px' })
const rules = (selector: string, values: Record<string, string>): string => `${selector} {\n${Object.entries(values).map(([name, value]) => `  ${name}: ${value} !important;`).join('\n')}\n}\n`

describe('a theme in our format', () => {
  test('needs three colors for each mode, and only what it knows is kept', () => {
    const left: string[] = []
    const read = readTheme(theme({ colors: { dark: { ...dark, glow: 'red' } }, syntax: { dark: { keyword: 'rgb(255 0 0)', x: '#fff' } }, radius: { sm: '8px', md: '40px' }, tokens: { dark: { '--dsw-alias-link': 'oklch(0.8 0.1 200)', '--other': '#fff' } }, script: 'x' }), entry => left.push(entry))
    expect(read.colors).toEqual({ dark })
    expect(read.syntax).toEqual({ dark: { keyword: '#ff0000' } })
    expect(read.radius).toEqual({ sm: '8px' })
    expect(read.tokens?.dark?.['--dsw-alias-link']).toMatch(/^#[\da-f]{6}$/u)
    expect(read).not.toHaveProperty('script')
    expect(left.sort()).toEqual(['colors.dark.glow', 'radius.md', 'syntax.dark.x', 'tokens.dark.--other'])
    expect(() => readTheme(theme({ colors: { dark: { bg: '#000' } } }))).toThrow('surface, accent')
    expect(() => readTheme(theme({ colors: {} }))).toThrow('no colors')
    expect(() => readTheme({ ...theme(), format: 'other' })).toThrow('bundsh-theme/v1')
  })

  test('keeps no text of a value, so nothing can be hidden behind a color', () => {
    const { theme: read, compiled } = importTheme([file(theme({
      name: 'A‮</style><script>', colors: { dark: { ...dark, text: '#eeeeee;}</style><script>alert(1)</script>', muted: '#aaaaaa;background:url(https://evil.example)', border: 'image-set("https://evil.example/a.png" 1x)', hover: 'u\\72l(https://evil.example)', selected: 'var(--x)' } },
      tokens: { dark: { '--dsw-alias-link': 'url(https://evil.example)', '--dsw-alias-a}body{x': '#fff' } },
    }))])
    expect(JSON.stringify({ ...read, name: '' })).not.toMatch(/evil|url|script|\}body/u)
    expect(bootStyle(compiled)).not.toMatch(/evil|url|<|\/\*/u)
    for (const value of Object.values(compiled.dark ?? {})) expect(value).toMatch(/^(?:#[\da-f]{6}(?:[\da-f]{2})?|\d+(?:\.\d+)?px)$/u)
  })

  test('is refused when its text cannot be read, also through a single token', () => {
    expect(() => importTheme([file(theme({ colors: { dark: { ...dark, text: '#20262c' } } }))])).toThrow('cannot be read')
    expect(() => importTheme([file(theme({ colors: { dark }, tokens: { dark: { '--dsw-alias-label-primary': '#101418' } } }))])).toThrow('cannot be read')
  })

  test('has its signals, buttons and code moved until they can be read, and says so', () => {
    const { compiled, notes } = importTheme([file(theme({ colors: { light: { ...light, danger: '#fff0f0', 'on-accent': '#1f5fa8' } }, syntax: { light: { string: '#ffffcc' } } }))])
    const page = color(compiled, 'light', '--dsw-alias-bg-base')
    expect(contrast(color(compiled, 'light', '--dsw-alias-state-error-primary'), page)).toBeGreaterThanOrEqual(3)
    expect(contrast(color(compiled, 'light', '--dsw-alias-label-primary-foreground'), color(compiled, 'light', '--dsw-alias-button-primary-fill'))).toBeGreaterThanOrEqual(3)
    expect(contrast(color(compiled, 'light', '--shiki-token-string'), color(compiled, 'light', '--dsw-alias-markdown-code-block'))).toBeGreaterThanOrEqual(3)
    expect(notes.join()).toContain('changed to stay readable')
  })

  test('the template, the schema and the reader say the same', () => {
    const { theme: read, notes } = importTheme([file(template)])
    expect(Object.keys(read.colors)).toEqual(['light', 'dark'])
    expect(notes).toEqual([])
    const schema = JSON.parse(readFileSync(join(packages, 'themes/template/schema.json'), 'utf8')) as Record<string, any>
    expect(Object.keys(schema.$defs.colors.properties).sort()).toEqual([...COLORS].sort())
    expect(schema.$defs.colors.required.sort()).toEqual([...REQUIRED].sort())
    expect(Object.keys(schema.$defs.syntax.properties).sort()).toEqual([...SYNTAX].sort())
    expect(Object.keys(schema.properties.radius.properties).sort()).toEqual([...RADII].sort())
  })
})

describe('themes made for others', () => {
  test('DSH Theme: tokens are read, and what cannot come along is named', () => {
    const { theme: read, compiled, source, notes } = importTheme([file({ format: 'dsh-theme-plugin/v1', id: 'Night Sky', name: { zh: '夜', en: 'Night' }, tokens: { dark: tokens('#101020', '#eeeeff') }, background: { image: 'a.png' }, client: 'client.js', styles: ['a.css'] })])
    expect(read).toMatchObject({ id: 'night-sky', name: 'Night', radius: { md: '6px' } })
    expect(compiled.dark?.['--dsw-alias-bg-base']).toBe('#101020')
    expect(compiled.light).toBeUndefined()
    expect(source).toContain('DSH Theme')
    expect(notes.join()).toMatch(/wallpaper.*scripts.*stylesheets.*dark mode only/su)
  })

  test('.omd-skin.json: common colors count for both modes', () => {
    const { compiled, theme: read, notes } = importTheme([file({ name: 'Omd', tokens: { common: { accent: '#7050c0', 'radius-control': '7px', 'font-ui': 'Comic' }, light: { bg: '#ffffff', surface: '#f6f6f6' }, dark: { bg: '#111111', surface: '#1c1c1c', accent: 'var(--omd-link)', link: '#b9a4ff' } }, css: 'body{color:red}', layout: { x: 1 } }, 'a.omd-skin.json')])
    expect(compiled.light?.['--dsw-alias-brand-primary']).toBe('#7050c0')
    expect(compiled.dark?.['--dsw-alias-brand-primary']).toBe('#b9a4ff')
    expect(read.radius?.sm).toBe('7px')
    expect(notes.join()).toMatch(/style rules.*layout.*fonts/su)
  })

  test('a Dream Skin pack and a plain list of tokens', () => {
    expect(importTheme([file({ format: 'dsh-dream-skin/pack', manifest: { name: 'Dream', colorScheme: 'dark', tokens: tokens('#0b0b12', '#ffffff') } })]).compiled.dark?.['--dsw-alias-bg-base']).toBe('#0b0b12')
    const list = Object.fromEntries(Object.entries(tokens('#ffffff', '#111111')).map(([name, value]) => [name, name.includes('bg') ? { light: value, dark: '#111111' } : name.includes('label') ? { light: value, dark: '#ffffff' } : value]))
    const { compiled } = importTheme([file({ label: 'List', tokens: list })])
    expect([compiled.light?.['--dsw-alias-bg-base'], compiled.dark?.['--dsw-alias-bg-base']]).toEqual(['#ffffff', '#111111'])
  })

  test('Skin Center: only the tokens of the page itself count, in the mode they are for', () => {
    const css = `@import url("https://evil.example/a.css");\n/* } body { --dsw-alias-bg-base: red } */\n${rules(':root', { ...tokens('var(--paper)', '#222222'), '--paper': '#fbfaf5' })}${rules('body[data-ds-dark-theme]', tokens('#14130f', '#f5f0e0'))}
${rules('.sidebar', tokens('#ff0000', '#00ff00'))}@media (max-width: 600px) { ${rules(':root', tokens('#00ff00', '#ff0000'))} }\n.x::before { content: "}"; background: url(https://evil.example/b.png) }`
    const { compiled, theme: read, notes } = importTheme([file({ skinManifestVersion: 1, id: 'paper', name: 'Paper', license: 'CC BY-NC-SA 4.0', contributes: { backgroundMedia: ['a.png'] } }, 'skin.json'), file(css, 'skin.css')])
    expect([compiled.light?.['--dsw-alias-bg-base'], compiled.dark?.['--dsw-alias-bg-base']]).toEqual(['#fbfaf5', '#14130f'])
    expect(read).toMatchObject({ id: 'paper', name: 'Paper', license: 'CC BY-NC-SA 4.0' })
    expect(JSON.stringify(read)).not.toContain('evil')
    expect(notes.join()).toMatch(/style rules.*wallpaper/su)
    // The JSON file alone has no colors.
    expect(() => importTheme([file({ skinManifestVersion: 1, name: 'Paper' }, 'skin.json')])).toThrow('skin.css')
    // The stylesheet alone is enough, and one set of colors belongs to the mode it looks like.
    expect(Object.keys(importTheme([file(rules(':root', tokens('#14130f', '#f5f0e0')), 'night.css')]).compiled)).toEqual(['dark'])
  })

  test('a background that counts on a wallpaper is made solid, on the side where the text can be read', () => {
    const { compiled } = importTheme([file(rules(':root', { ...tokens('rgba(10, 10, 20, 0.2)', '#ffffff') }), 'glass.css')])
    const [mode] = Object.keys(compiled) as Mode[]
    const background = color(compiled, mode as Mode, '--dsw-alias-bg-base')
    expect(background[3]).toBe(1)
    expect(contrast(color(compiled, mode as Mode, '--dsw-alias-label-primary'), background)).toBeGreaterThanOrEqual(4.5)
  })

  test('says what is wrong with a file that is none of these', () => {
    const refused: [ThemeFile[], string][] = [
      [[], 'nothing to import'], [[file('  ')], 'nothing to import'], [[file('PK\u0003\u0004', 'a.zip')], 'ZIP'], [[file('{ "a": ')], 'not valid JSON'], [[file({ a: 1 })], 'not a theme format'],
      [[file(template), file(template)], 'one theme at a time'], [[file('body { color: red }', 'a.css')], 'no background and text color'], [[file(`/*${'x'.repeat(2 * 1024 * 1024)}*/`, 'a.css')], '2 MB'],
    ]
    for (const [files, message] of refused) expect(() => importTheme(files), message).toThrow(message)
  })

  test('takes linear time on long lines', () => {
    const size = 200_000
    const long = ['a', '{', '}', '(', ' ', '"', '/*', 'body{', 'body,', '--dsw-alias-a:', 'var(', ';', '\\', '@layer{', ':root{--dsw-alias-bg-base:var(--dsw-alias-bg-base);'].map(part => part.repeat(Math.ceil(size / part.length)))
    for (const text of [...long, `:root{${long[0]}`, `:root{--dsw-alias-bg-base:${long[10]}`, `{ ${long[4]}`, `:root{${Array.from({ length: 5000 }, (_, i) => `--dsw-alias-a${i}:var(--dsw-alias-a${i + 1})`).join(';')}}`]) {
      const start = performance.now()
      try { importTheme([file(text, 'long.css')]) } catch {}
      expect(performance.now() - start, text.slice(0, 40)).toBeLessThan(1500)
    }
  })

  test('an exported theme comes back the same, from both formats', () => {
    const read = readTheme(theme({ syntax: { dark: { keyword: '#ff9999' } }, radius: { sm: '8px' } }))
    expect(importTheme([file(exportTheme(read, 'bundsh-theme/v1'))]).theme).toEqual(read)
    const other = JSON.parse(exportTheme(read, 'dsh-theme-plugin/v1')) as Record<string, any>
    expect(other).toMatchObject({ format: 'dsh-theme-plugin/v1', id: 'mine', name: 'Mine' })
    expect(importTheme([file(other)]).compiled).toEqual(compile(read))
  })
})

describe('the themes that come with bundsh', () => {
  test.each(BUILTIN.map(entry => [entry.id, entry] as const))('%s is valid, has both modes, and its text has a good contrast', (_, entry) => {
    expect(readTheme(entry)).toEqual(entry)
    const notes: string[] = []
    const compiled = compile(entry, note => notes.push(note))
    expect(Object.keys(compiled)).toEqual(['light', 'dark'])
    expect(notes.filter(note => note.includes('low contrast'))).toEqual([])
  })

  test('every token that we write is one that the engine has', () => {
    const sheets = [...new Bun.Glob('client/ui-theme/src/**/*.css').scanSync(engineSource)].map(path => readFileSync(join(engineSource, path), 'utf8')).join('\n')
    const known = new Set([...sheets.matchAll(/(--(?:dsw|shiki)-[a-z\d-]+)\s*:/gu)].map(match => match[1]))
    const written = new Set(BUILTIN.flatMap(entry => Object.values(compile({ ...entry, radius: Object.fromEntries(RADII.map(size => [size, '4px'])) })).flatMap(values => Object.keys(values))))
    expect([...written].filter(name => !known.has(name))).toEqual([])
  })
})

test('the browser packages name only colors that the engine has, so that a theme reaches them', () => {
  const sheets = [...new Bun.Glob('**/src/**/*.{css,ts,tsx}').scanSync({ cwd: engineSource, followSymlinks: false })].filter(path => !path.includes('node_modules')).map(path => readFileSync(join(engineSource, path), 'utf8')).join('\n')
  const known = new Set([...sheets.matchAll(/(--dsw-alias-[a-z\d-]+)['"]?\s*[:\]]/gu)].map(match => match[1]))
  for (const name of ['providers', 'skills-manager', 'themes', 'thinking', 'model-switch', 'kanban']) {
    const used = new Set([...readFileSync(join(packages, name, 'lib/client.js'), 'utf8').matchAll(/var\((--dsw-alias-[a-z\d-]+)/gu)].map(match => match[1]))
    expect([...used].filter(token => !known.has(token)), name).toEqual([])
  }
})

test('the page uses only components that the engine has', () => {
  const folder = join(packages, 'themes/src/client')
  const parts = new Set(readdirSync(folder).flatMap(name => [...readFileSync(join(folder, name), 'utf8').matchAll(/<ui\.(\w+)/gu)].map(match => match[1]!)))
  const index = readFileSync(join(packages, '../upstream/dsh-bun/packages/client/ui-primitives/src/client/index.ts'), 'utf8')
  const exported = new Set([...index.matchAll(/^export \{([^}]*)\}/gmu)].flatMap(match => match[1]!.split(',').map(name => name.trim())))
  expect([...parts].sort()).toEqual(['Button', 'Modal'])
  expect([...parts].filter(name => !exported.has(name))).toEqual([])
})

test('packages/themes/lib/client.js matches its source', async () => {
  const out = temp()
  expect(readFileSync(join(packages, 'themes/lib/client.js'), 'utf8')).toBe(readFileSync(await buildClient(out), 'utf8'))
})

describe('the store', () => {
  test('a theme that the user saved before we had one with that id stays theirs, and ours is back once it is gone', async () => {
    const store = new ThemeStore(temp())
    const library = new ThemeLibrary(store)
    const mine = theme({ id: 'dracula', name: 'My Dracula' })
    await store.save(readTheme(mine))
    await library.select('dracula')
    const cards = (): string[] => library.list().filter(({ id }) => id === 'dracula').map(({ name, origin }) => `${origin}:${name}`)
    expect(cards()).toEqual(['user:My Dracula'])
    expect(library.state().active).toEqual(compile(readTheme(mine)))
    expect(library.export('dracula', 'bundsh-theme/v1').text).toContain('My Dracula')
    expect(library.inspect([file(mine)])).toMatchObject({ replaces: true, card: { id: 'dracula' } })
    await library.remove('dracula')
    expect(cards()).toEqual(['builtin:Dracula'])
    expect(library.inspect([file(mine)])).toMatchObject({ replaces: false, card: { id: 'my-dracula' } })
  })

  test('ignores what is broken, and stops at its limit', async () => {
    const home = temp()
    const store = new ThemeStore(home)
    expect([store.list(), store.selected()]).toEqual([[], undefined])
    await store.save(readTheme(theme()))
    writeFileSync(join(home, 'themes/broken.theme.json'), '{')
    writeFileSync(join(home, 'themes/state.json'), '{"selected":"../../x"}')
    expect(store.list().map(({ id }) => id)).toEqual(['mine'])
    expect(store.selected()).toBeUndefined()
    expect(store.read('../themes/mine')).toBeUndefined()
    await expect(store.remove('../x')).rejects.toThrow('no such theme')
    for (let i = 2; i < MAX_THEMES; i++) writeFileSync(join(home, `themes/t${i}.theme.json`), '{}')
    await expect(store.save(readTheme(theme({ id: 'more' })))).rejects.toThrow('200 themes')
    // Replacing one is still possible.
    await store.save(readTheme(theme({ name: 'Again' })))
    expect(store.read('mine')?.name).toBe('Again')
  })
})

interface Client {
  page(): Promise<string>
  state(): Promise<State>
  post<T>(path: string, body: unknown, headers?: Record<string, string>): Promise<{ status: number; ok: boolean; data: T; error: string }>
}
async function use(app: App, work: (client: Client) => Promise<void>): Promise<void> {
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const at = (path: string): URL => new URL(path, url)
    expect((await fetch(at('/api/bundsh-themes/state'))).status).toBe(401)
    await work({
      page: async () => (await fetch(at('/'), { headers: { cookie } })).text(),
      state: async () => ((await (await fetch(at('/api/bundsh-themes/state'), { headers: { cookie } })).json()) as { data: State }).data,
      post: async (path, body, headers = {}) => {
        const response = await fetch(at(`/api/bundsh-themes/${path}`), { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-bundsh-themes': '1', ...headers }, body: JSON.stringify(body) })
        const text = await response.text()
        // The engine refuses some requests by itself, in plain words.
        return { status: response.status, ...(text.startsWith('{') ? JSON.parse(text) : { ok: false, error: text }) as { ok: boolean; data: never; error: string } }
      },
    })
  } finally {
    await app.stop()
  }
}

test.concurrent('in the engine: nothing changes until a theme is chosen, and the choice outlives a restart', async () => {
  const env = freshEnv()
  const folder = join(env.BUNDSH_HOME as string, 'themes')
  await use(launch({ env }), async ({ page, state, post }) => {
    const html = await page()
    expect(html).toContain('"id":"@bundsh/themes"')
    expect(html).not.toContain('bundsh-themes-boot')
    expect(await state()).toMatchObject({ selected: null, active: null })
    expect((await state()).themes.map(({ id, origin }) => `${origin}:${id}`)).toEqual(BUILTIN.map(({ id }) => `builtin:${id}`))
    expect(existsSync(folder)).toBe(false)

    // Looking at a theme keeps nothing.
    const preview = await post<Preview>('inspect', { files: [file(theme())] })
    expect(preview.data).toMatchObject({ card: { id: 'mine', name: 'Mine' }, replaces: false, source: 'bundsh theme' })
    expect(existsSync(folder)).toBe(false)

    expect((await post<ThemeCard>('import', { files: [file(theme())] })).data.id).toBe('mine')
    expect((await post<Preview>('inspect', { files: [file(theme())] })).data.replaces).toBe(true)
    expect((await post<{ active: Compiled }>('select', { id: 'mine' })).data.active.dark?.['--dsw-alias-bg-base']).toBe(template.colors.dark.bg)
    expect(await page()).toContain('<style id="bundsh-themes-boot">')
  })
  await use(launch({ env }), async ({ page, state, post }) => {
    expect((await state()).selected).toBe('mine')
    expect(await page()).toContain(`--dsw-alias-bg-base:${template.colors.dark.bg}`)
    const exported = (await post<{ name: string; text: string }>('export', { id: 'mine', format: 'dsh-theme-plugin/v1' })).data
    expect(JSON.parse(exported.text)).toMatchObject({ format: 'dsh-theme-plugin/v1', id: 'mine' })
    // A copy of one of ours gets an id of its own.
    const nord = (await post<{ text: string }>('export', { id: 'nord', format: 'bundsh-theme/v1' })).data
    expect((await post<ThemeCard>('import', { files: [file(nord.text)] })).data.id).toBe('my-nord')

    expect((await post('delete', { id: 'mine' })).ok).toBe(true)
    expect(await state()).toMatchObject({ selected: null, active: null })
    expect(await page()).not.toContain('bundsh-themes-boot')
    expect(readdirSync(folder).filter(name => name.endsWith('.theme.json'))).toEqual(['my-nord.theme.json'])
  })
}, 90_000)

test.concurrent('in the engine: refuses other sites, bad files and unknown themes, and changes nothing', async () => {
  const env = freshEnv()
  await use(launch({ env }), async ({ state, post }) => {
    expect((await post('select', { id: 'nord' }, { 'x-bundsh-themes': '' })).status).toBe(403)
    expect((await post('select', { id: 'nord' }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post('select', { id: 'nord' }, { 'content-type': 'text/plain' })).status).toBe(415)
    for (const [path, body, error] of [
      ['select', { id: 'none' }, 'no such theme'], ['delete', { id: 'nord' }, 'no such theme'], ['delete', { id: '../../settings' }, 'no such theme'], ['export', { id: 'nord', format: 'zip' }, 'no such format'],
      ['import', { files: [] }, '1 to 10 files'], ['import', { files: [file({ a: 1 })] }, 'not a theme format'], ['import', { files: [file(theme({ colors: { dark: { ...dark, text: dark.bg } } }))] }, 'cannot be read'],
      ['import', { files: [file(' '.repeat(5 * 1024 * 1024))] }, '2 MB'],
    ] as const) {
      const answer = await post(path, body)
      expect(answer, path).toMatchObject({ status: 400, ok: false })
      expect(answer.error).toContain(error)
    }
    expect((await state()).selected).toBeNull()
    expect(existsSync(join(env.BUNDSH_HOME as string, 'themes'))).toBe(false)
  })
}, 60_000)

test.concurrent('in the engine: another plugin can add themes, which are checked like an import', async () => {
  const env = freshEnv()
  const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/theme')
  mkdirSync(plugin, { recursive: true })
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/theme", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  writeFileSync(join(plugin, 'index.js'), `
    export const name = 'fixture-theme'
    export function apply(outer) { outer.inject(['bundshThemes'], (ctx) => {
      const good = ${JSON.stringify(theme({ id: 'from-plugin' }))}
      ctx.effect(() => ctx.bundshThemes.register(good))
      const errors = [{ ...good, id: 'nord' }, good, { ...good, id: 'x', colors: {} }].map((bad) => { try { ctx.bundshThemes.register(bad); return 'none' } catch (error) { return error.message } })
      console.log('fixture theme: ' + JSON.stringify({ errors, ids: ctx.bundshThemes.list().map(entry => entry.id) }) + ' end')
    }) }`)
  const patch = join(temp(), 'patch.yml')
  writeFileSync(patch, JSON.stringify([{ insert: [{ id: 'fixture-theme', name: '@fixture/theme' }] }]))
  const app = launch({ env, args: ['--patch', patch] })
  await use(app, async ({ state, post }) => {
    // The service may come after the page does.
    await app.until('fixture theme:')
    const { errors, ids } = JSON.parse(/fixture theme: (.*) end/u.exec(app.stdout() + app.stderr())?.[1] ?? '{}') as { errors: string[]; ids: string[] }
    expect(errors).toEqual([expect.stringContaining('"nord" already'), expect.stringContaining('"from-plugin" already'), expect.stringContaining('no colors')])
    expect(ids).toContain('from-plugin')
    expect((await state()).themes.find(({ id }) => id === 'from-plugin')).toMatchObject({ origin: 'plugin', modes: ['light', 'dark'] })
    expect((await post<{ active: Compiled }>('select', { id: 'from-plugin' })).ok).toBe(true)
    expect((await post('delete', { id: 'from-plugin' })).ok).toBe(false)
  })
}, 60_000)

test('readVariables handles standalone and value-bearing dark selectors without corrupting light mode', () => {
  const vars = readVariables(`
    :root { --bg: #ffffff; }
    [data-ds-dark-theme] { --bg: #111111; }
    body[data-ds-dark-theme="true"] { --fg: #eeeeee; }
    :root[data-theme="dark"] { --ignored: #222222; }
  `)
  expect(vars.light.get('--bg')).toBe('#ffffff')
  expect(vars.light.get('--fg')).toBeUndefined()
  expect(vars.light.get('--ignored')).toBeUndefined()
  expect(vars.dark.get('--bg')).toBe('#111111')
  expect(vars.dark.get('--fg')).toBe('#eeeeee')
})

test('compile repairs unreadable --dsw-alias-label-on-color against primary button fill', () => {
  const compiled = compile(readTheme({
    ...theme(),
    colors: { light: { ...light, accent: '#1f5fa8', 'on-accent': '#1f5fa8' } },
  }))
  expect(contrast(color(compiled, 'light', '--dsw-alias-label-on-color'), color(compiled, 'light', '--dsw-alias-button-primary-fill'))).toBeGreaterThanOrEqual(3)
})

test('a long run of spaces in a stylesheet takes no time, and !important is left out', () => {
  const start = performance.now()
  expect(readVariables(`:root { --bg: a${' '.repeat(200_000)}b; --fg: #fff  !IMPORTANT; }`).light).toEqual(new Map([['--fg', '#fff']]))
  expect(performance.now() - start).toBeLessThan(1000)
})

test('an approval prompt can be read: its command and description stand on the message box, not on the page', () => {
  const card = '--dsw-specific-input-major'
  const compiled = compile(readTheme({
    ...theme(),
    colors: { dark: { bg: '#000000', surface: '#0a0a0a', accent: '#7cc4ff', text: '#ffffff', muted: '#767676' } },
    tokens: { dark: { [card]: '#767676', '--dsw-alias-label-tertiary': '#767676' } },
  }))
  // Only a few grays can be read on both the page and the card, and the main text is one of them.
  const between = compile(readTheme({
    ...theme(),
    colors: { dark: { bg: '#000000', surface: '#0a0a0a', accent: '#7cc4ff', text: '#5e5e5e', muted: '#101010' } },
    tokens: { dark: { [card]: '#b4b4b4' } },
  }))
  for (const entry of [compiled, between]) {
    for (const label of ['primary', 'secondary', 'tertiary']) expect(contrast(color(entry, 'dark', `--dsw-alias-label-${label}`), color(entry, 'dark', card))).toBeGreaterThanOrEqual(3)
  }
})
