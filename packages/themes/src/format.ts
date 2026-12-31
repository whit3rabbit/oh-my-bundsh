/** The theme format `bundsh-theme/v1`: what a theme may say, and the reader that every theme goes through, wherever it is from. */
import { EFFECTS, OVERLAYS, readAtlas, readLook, type Atlas, type Effect, type Fit, type Overlay } from './background.ts'
import { hex, parseColor } from './color.ts'
import { written } from './pictures.ts'

export const FORMAT = 'bundsh-theme/v1'
export const MODES = ['light', 'dark'] as const
export type Mode = typeof MODES[number]

/** `bg`, `surface` and `accent` are required in each mode a theme has. The names are those of `.omd-skin.json`. */
export const COLORS = ['bg', 'surface', 'surface-solid', 'sidebar', 'text', 'muted', 'border', 'hover', 'selected', 'accent', 'on-accent', 'focus', 'success', 'warning', 'danger', 'code-bg'] as const
export type ColorName = typeof COLORS[number]
export const REQUIRED = ['bg', 'surface', 'accent'] as const
export const SYNTAX = ['constant', 'string', 'comment', 'keyword', 'parameter', 'function', 'string-expression', 'punctuation', 'link'] as const
export type SyntaxName = typeof SYNTAX[number]
export const RADII = ['xs', 'sm', 'md', 'lg', 'xl', 'panel'] as const
export type RadiusName = typeof RADII[number]

export type Colors = Partial<Record<ColorName, string>>
/** `picture` and `atlas` hold the picture itself, as `data:image/webp;base64,…`. One of `picture`, `animation` and `effect`. */
export interface Background {
  picture?: string
  animation?: Atlas & { atlas: string }
  effect?: Effect
  overlay?: Overlay
  sidebar?: 'plain' | 'page' | { picture: string }
  strength?: number
  blur?: number
  fit?: Fit
}
export interface Theme {
  format: typeof FORMAT
  id: string
  name: string
  version: string
  author?: string
  license?: string
  colors: Partial<Record<Mode, Colors>>
  syntax?: Partial<Record<Mode, Partial<Record<SyntaxName, string>>>>
  radius?: Partial<Record<RadiusName, string>>
  background?: Partial<Record<Mode, Background>>
  /** Single tokens of the engine. They win over what is derived from `colors`. */
  tokens?: Partial<Record<Mode, Record<string, string>>>
}

const MAX_TOKENS = 600
const COLOR_TOKEN = /^--(?:dsw-(?:alias|specific)-[a-z\d-]{1,80}|dsw-menu-surface-fill|shiki-token-[a-z-]{1,40})$/u
const RADIUS_TOKEN = /^--dsw-radius-(xs|sm|md|lg|xl|panel)$/u
export const isColorToken = (name: string): boolean => COLOR_TOKEN.test(name)
export const radiusOf = (token: string): RadiusName | undefined => RADIUS_TOKEN.exec(token)?.[1] as RadiusName | undefined

type Json = Record<string, unknown>
export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Text to show, without line breaks, control characters or marks that turn the reading direction around. */
export function label(value: unknown, limit = 80): string {
  return typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim().slice(0, limit) : ''
}

export function themeId(value: unknown, name: string): string {
  for (const text of [value, name]) {
    const id = typeof text === 'string' ? text.slice(0, 200).toLowerCase().replace(/[^a-z\d]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 48).replace(/-$/u, '') : ''
    if (id) return id
  }
  return `theme-${Bun.hash(name).toString(36)}`
}

/** A length from 0 to 32 pixels. */
export function parseRadius(value: unknown): string | undefined {
  const px = typeof value === 'string' && value.length < 20 ? /^(\d{1,3}(?:\.\d{1,3})?)(?:px)?$/u.exec(value.trim())?.[1] : undefined
  return px !== undefined && Number(px) <= 32 ? `${Number(px)}px` : undefined
}

/** What was left out, for the person who imports the theme. */
export type Report = (left: string) => void

function readColors<Name extends string>(value: unknown, where: string, allowed: (name: string) => boolean, report: Report): Partial<Record<Name, string>> {
  if (value === undefined) return {}
  if (!isObject(value)) throw new Error(`"${where}" must be an object.`)
  const entries = Object.entries(value)
  if (entries.length > MAX_TOKENS) throw new Error(`"${where}" has more than ${MAX_TOKENS} entries.`)
  const colors: Partial<Record<Name, string>> = {}
  for (const [name, text] of entries) {
    const color = allowed(name) && typeof text === 'string' ? parseColor(text) : undefined
    if (color) colors[name as Name] = hex(color)
    else report(`${where}.${label(name, 100)}`)
  }
  return colors
}

const both = <Value>(read: (mode: Mode) => Value): Record<Mode, Value> => ({ light: read('light'), dark: read('dark') })
const perMode = (value: unknown, where: string): Json => {
  if (value === undefined) return {}
  if (!isObject(value)) throw new Error(`"${where}" must be an object with "light" or "dark".`)
  return value
}

function readBackground(value: unknown, where: string, report: Report): Background | undefined {
  if (!isObject(value)) {
    if (value !== undefined) report(where)
    return undefined
  }
  const read: Background = {}
  // A theme without its picture is still a theme, so what is wrong is named and left out.
  const attempt = (name: string, run: () => void): void => {
    try { run() } catch (error) { report(`${where}.${name} (${(error as Error).message.replace(/\.$/u, '')})`) }
  }
  if (value.picture !== undefined) {
    attempt('picture', () => { read.picture = written(value.picture) })
    if (value.animation !== undefined) report(`${where}.animation`)
    if (value.effect !== undefined) report(`${where}.effect`)
  } else if (value.animation !== undefined) {
    attempt('animation', () => {
      const atlas = readAtlas(value.animation)
      read.animation = { ...atlas, atlas: written((value.animation as Json).atlas, atlas) }
    })
    if (value.effect !== undefined) report(`${where}.effect`)
  } else if (value.effect !== undefined) {
    const effect = EFFECTS.find(name => name === value.effect)
    if (effect) read.effect = effect
    else report(`${where}.effect`)
  }
  if (value.overlay !== undefined) {
    const overlay = OVERLAYS.find(name => name === value.overlay)
    if (overlay) read.overlay = overlay
    else report(`${where}.overlay`)
  }
  const { sidebar } = value
  if (sidebar === 'plain' || sidebar === 'page') read.sidebar = sidebar
  else if (isObject(sidebar)) attempt('sidebar', () => { read.sidebar = { picture: written(sidebar.picture) } })
  else if (sidebar !== undefined) report(`${where}.sidebar`)
  Object.assign(read, readLook(value, name => report(`${where}.${name}`)))
  for (const name of Object.keys(value).slice(0, 50)) if (!['picture', 'animation', 'effect', 'overlay', 'sidebar', 'strength', 'blur', 'fit'].includes(name)) report(`${where}.${label(name, 100)}`)
  return read.picture || read.animation || read.effect || (read.sidebar && read.sidebar !== 'page') ? read : undefined
}

/** Reads a theme in our own format. Every color in the result was written by `hex`. Unknown entries are reported and left out. */
export function readTheme(value: unknown, report: Report = () => {}): Theme {
  if (!isObject(value) || value.format !== FORMAT) throw new Error(`This is not a "${FORMAT}" theme.`)
  const name = label(value.name)
  if (!name) throw new Error('The theme has no name.')
  const input = { colors: perMode(value.colors, 'colors'), syntax: perMode(value.syntax, 'syntax'), tokens: perMode(value.tokens, 'tokens'), background: perMode(value.background, 'background') }
  const known = (names: readonly string[]) => (entry: string): boolean => names.includes(entry)
  const colors = both(mode => readColors<ColorName>(input.colors[mode], `colors.${mode}`, known(COLORS), report))
  const syntax = both(mode => readColors<SyntaxName>(input.syntax[mode], `syntax.${mode}`, known(SYNTAX), report))
  const tokens = both(mode => readColors<string>(input.tokens[mode], `tokens.${mode}`, isColorToken, report) as Record<string, string>)

  const theme: Theme = { format: FORMAT, id: themeId(value.id, name), name, version: label(value.version, 40) || '1.0.0', colors: {} }
  const author = label(value.author)
  const license = label(value.license)
  if (author) theme.author = author
  if (license) theme.license = license
  for (const mode of MODES) {
    if (Object.keys(colors[mode]).length === 0) {
      if (Object.keys(tokens[mode]).length > 0) throw new Error(`"tokens.${mode}" needs "colors.${mode}" with ${REQUIRED.join(', ')}.`)
      continue
    }
    const missing = REQUIRED.filter(color => !colors[mode][color])
    if (missing.length > 0) throw new Error(`"colors.${mode}" needs a color for: ${missing.join(', ')}.`)
    theme.colors[mode] = colors[mode]
    if (Object.keys(syntax[mode]).length > 0) (theme.syntax ??= {})[mode] = syntax[mode]
    if (Object.keys(tokens[mode]).length > 0) (theme.tokens ??= {})[mode] = tokens[mode]
    const background = readBackground(input.background[mode], `background.${mode}`, report)
    if (background) (theme.background ??= {})[mode] = background
  }
  if (!theme.colors.light && !theme.colors.dark) throw new Error('The theme has no colors.')

  if (value.radius !== undefined) {
    if (!isObject(value.radius)) throw new Error('"radius" must be an object.')
    for (const [size, text] of Object.entries(value.radius).slice(0, 50)) {
      const radius = known(RADII)(size) ? parseRadius(text) : undefined
      if (radius) (theme.radius ??= {})[size as RadiusName] = radius
      else report(`radius.${label(size, 100)}`)
    }
  }
  return theme
}
