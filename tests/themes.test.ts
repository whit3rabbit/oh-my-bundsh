import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { BUILTIN } from '../packages/themes/src/builtin.ts'
import { unpack } from '../packages/themes/src/bundle.ts'
import { BUILTIN_ANIMATIONS, BUILTIN_ATLAS } from '../packages/themes/src/animations.ts'
import { ANIMATIONS, DEFAULT, EFFECTS, FITS, HIGHEST_FPS, MOST_BLUR, OVERLAYS, readAtlas, readChoice, sceneOf, type Atlas, type Choice } from '../packages/themes/src/background.ts'
import { planFrames } from '../packages/themes/src/client/convert.ts'
import { contrast, mix, parseColor, strongest, type Rgba } from '../packages/themes/src/color.ts'
import { readVariables } from '../packages/themes/src/css-tokens.ts'
import { COLORS, RADII, readTheme, REQUIRED, SYNTAX, type Mode } from '../packages/themes/src/format.ts'
import { exportTheme, importTheme, type ThemeFile } from '../packages/themes/src/import.ts'
import { bootStyle, compile, type Compiled } from '../packages/themes/src/palette.ts'
import { checkPicture, idOf, LARGEST_PICTURE, pictureOf } from '../packages/themes/src/pictures.ts'
import { type Preview, type State, type ThemeCard, ThemeLibrary } from '../packages/themes/src/library.ts'
import { MAX_THEMES, ThemeStore } from '../packages/themes/src/store.ts'
import { buildClient } from '../scripts/build-themes.ts'
import { type App, freshEnv, launch, packages, temp } from './helpers.ts'
import { makeZip, type ZipEntry } from './make-zip.ts'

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
    const { background } = schema.$defs
    expect(background.properties.effect.enum).toEqual([...EFFECTS])
    expect(background.properties.overlay.enum).toEqual([...OVERLAYS])
    expect(background.properties.fit.enum).toEqual([...FITS])
    expect(background.properties.blur.maximum).toBe(MOST_BLUR)
    expect(background.properties.animation.properties.fps.maximum).toBe(HIGHEST_FPS)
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
      [[], 'nothing to import'], [[file('  ')], 'nothing to import'], [[file('PK\u0003\u0004', 'theme')], 'does not end in .zip'], [[file('{ "a": ')], 'not valid JSON'], [[file({ a: 1 })], 'not a theme format'],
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

/** A PNG of one color. */
function png(width: number, height: number, [r, g, b]: number[] = [200, 80, 40], extra?: string): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
    size.writeUInt32BE(data.length)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([size, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width)
  head.writeUInt32BE(height, 4)
  head.set([8, 2], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: width }, () => Buffer.from([r ?? 0, g ?? 0, b ?? 0])))])
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), ...extra ? [chunk(extra, Buffer.alloc(8))] : [], chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))])
}
const data = (bytes: Buffer, type = 'image/png'): string => `data:${type};base64,${bytes.toString('base64')}`
const whale = readFileSync(join(engineSource, 'client/ui-brand-official/src/client/assets/breach-atlas.webp'))
const whaleFrames: Atlas = { width: 192, height: 108, columns: 12, frames: 137, fps: 24, ink: true }

describe('backgrounds', () => {
  test('an animation of any size and length is planned within the limits', () => {
    for (const [width, height] of [[1, 1], [16, 4000], [4000, 16], [200, 200], [1920, 1080], [3000, 3000]] as const) {
      for (const seconds of [0.02, 3, 60, 4000]) {
        for (const rate of [0.3, 10, 50]) {
          const plan = planFrames(width, height, seconds, rate)
          expect(() => readAtlas(plan), JSON.stringify([width, height, seconds, rate, plan])).not.toThrow()
        }
      }
    }
    // A short one keeps its rate. A longer one gives up frames before its end.
    expect(planFrames(480, 270, 2, 20)).toMatchObject({ width: 384, height: 216, fps: 20, frames: 40 })
    expect(planFrames(480, 270, 6, 20)).toMatchObject({ fps: 12, frames: 72 })
  })

  test("a picture is known by its bytes, also DeepSeek's own animation", () => {
    expect(pictureOf(png(40, 30))).toEqual({ type: 'image/png', width: 40, height: 30 })
    expect(pictureOf(whale)).toEqual({ type: 'image/webp', width: 2304, height: 1296 })
    // A JPEG whose size stands behind another segment
    expect(pictureOf(Buffer.from(`ffd8ffe00010${'00'.repeat(14)}ffc0001108001e0028${'00'.repeat(20)}`, 'hex'))).toEqual({ type: 'image/jpeg', width: 40, height: 30 })
    const moving = Buffer.concat([Buffer.from('RIFF0000WEBPVP8X0000', 'latin1'), Buffer.from([2, 0, 0, 0, 9, 0, 0, 9, 0, 0]), Buffer.alloc(10)])
    for (const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), Buffer.from('<!doctype html><script>alert(1)</script>'), Buffer.from('GIF89a'.padEnd(40)), png(4, 4, [], 'acTL'), moving, Buffer.alloc(0), Buffer.from('ffd8'.padEnd(80, '0'), 'hex'), Buffer.concat([Buffer.from('ffd8', 'hex'), Buffer.alloc(4_000_000, 0xFF)])]) expect(pictureOf(bad)).toBeUndefined()
  })

  test('a theme brings its pictures itself, and what is wrong with one is named', () => {
    const read = (background: unknown): { background: unknown; left: string[] } => {
      const left: string[] = []
      return { background: readTheme(theme({ colors: { dark }, background: { dark: background } }), entry => left.push(entry)).background?.dark, left }
    }
    const picture = data(png(8, 8))
    expect(read({ picture, overlay: 'rain', strength: 0.5, blur: 8, fit: 'tile', sidebar: { picture } })).toEqual({ background: { picture, overlay: 'rain', strength: 0.5, blur: 8, fit: 'tile', sidebar: { picture } }, left: [] })
    expect(read({ picture, overlay: 'hail' })).toEqual({ background: { picture }, left: ['background.dark.overlay'] })
    expect(read({ animation: { atlas: data(whale, 'image/webp'), ...whaleFrames }, sidebar: 'page' })).toEqual({ background: { animation: { atlas: data(whale, 'image/webp'), ...whaleFrames }, sidebar: 'page' }, left: [] })
    for (const effect of EFFECTS) expect(read({ effect }).background).toEqual({ effect })
    // Only the picture is kept of the text.
    expect(read({ picture: `${picture}");x:url(//evil` }).background).toEqual({ picture: expect.stringMatching(/^data:image\/png;base64,[\w+/]+=*$/u) })
    for (const bad of ['https://example.com/a.png', '//example.com/a.png', '../a.png', '/etc/passwd', 'a'.repeat(64), data(Buffer.from('<svg/>'.padEnd(60)), 'image/svg+xml'), data(Buffer.from('<html>'.padEnd(60))), 7]) {
      expect(read({ picture: bad })).toEqual({ background: undefined, left: [expect.stringContaining('background.dark.picture')] })
      expect(read({ effect: 'dots', sidebar: { picture: bad } })).toEqual({ background: { effect: 'dots' }, left: [expect.stringContaining('background.dark.sidebar')] })
    }
    const frames = (more: object): string => read({ animation: { atlas: data(whale, 'image/webp'), ...whaleFrames, ...more } }).left.join()
    expect(frames({ columns: 11 })).toContain('size that its frames need')
    expect(frames({ width: 400, height: 300 })).toContain('384 x 216')
    expect(frames({ frames: 500 })).toContain('24 MB')
    for (const wrong of [{ fps: 60 }, { frames: 1e9 }, { columns: 0 }, { width: 1.5 }, { height: '9' }]) expect(frames(wrong)).toContain('in their limits')
    expect(read({ effect: 'rain' }).left).toEqual(['background.dark.effect'])
    expect(read({ effect: 'dots', strength: 2, blur: -1, fit: 'x', url: 'y' })).toEqual({ background: { effect: 'dots' }, left: ['background.dark.strength', 'background.dark.blur', 'background.dark.fit', 'background.dark.url'] })
    // A background needs colors to stand on.
    expect(readTheme(theme({ colors: { dark }, background: { light: { effect: 'dots' } } })).background).toBeUndefined()
  })

  test('comes back the same from our own export, and is not in the one for DSH Theme', () => {
    const read = readTheme(theme({ background: { dark: { picture: data(png(8, 8)), overlay: 'snow', sidebar: 'page' }, light: { effect: 'waves' } } }))
    expect(importTheme([file(exportTheme(read, 'bundsh-theme/v1'))]).theme).toEqual(read)
    expect(exportTheme(read, 'dsh-theme-plugin/v1')).not.toContain('data:image')
  })

  test('wallpapers of both kinds of skins are read from the file or from those selected with it', () => {
    const css = file(rules(':root', tokens('#ffffff', '#111111')) + rules("[data-ds-dark-theme]", tokens('#101010', '#eeeeee')), 'skin.css')
    const picture = data(png(8, 8))
    const night: ThemeFile = { name: 'night.PNG', text: picture }
    const media = (src: string, type = 'image'): object => ({ light: { type, src, scrim: 0.2 }, dark: { type, src, scrim: 0.2 } })
    const skins: ((background: object, more: ThemeFile[]) => ReturnType<typeof importTheme>)[] = [
      (background, more) => importTheme([file({ format: 'dsh-theme-plugin/v1', id: 'x', name: 'X', tokens: { light: tokens('#ffffff', '#111111'), dark: tokens('#101010', '#eeeeee') }, background }), ...more]),
      (backgroundMedia, more) => importTheme([file({ skinManifestVersion: 2, id: 'x', name: 'X', contributes: { stylesheet: 'skin.css', backgroundMedia } }), css, ...more]),
    ]
    for (const skin of skins) {
      const both = { light: { picture, sidebar: 'page' }, dark: { picture, sidebar: 'page' } }
      expect(skin(media(picture), []).theme.background).toEqual(both as never)
      expect(skin(media('assets/night.png'), [night])).toMatchObject({ theme: { background: both } })
      expect(skin(media('assets/night.png'), [night]).notes.join()).not.toContain('wallpaper')
      for (const [src, type, note] of [['assets/night.png', 'image', 'Select night.png together'], ['a/b.mp4', 'video', 'is a video'], ['a/b.svg', 'image', 'is an SVG'], ['https://example.com/a.png', 'image', 'on a website'], [data(Buffer.from('GIF89a'.padEnd(60))), 'image', 'not a still']] as const) {
        const { theme: { background }, notes } = skin(media(src, type), [])
        expect(background).toBeUndefined()
        expect(notes.join()).toContain(note)
      }
    }
  })

  test('text stays readable on every pixel, in all of our themes', () => {
    for (const entry of BUILTIN) {
      const compiled = compile(entry)
      for (const mode of ['light', 'dark'] as const) {
        const [bg, text, muted] = ['bg-base', 'label-primary', 'label-secondary'].map(name => color(compiled, mode, `--dsw-alias-${name}`)) as [Rgba, Rgba, Rgba]
        const texts = [{ color: text, least: 4.5 }, { color: muted, least: 3 }]
        for (const [low, high] of [['#000000', '#ffffff'], ['#203040', '#506070'], ['#a08060', '#f0e0d0']].map(pair => pair.map(value => parseColor(value) as Rgba) as [Rgba, Rgba])) {
          const most = strongest(bg, [low, high], texts)
          expect(most).toBeGreaterThan(0.1)
          for (let step = 0; step <= 10; step++) {
            const pixel = mix(bg, mix(low, high, step / 10), most)
            expect(contrast(text, pixel)).toBeGreaterThanOrEqual(4.5)
            expect(contrast(muted, pixel)).toBeGreaterThanOrEqual(3)
          }
        }
      }
    }
  })

  test("the user's choice comes before the theme's, and changes nothing by default", () => {
    const theirs = { page: { effect: 'waves' }, sidebar: 'page', strength: 0.3 } as const
    expect(sceneOf(DEFAULT)).toEqual({ sidebar: 'plain', motion: 'once', strength: 0.8, blur: 0, fit: 'cover' })
    expect(sceneOf(DEFAULT, theirs)).toMatchObject(theirs)
    expect(sceneOf({ ...DEFAULT, page: 'none' }, theirs)).toEqual({ sidebar: 'plain', motion: 'once', strength: 0.3, blur: 0, fit: 'cover' })
    expect(sceneOf({ ...DEFAULT, page: 'effect', effect: 'dots', sidebar: 'plain', strength: 1 }, theirs)).toMatchObject({ page: { effect: 'dots' }, sidebar: 'plain', strength: 1 })
    expect(sceneOf({ ...DEFAULT, page: 'animation', animation: 'tide' }, theirs, BUILTIN_ANIMATIONS)).toMatchObject({ page: { picture: BUILTIN_ANIMATIONS.tide } })
    expect(readChoice({ ...DEFAULT, page: 'animation', animation: 'orbit' })).toEqual({ ...DEFAULT, page: 'animation', animation: 'orbit' })
    expect(readChoice({ ...DEFAULT, page: 'effect', effect: 'aurora', overlay: 'flares' })).toEqual({ ...DEFAULT, page: 'effect', effect: 'aurora', overlay: 'flares' })
    expect(readChoice({ ...DEFAULT, overlay: 'none' })).toEqual({ ...DEFAULT, overlay: 'none' })
    expect(sceneOf({ ...DEFAULT, page: 'effect', effect: 'aurora' }, { overlay: 'rain' })).toMatchObject({ page: { effect: 'aurora' }, overlay: 'rain' })
    expect(sceneOf({ ...DEFAULT, page: 'effect', effect: 'aurora', overlay: 'none' }, { overlay: 'rain' })).not.toHaveProperty('overlay')
    expect(sceneOf({ ...DEFAULT, page: 'none', overlay: 'rain' })).not.toHaveProperty('overlay')
    for (const bad of [{}, { ...DEFAULT, page: 'x' }, { ...DEFAULT, page: 'picture' }, { ...DEFAULT, page: 'effect' }, { ...DEFAULT, page: 'animation' }, { ...DEFAULT, page: 'animation', animation: 'unknown' }, { ...DEFAULT, overlay: 'hail' }, { ...DEFAULT, sidebar: 'picture' }, { ...DEFAULT, strength: 3 }, { ...DEFAULT, picture: { id: '../../state.json' } }, { ...DEFAULT, sidebarPicture: { id: 'a'.repeat(64), atlas: whaleFrames } }]) expect(() => readChoice(bad)).toThrow()
  })

  test('built-in animated backgrounds match DeepSeek atlas format and are served by id', () => {
    const library = new ThemeLibrary(new ThemeStore(temp()))
    const state = library.state()
    expect(Object.keys(state.animations).sort()).toEqual([...ANIMATIONS].sort())
    let total = 0
    for (const name of ANIMATIONS) {
      const pic = state.animations[name]
      expect(pic.id).toMatch(/^[a-f\d]{64}$/u)
      expect(pic.atlas).toEqual(BUILTIN_ATLAS)
      const bytes = readFileSync(join(packages, 'themes/backgrounds', `${name}.webp`))
      total += bytes.length
      expect(bytes.length).toBeLessThan(300 * 1024)
      expect(pictureOf(bytes)).toEqual({ type: 'image/webp', width: 2304, height: 864 })
      expect(() => checkPicture(bytes, BUILTIN_ATLAS)).not.toThrow()
      expect(library.picture(pic.id)?.bytes.equals(bytes)).toBe(true)
    }
    expect(total).toBeLessThan(800 * 1024)
  })

  test('pictureOf distinguishes real APNG acTL chunks from IDAT bytes and handles JPEG standalone markers', () => {
    // Craft a still PNG whose raw IDAT chunk happens to contain the ASCII sequence "acTL".
    const chunk = (type: string, data: Buffer): Buffer => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
      const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
      size.writeUInt32BE(data.length)
      sum.writeUInt32BE(crc32(body))
      return Buffer.concat([size, body, sum])
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(12, 0)
    head.writeUInt32BE(8, 4)
    head.set([8, 2], 8)
    const idatWithActl = Buffer.concat([Buffer.from('xxacTLyy', 'latin1'), Buffer.alloc(20)])
    const stillWithActlBytes = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', idatWithActl), chunk('IEND', Buffer.alloc(0))])
    expect(pictureOf(stillWithActlBytes)).toEqual({ type: 'image/png', width: 12, height: 8 })
    // Real APNG chunk before IDAT must still be rejected.
    expect(pictureOf(png(12, 8, [10, 20, 30], 'acTL'))).toBeUndefined()

    // JPEG with TEM (0x01) and RST0 (0xD0) standalone markers before SOF0.
    const jpegWithStandalone = Buffer.from(`ffd8ff01ffd0ffc0001108001e0028${'00'.repeat(20)}`, 'hex')
    expect(pictureOf(jpegWithStandalone)).toEqual({ type: 'image/jpeg', width: 40, height: 30 })
    // JPEG reaching SOS (0xDA) before any SOF returns undefined.
    const jpegSosFirst = Buffer.from(`ffd8ffda0008${'00'.repeat(20)}ffc0001108001e0028${'00'.repeat(10)}`, 'hex')
    expect(pictureOf(jpegSosFirst)).toBeUndefined()
  })

  test('readTheme reports ignored mutually exclusive background keys', () => {
    const left: string[] = []
    const picture = data(png(8, 8))
    const parsed = readTheme(theme({ colors: { dark }, background: { dark: { picture, effect: 'aurora', animation: { atlas: data(whale, 'image/webp'), ...whaleFrames } } } }), entry => left.push(entry))
    expect(parsed.background?.dark).toEqual({ picture })
    expect(left.sort()).toEqual(['background.dark.animation', 'background.dark.effect'])
  })
})

describe('a theme in a ZIP file', () => {
  const zip = (entries: ZipEntry[], name = 'theme.zip'): ThemeFile => ({ name, text: data(Buffer.from(makeZip(entries)), 'application/zip') })
  const entry = (name: string, content: unknown = theme()): ZipEntry => ({ name, data: typeof content === 'string' || content instanceof Uint8Array ? content : JSON.stringify(content), method: 8 })
  const read = (...entries: ZipEntry[]): ReturnType<typeof importTheme> => importTheme(unpack([zip(entries)]))

  test('names its pictures by their path, and comes out as if they were in it', () => {
    const [still, side] = [png(8, 8), png(6, 6, [1, 2, 3])]
    const background = (picture: string, atlas: string, own: string): object => ({ dark: { picture, overlay: 'rain', sidebar: { picture: own } }, light: { animation: { atlas, ...whaleFrames }, sidebar: 'page' } })
    const wanted = importTheme([file(theme({ background: background(data(still), data(whale, 'image/webp'), data(side)) }))])
    const files = [
      entry('theme.json', theme({ background: background('backgrounds/dark.png', './backgrounds/whale.webp', 'side/dark.png') })),
      // Two of the same name, and a preview that would be too large.
      entry('backgrounds/dark.png', still), entry('side/dark.png', side), entry('backgrounds/whale.webp', whale), entry('preview.png', Buffer.alloc(10 * 1024 * 1024)), entry('LICENSE', 'MIT'), entry('README.md', '# Mine'),
    ]
    expect(read(...files)).toEqual(wanted)
    expect(wanted.notes).toEqual([])
    // As the Finder and GitHub pack it.
    expect(read(...files.map(({ name, ...more }) => ({ name: `mine-main/${name}`, ...more })), entry('__MACOSX/mine-main/._theme.json', 'x'), entry('mine-main/.vscode/theme.json', '{}'))).toEqual(wanted)
    // What the store keeps has the pictures in it.
    expect(JSON.stringify(wanted.theme)).not.toContain('backgrounds/')
  })

  test('can be of every kind that is known, also our own export', () => {
    expect(read(entry('mine.json')).theme.id).toBe('mine')
    expect(read(entry('.omd-skin.json', { name: 'Omd', tokens: { common: {}, dark } })).source).toBe('Oh My DSH skin')
    const css = rules(':root', tokens('#ffffff', '#111111')) + rules('[data-ds-dark-theme]', tokens('#101010', '#eeeeee'))
    const skin = read(entry('paper/skin.json', { skinManifestVersion: 2, id: 'paper', name: 'Paper', contributes: { backgroundMedia: { dark: { type: 'image', src: 'assets/night.png' } } } }), entry('paper/skin.css', css), entry('paper/demo/other.css', 'body { color: red }'), entry('paper/assets/night.png', png(8, 8)))
    expect(skin).toMatchObject({ source: 'Skin Center skin', theme: { id: 'paper', background: { dark: { picture: data(png(8, 8)) } } } })
    expect(read(entry('skin.css', css)).source).toBe('stylesheet')
  })

  test('finds a picture whose name has an accent that is written as an escape', () => {
    const text = JSON.stringify(theme({ background: { dark: { picture: 'n\u00e4chte.png' } } })).replace('\u00e4', '\\u00e4')
    expect(text).toContain('n\\u00e4chte')
    expect(read(entry('theme.json', text), entry('n\u00e4chte.png', png(8, 8))).theme.background?.dark?.picture).toStartWith('data:image/png;base64,')
  })

  test('says which picture is missing or not one, and never looks for it elsewhere', () => {
    const notes = (picture: string, ...more: ZipEntry[]): string => {
      const { theme: kept, notes } = read(entry('theme.json', theme({ colors: { dark }, background: { dark: { picture } } })), ...more)
      expect(kept.background).toBeUndefined()
      return notes.join()
    }
    for (const missing of ['a.png', '/etc/a.png', '../../a.png', 'C\\a.png']) expect(notes(missing)).toContain('a.png, which was not found')
    for (const address of ['https://example.com/a.png', '//example.com/a.png', 'file:///a.png']) expect(notes(address, entry('a.png', png(8, 8)))).toContain('must be in the theme itself')
    expect(notes('a.png', entry('a.png', '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toContain('not a still PNG')
    expect(notes('a.png', entry('a.png', Buffer.concat([png(8, 8), Buffer.alloc(LARGEST_PICTURE)])))).toContain('at most 4 MB')
  })

  test('finds a picture whose name differs only in case, or in how the system writes an accent', () => {
    const named = (picture: string, inZip: string) => read(
      { name: 'theme.json', data: JSON.stringify(theme({ background: { dark: { picture } } })) }, { name: inZip, data: png(20, 10) },
    )
    for (const [picture, inZip] of [['backgrounds/dark.png', 'backgrounds/Dark.PNG'], ['Dark.png', 'dark.png'], ['n\u00e4chte.png', 'na\u0308chte.png']] as const) {
      const { theme: kept, notes } = named(picture, inZip)
      expect(kept.background?.dark?.picture, `${picture} as ${inZip}`).toStartWith('data:image/png;base64,')
      expect(notes.join(' ')).not.toContain('not found')
    }
  })

  test('is refused if it holds no theme or several, or could do harm', () => {
    expect(() => read(entry('readme.txt', 'x'))).toThrow('no theme')
    expect(() => read(entry('a/theme.json'), entry('b/theme.json'))).toThrow('several themes')
    expect(() => read(entry('nord.json'), entry('mine.json'))).toThrow('several themes')
    expect(() => read(entry('theme.json', '{ "a": '))).toThrow('not valid JSON')
    expect(() => read(entry('../theme.json'))).toThrow('Unsafe')
    expect(() => read(entry('theme.json'), { ...entry('a.png', '/etc/passwd'), externalAttr: (0o120777 << 16) >>> 0 })).toThrow('Symlinks')
    expect(() => read(entry('theme.json'), entry('zeros', Buffer.alloc(25 * 1024 * 1024)))).toThrow('24 MB')
    expect(() => read(entry('theme.json'), ...Array.from({ length: 200 }, (_, i) => entry(`${i}`, 'x')))).toThrow('200 entries')
    expect(() => unpack([zip([entry('theme.json')]), file(theme())])).toThrow('alone')
    expect(() => unpack([{ name: 'a.zip', text: data(Buffer.from('not a ZIP file, only text'), 'application/zip') }])).toThrow('Not a valid ZIP')
  })
})

test('the examples in docs/THEMES.md can be imported, and its limits are those of the code', () => {
  const guide = readFileSync(join(packages, '../docs/THEMES.md'), 'utf8')
  const examples = [...guide.matchAll(/^```json\n(\{.*?)^```$/gmsu)].map(match => match[1]!)
  expect(examples).toHaveLength(2)
  for (const example of examples) {
    const picture = (name: string): ThemeFile => ({ name, text: data(png(8, 8)) })
    const { notes, theme: read } = importTheme([file(example), picture('backgrounds/light.webp'), picture('backgrounds/dark.webp')])
    expect(notes).toEqual([])
    expect(read.id).toBe('harbor')
  }
  for (const name of [...COLORS, ...SYNTAX, ...RADII, ...EFFECTS, ...OVERLAYS, ...FITS]) expect(guide, name).toContain(`\`${name}\``)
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
  for (const name of ['providers', 'skills-manager', 'themes', 'thinking', 'model-switch', 'kanban', 'git', 'memory']) {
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
  test('the background stays when the theme changes, and pictures that nothing names are deleted', async () => {
    const root = temp()
    const store = new ThemeStore(root)
    const library = new ThemeLibrary(store)
    const folder = join(root, 'themes/backgrounds')
    const [first, second] = [await library.addPicture(png(8, 8)), await library.addPicture(png(9, 9))]
    writeFileSync(join(folder, 'notes.txt'), 'not ours')
    const choice: Choice = { ...DEFAULT, page: 'picture', picture: { id: first } }
    await library.choose(choice)
    expect(readdirSync(folder).sort()).toEqual([first, 'notes.txt'].sort())
    await library.select('nord')
    expect(new ThemeLibrary(new ThemeStore(root)).state()).toMatchObject({ selected: 'nord', choice, backgrounds: {} })
    // The picture is kept while another option is in use.
    await library.choose({ ...choice, page: 'none' })
    expect(library.picture(first)?.type).toBe('image/png')
    await expect(library.choose({ ...choice, picture: { id: second } })).rejects.toThrow('gone')
    await expect(library.choose({ ...choice, picture: { id: first, atlas: whaleFrames } })).rejects.toThrow('size that its frames need')
    await library.choose(null)
    expect(readdirSync(folder)).toEqual(['notes.txt'])
    expect(store.background()).toEqual(DEFAULT)
    writeFileSync(join(root, 'themes/background.json'), '{ "page": ')
    expect(store.background()).toEqual(DEFAULT)
  })

  test("a theme's picture is asked for by its id, also after a restart, and never listed", async () => {
    const root = temp()
    const library = new ThemeLibrary(new ThemeStore(root))
    const bytes = png(8, 8)
    const mine = file(theme({ background: { dark: { picture: data(bytes), sidebar: 'page' } } }))
    const backgrounds = { dark: { page: { picture: { id: idOf(bytes) } }, sidebar: 'page' } }
    expect(library.inspect([mine])).toMatchObject({ backgrounds, card: { background: true } })
    expect(existsSync(join(root, 'themes'))).toBe(false)
    expect(library.picture(idOf(bytes))?.bytes.equals(bytes)).toBe(true)
    await library.save([mine])
    expect(await library.select('mine')).toMatchObject({ backgrounds })
    const next = new ThemeLibrary(new ThemeStore(root))
    expect(next.picture(idOf(bytes))?.bytes.equals(bytes)).toBe(true)
    expect(JSON.stringify(next.state())).not.toContain('data:image')
    expect(await next.select('nord')).toMatchObject({ backgrounds: {} })
    expect(next.picture(idOf(bytes))).toBeUndefined()
  })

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
  send(path: string, init?: RequestInit): Promise<Response>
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
      send: (path, init) => fetch(at(`/api/bundsh-themes/${path}`), { ...init, headers: { cookie, ...init?.headers as Record<string, string> } }),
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
      ['import', { files: [file('x'.repeat(5 * 1024 * 1024))] }, '2 MB'],
    ] as const) {
      const answer = await post(path, body)
      expect(answer, path).toMatchObject({ status: 400, ok: false })
      expect(answer.error).toContain(error)
    }
    expect((await state()).selected).toBeNull()
    expect(existsSync(join(env.BUNDSH_HOME as string, 'themes'))).toBe(false)
  })
}, 60_000)

test.concurrent('in the engine: a background picture goes in and out, and nothing else does', async () => {
  const env = freshEnv()
  const folder = join(env.BUNDSH_HOME as string, 'themes/backgrounds')
  const headers = { 'x-bundsh-themes': '1', 'content-type': 'application/octet-stream' }
  const add = (send: Client['send'], bytes: Buffer, more: Record<string, string> = {}): Promise<Response> => send('picture', { method: 'POST', headers: { ...headers, ...more }, body: new Uint8Array(bytes) })
  const picture = png(20, 10)
  const choice: Choice = { ...DEFAULT, page: 'picture', picture: { id: idOf(picture) }, sidebar: 'page', motion: 'loop', strength: 0.5 }
  await use(launch({ env }), async ({ send, post, state }) => {
    expect((await state()).choice).toEqual(DEFAULT)
    expect((await add(send, picture, { 'x-bundsh-themes': '' })).status).toBe(403)
    expect((await add(send, picture, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await add(send, picture, { 'content-type': 'image/png' })).status).toBe(415)
    expect((await add(send, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).status).toBe(400)
    expect(await (await add(send, Buffer.concat([picture, Buffer.alloc(LARGEST_PICTURE)]))).json()).toMatchObject({ ok: false, error: expect.stringContaining('4 MB') })
    expect(existsSync(folder)).toBe(false)
    expect(await (await add(send, picture)).json()).toEqual({ ok: true, data: { id: idOf(picture) } })
    expect((await post('choose', { choice })).data as unknown).toEqual(choice)
    expect((await post('choose', { choice: { ...choice, picture: { id: '../../state.json' } } })).status).toBe(400)
  })
  await use(launch({ env }), async ({ send, state }) => {
    expect((await state()).choice).toEqual(choice)
    const answer = await send(`background?id=${idOf(picture)}`)
    expect(Object.fromEntries(['content-type', 'x-content-type-options', 'content-security-policy', 'cache-control'].map(name => [name, answer.headers.get(name)]))).toEqual({
      'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'", 'cache-control': 'private, max-age=31536000, immutable',
    })
    expect(Buffer.from(await answer.arrayBuffer()).equals(picture)).toBe(true)
    for (const id of ['', '..%2Fstate.json', '0'.repeat(64)]) expect((await send(`background?id=${id}`)).status).toBe(404)
  })
}, 60_000)

test.concurrent('in the engine: a ZIP file is previewed, saved and used, also one as large as allowed', async () => {
  const env = freshEnv()
  const saved = join(env.BUNDSH_HOME as string, 'themes/zipped.theme.json')
  // Pictures do not get smaller, so the padding is stored as it is.
  const pack = (size: number): ThemeFile[] => [{ name: 'a.zip', text: data(Buffer.from(makeZip([
    { name: 'theme.json', data: JSON.stringify(theme({ id: 'zipped', colors: { dark }, background: { dark: { picture: 'dark.png' } } })), method: 8 }, { name: 'dark.png', data: png(20, 10) }, { name: 'notes.txt', data: Buffer.alloc(size) },
  ])), 'application/zip') }]
  await use(launch({ env }), async ({ post, send }) => {
    const files = pack(11 * 1024 * 1024 - 2000)
    expect((await post<Preview>('inspect', { files })).data).toMatchObject({ card: { id: 'zipped', background: true }, notes: [expect.stringContaining('dark mode only')], replaces: false })
    expect(existsSync(saved)).toBe(false)
    expect((await post('import', { files })).ok).toBe(true)
    expect(JSON.parse(readFileSync(saved, 'utf8')).background).toEqual({ dark: { picture: data(png(20, 10)) } })
    expect((await post('select', { id: 'zipped' })).ok).toBe(true)
    expect((await send(`background?id=${idOf(png(20, 10))}`)).status).toBe(200)
    expect((await post<Preview>('inspect', { files })).data.replaces).toBe(true)
    expect(await post('inspect', { files: pack(11 * 1024 * 1024) })).toMatchObject({ status: 400, error: expect.stringContaining('11 MB') })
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
