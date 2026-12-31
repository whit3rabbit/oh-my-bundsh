/** Reads a theme file of any known kind into our own format. Colors, corner sizes and still wallpapers are taken; rules, scripts, fonts and videos are not. */
import { hex, isDark, over, parseColor, WHITE } from './color.ts'
import { readVariables, resolver } from './css-tokens.ts'
import { COLORS, FORMAT, MODES, isColorToken, isObject, label, parseRadius, radiusOf, readTheme, themeId, type Colors, type Mode, type Theme } from './format.ts'
import { compile, type Compiled } from './palette.ts'
import { written } from './pictures.ts'

/** The text of a picture is its data address, `data:image/webp;base64,…`. The name can be a path, if it is from a ZIP file. */
export interface ThemeFile { name: string; text: string }
export interface Imported {
  theme: Theme
  compiled: Compiled
  /** What kind of file it was. */
  source: string
  /** What the person should know: what was left out, and what was changed. */
  notes: string[]
}
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024
/** Base64 makes a picture a third longer. */
export const MAX_PICTURE_TEXT = 12 * 1024 * 1024
/** How long a text is without the pictures in it. */
const withoutPictures = (text: string): number => Buffer.byteLength(text.replace(/data:image\/[a-z]{3,4};base64,[A-Za-z\d+/=]*/gu, ''))
export const EXPORTS = [FORMAT, 'dsh-theme-plugin/v1'] as const
export type ExportFormat = typeof EXPORTS[number]

type Json = Record<string, unknown>
type Raw = Partial<Record<Mode, Record<string, unknown>>>
interface About { id?: unknown; name?: unknown; version?: unknown; author?: unknown; license?: unknown }

/** Where our color names are found among the engine's tokens. The first one that is set counts. */
const FROM_TOKENS: Partial<Record<typeof COLORS[number], string[]>> = {
  bg: ['alias-bg-base'], surface: ['alias-bg-layer-1', 'alias-bg-layer-2', 'alias-bg-base'], 'surface-solid': ['alias-bg-layer-2'], sidebar: ['specific-sidebar-fill'],
  text: ['alias-label-primary'], muted: ['alias-label-secondary'], border: ['alias-border-l2', 'alias-border-l1'],
  hover: ['alias-interactive-bg-hover'], selected: ['alias-interactive-bg-active'],
  accent: ['alias-brand-primary', 'alias-button-primary-fill', 'alias-state-business-primary', 'alias-label-primary'], 'on-accent': ['alias-label-primary-foreground'],
  focus: ['alias-state-business-primary'], success: ['alias-state-success-primary'], warning: ['alias-state-warn-primary'], danger: ['alias-state-error-primary'], 'code-bg': ['alias-markdown-code-block'],
}

const text = (value: unknown): string => {
  // Some catalogs have a name for each language.
  if (isObject(value)) return label(value.en) || label(value.zh) || label(Object.values(value).find(entry => typeof entry === 'string'))
  return label(value)
}
const about = (theme: Theme, { author, license }: About): Theme => {
  const [by, terms] = [text(author), text(license)]
  if (by) theme.author = by
  if (terms) theme.license = terms
  return theme
}
const blank = ({ id, name, version }: About, fallback: string): Theme => {
  const shown = text(name) || fallback
  return { format: FORMAT, id: themeId(id, shown), name: shown, version: label(version, 40) || '1.0.0', colors: {} }
}

/** Makes a theme from values of the engine's tokens, which every other format has in some form. */
function fromTokens(raw: Raw, meta: About, fallback: string, left: string[]): Theme {
  const theme = about(blank(meta, fallback), meta)
  let skipped = 0
  for (const mode of MODES) {
    const values = raw[mode]
    if (!values) continue
    const resolve = resolver(name => typeof values[name] === 'string' ? values[name] : undefined)
    const tokens: Record<string, string> = {}
    for (const [name, value] of Object.entries(values).slice(0, 5000)) {
      const size = radiusOf(name)
      if (!size && !isColorToken(name)) continue
      const resolved = typeof value === 'string' ? resolve(value) : undefined
      const color = !size && resolved ? parseColor(resolved) : undefined
      const radius = size && parseRadius(resolved)
      if (color) tokens[name] = hex(color)
      else if (size && radius) (theme.radius ??= {})[size] = radius
      else skipped++
    }
    const colors: Colors = {}
    for (const color of COLORS) {
      const source = FROM_TOKENS[color]?.find(name => tokens[`--dsw-${name}`])
      if (source) colors[color] = tokens[`--dsw-${source}`]
    }
    if (!tokens['--dsw-alias-bg-base'] || !tokens['--dsw-alias-label-primary']) continue
    theme.colors[mode] = colors
    ;(theme.tokens ??= {})[mode] = tokens
  }
  if (!theme.colors.light && !theme.colors.dark) throw new Error('This file sets no background and text color for the engine, so there is nothing to import.')
  if (skipped > 0) left.push(`${skipped} ${skipped === 1 ? 'value that is' : 'values that are'} not a plain color or size`)
  return theme
}

/** `.omd-skin.json`, whose colors have the names that we use too. */
function fromOmd(value: Json, left: string[]): Theme {
  const theme = about(blank(value, 'Imported theme'), value)
  const input = value.tokens as Json
  const common = isObject(input.common) ? input.common : {}
  for (const mode of MODES) {
    const own = input[mode]
    if (!isObject(own)) continue
    const values: Json = { ...common, ...own }
    const resolve = resolver((name) => {
      const found = values[name.replace(/^--omd-/u, '')]
      return typeof found === 'string' ? found : undefined
    })
    const colors: Colors = {}
    for (const name of COLORS) {
      const found = values[name]
      const resolved = typeof found === 'string' ? resolve(found) : undefined
      const color = resolved ? parseColor(resolved) : undefined
      if (color) colors[name] = hex(color)
    }
    if (colors.bg && colors.surface && colors.accent) theme.colors[mode] = colors
  }
  for (const [name, sizes] of [['radius-control', ['sm']], ['radius-panel', ['md']], ['radius-composer', ['xl']]] as const) {
    const radius = parseRadius(common[name])
    if (radius) for (const size of sizes) (theme.radius ??= {})[size] = radius
  }
  if (!theme.colors.light && !theme.colors.dark) throw new Error('The skin has no complete set of colors.')
  if (typeof value.css === 'string' && value.css.trim()) left.push('its style rules')
  if (value.layout) left.push('its layout')
  if (Object.keys(common).some(name => name.startsWith('font'))) left.push('its fonts')
  return theme
}

/** Names that a Mac or Windows takes for the same file: they ignore case, and a Mac can write an accent in two ways. */
export const sameName = (name: string): string => name.normalize('NFC').toLowerCase()
const base = (path: string): string => sameName(path.slice(path.lastIndexOf('/') + 1))

/** A picture that was selected too, by the path that a theme gives, or else by its name. */
function pictureAt(pictures: ThemeFile[], src: string): string | undefined {
  const path = sameName(src.replace(/^\.\//u, ''))
  return (pictures.find(({ name }) => sameName(name) === path) ?? pictures.find(({ name }) => base(name) === base(path)))?.text
}

/** A theme of ours with the pictures themselves where it names files that were selected too. An address stays, and is refused later. */
function withPictures(value: Json, pictures: ThemeFile[], left: string[]): Json {
  if (!isObject(value.background)) return value
  const put = (holder: Json, key: string): Json => {
    const src = holder[key]
    if (typeof src !== 'string' || src.startsWith('data:') || /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(src.slice(0, 40))) return holder
    const { [key]: _, ...others } = holder
    const picture = pictureAt(pictures, src.slice(0, 500))
    if (picture) return { ...others, [key]: picture }
    left.push(`the picture ${label(base(src.slice(0, 500)))}, which was not found. Put it into the ZIP file of the theme, or select it together with this file`)
    return others
  }
  const background: Json = { ...value.background }
  for (const mode of MODES) {
    const own = background[mode]
    if (!isObject(own)) continue
    const filled = put(own, 'picture')
    if (isObject(filled.animation)) {
      const animation = put(filled.animation, 'atlas')
      if (animation.atlas === undefined) delete filled.animation
      else filled.animation = animation
    }
    if (isObject(filled.sidebar)) {
      const sidebar = put(filled.sidebar, 'picture')
      if (sidebar.picture === undefined) delete filled.sidebar
      else filled.sidebar = sidebar
    }
    background[mode] = filled
  }
  return { ...value, background }
}

/** The wallpapers of a DSH Theme or Skin Center skin: `{ light: { type, src }, dark: … }`. `src` is data, or the name of a file that was selected too. Returns what was left out. */
function wallpapers(theme: Theme, value: unknown, pictures: ThemeFile[]): string[] {
  if (!value || (typeof value === 'object' && Object.keys(value).length === 0)) return []
  if (!isObject(value) || !MODES.some(mode => isObject(value[mode]))) return ['its wallpaper']
  const problems = new Set<string>()
  for (const mode of MODES) {
    const media = value[mode]
    if (!isObject(media) || !theme.colors[mode]) continue
    const src = typeof media.src === 'string' ? media.src : ''
    if (media.type === 'video' || /\.(?:mp4|webm|mov)$/iu.test(src.slice(-10))) problems.add('its wallpaper, which is a video')
    else if (/^(?:data:image\/svg|.{0,500}\.svg$)/iu.test(src.slice(0, 500))) problems.add('its wallpaper, which is an SVG')
    else if (/^(?:[a-z]+:)?\/\//iu.test(src.slice(0, 40))) problems.add('its wallpaper, which is on a website')
    else {
      const picture = src.startsWith('data:') ? src : pictureAt(pictures, src)
      if (!picture) {
        problems.add(src ? `its wallpaper. Select ${label(base(src))} together with this file to use it` : 'its wallpaper')
        continue
      }
      try {
        ;(theme.background ??= {})[mode] = { picture: written(picture), sidebar: 'page' }
      } catch (error) { problems.add(`its wallpaper (${(error as Error).message.replace(/\.$/u, '')})`) }
    }
  }
  return [...problems]
}

function fromCss(files: ThemeFile[], manifest: Json | undefined, pictures: ThemeFile[], left: string[]): Theme {
  const { light, dark, rules } = readVariables(files.map(file => file.text).join('\n'))
  const base = Object.fromEntries(light)
  const raw: Raw = { light: base, dark: { ...base, ...Object.fromEntries(dark) } }
  if (![...dark.keys()].some(isColorToken)) {
    // One set of colors. It belongs to the mode that it looks like, and the engine keeps its look in the other one.
    const resolved = resolver(name => light.get(name))(light.get('--dsw-alias-bg-base') ?? '')
    const background = resolved ? parseColor(resolved) : undefined
    if (background) delete raw[isDark(over(background, WHITE)) ? 'light' : 'dark']
  }
  const theme = fromTokens(raw, manifest ?? {}, label(files[0]?.name.replace(/\.css$/iu, '')) || 'Imported theme', left)
  if (rules > 2) left.push('its style rules')
  const parts = manifest && isObject(manifest.contributes) ? manifest.contributes : {}
  left.push(...wallpapers(theme, parts.backgroundMedia, pictures))
  if (manifest && isObject(manifest.facets) && manifest.facets.client) left.push('its scripts')
  return theme
}

function fromJson(value: Json, css: ThemeFile[], pictures: ThemeFile[], left: string[]): { theme: Theme; source: string } {
  if (value.format === FORMAT) {
    const unknown: string[] = []
    const theme = readTheme(withPictures(value, pictures, left), entry => unknown.push(entry))
    if (unknown.length > 0) left.push(`${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ` and ${unknown.length - 5} more` : ''}`)
    return { theme, source: 'bundsh theme' }
  }
  if (value.format === 'dsh-theme-plugin/v1') {
    if (value.client) left.push('its scripts')
    const tokens = isObject(value.tokens) ? value.tokens : {}
    const raw: Raw = {}
    for (const mode of MODES) {
      const own = tokens[mode]
      if (isObject(own)) raw[mode] = own
    }
    const listed = Array.isArray(value.styles) && value.styles.length > 0
    if (css.length > 0) {
      const { light, dark } = readVariables(css.map(file => file.text).join('\n'))
      const base = Object.fromEntries(light)
      raw.light = { ...base, ...raw.light }
      raw.dark = { ...base, ...Object.fromEntries(dark), ...raw.dark }
      left.push('its style rules')
    } else if (listed) left.push('its stylesheets. Select them together with this file to use their colors')
    const theme = fromTokens(raw, value, 'Imported theme', left)
    left.unshift(...wallpapers(theme, value.background, pictures))
    return { theme, source: 'DSH Theme (dsh-theme-plugin/v1)' }
  }
  if (value.format === 'dsh-dream-skin/pack' && isObject(value.manifest)) {
    const { manifest } = value
    const mode = manifest.colorScheme === 'dark' ? 'dark' : 'light'
    return { theme: fromTokens({ [mode]: isObject(manifest.tokens) ? manifest.tokens : {} }, manifest, 'Imported theme', left), source: 'Dream Skin pack' }
  }
  if (isObject(value.tokens) && isObject(value.tokens.common)) return { theme: fromOmd(value, left), source: 'Oh My DSH skin' }
  if (value.skinManifestVersion !== undefined || isObject(value.contributes)) {
    if (css.length === 0) throw new Error('This is the description of a Skin Center skin. Select its skin.css too, because the colors are in there.')
    return { theme: fromCss(css, value, pictures, left), source: 'Skin Center skin' }
  }
  if (isObject(value.tokens) && !value.format) {
    const raw: Raw = { light: {}, dark: {} }
    for (const [name, entry] of Object.entries(value.tokens).slice(0, 5000)) {
      for (const mode of MODES) (raw[mode] as Json)[name] = isObject(entry) ? entry[mode] : entry
    }
    // Lists of tokens by mode are also found.
    if (isObject(value.tokens.light) || isObject(value.tokens.dark)) {
      for (const mode of MODES) raw[mode] = isObject(value.tokens[mode]) ? value.tokens[mode] : undefined
    }
    return { theme: fromTokens(raw, { ...value, name: value.name ?? value.label }, 'Imported theme', left), source: 'list of tokens' }
  }
  throw new Error('This is not a theme format that bundsh knows.')
}

/** Reads what a person selected or pasted: one JSON file, or the stylesheets of a skin with or without its JSON file. */
export function importTheme(selected: ThemeFile[]): Imported {
  const pictures = selected.filter(file => file.text.startsWith('data:'))
  const files = selected.filter(file => !pictures.includes(file))
  if (files.length === 0 || files.every(file => !file.text.trim())) throw new Error('There is nothing to import.')
  if (files.reduce((sum, file) => sum + withoutPictures(file.text), 0) > MAX_IMPORT_BYTES) throw new Error('A theme may have at most 2 MB, without its pictures.')
  if (selected.reduce((sum, file) => sum + file.text.length, 0) > MAX_IMPORT_BYTES + MAX_PICTURE_TEXT) throw new Error('The pictures of a theme may have at most 9 MB together.')
  if (files.some(file => file.text.startsWith('PK\u0003\u0004'))) throw new Error('This is a ZIP file, but its name does not end in .zip.')
  const jsons = files.filter(file => /^\s*\{\s*(?:"|\})/u.test(file.text.slice(0, 2000).replace(/^\uFEFF/u, '')))
  if (jsons.length > 1) throw new Error('Select one theme at a time.')
  const css = files.filter(file => !jsons.includes(file))
  const left: string[] = []
  let read: { theme: Theme; source: string }
  const [json] = jsons
  if (json) {
    let value: unknown
    try { value = JSON.parse(json.text.replace(/^\uFEFF/u, '')) } catch (error) { throw new Error(`${label(json.name) || 'The file'} is not valid JSON: ${(error as Error).message}`) }
    if (!isObject(value)) throw new Error('This is not a theme format that bundsh knows.')
    read = fromJson(value, css, pictures, left)
  } else read = { theme: fromCss(css, undefined, pictures, left), source: 'stylesheet' }

  const notes = left.length > 0 ? [`Left out: ${left.join('; ')}.`] : []
  // Read once more by the reader that saved themes go through, so that both can never disagree.
  const theme = readTheme(read.theme)
  const compiled = compile(theme, note => notes.push(`${note[0]?.toUpperCase()}${note.slice(1)}.`))
  const [mode, ...others] = Object.keys(theme.colors)
  if (others.length === 0) notes.push(`It has colors for ${mode} mode only. The engine keeps its own look in the other one.`)
  return { theme, compiled, source: read.source, notes }
}

/** The text of a theme file, for bundsh or for the DSH Theme plugin. */
export function exportTheme(theme: Theme, format: ExportFormat): string {
  if (format === FORMAT) return `${JSON.stringify(theme, null, 2)}\n`
  const { id, name, version, author, license } = theme
  return `${JSON.stringify({ format, id, name, version, author, license, tokens: compile(theme) }, null, 2)}\n`
}
