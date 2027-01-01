/** What stands behind the page and the sidebar: as a theme says it, as the user chose it, and what comes out of both. Used in the engine and in the browser. */
export const EFFECTS = ['aurora', 'waves', 'dots'] as const
export const ANIMATIONS = ['tide', 'orbit', 'rain', 'pulse'] as const
export const OVERLAYS = ['rain', 'snow', 'flares', 'lightning', 'fireflies', 'sunbeams', 'lake'] as const
export const FITS = ['cover', 'contain', 'tile'] as const
export const MOTIONS = ['once', 'loop', 'still'] as const
export type Effect = typeof EFFECTS[number]
export type BuiltinAnimation = typeof ANIMATIONS[number]
export type Overlay = typeof OVERLAYS[number]
export type Fit = typeof FITS[number]
export type Motion = typeof MOTIONS[number]

/** Frames of one size in rows, in one picture: the layout of the whale that DeepSeek plays on the home page. */
export interface Atlas {
  width: number
  height: number
  columns: number
  frames: number
  fps: number
  /** DeepSeek's encoding: each pixel is a dot, red its size and green its opacity, drawn in the theme's color. Without it, frames are ordinary colors. */
  ink?: boolean
}
/** `id` is the SHA-256 of the file. */
export interface Picture { id: string; atlas?: Atlas }
export type Page = { effect: Effect } | { picture: Picture }
export type Sidebar = 'plain' | 'page' | { picture: Picture }

/** A theme's background for one mode. */
export interface ThemeBackground { page?: Page; sidebar?: Sidebar; overlay?: Overlay; strength?: number; blur?: number; fit?: Fit }

/** The user's choice. What is not set comes from the theme, if that has it. */
export interface Choice {
  page: 'theme' | 'none' | 'effect' | 'animation' | 'picture'
  sidebar: 'theme' | 'plain' | 'page' | 'picture'
  motion: Motion
  effect?: Effect
  animation?: BuiltinAnimation
  overlay?: 'none' | Overlay
  picture?: Picture
  sidebarPicture?: Picture
  /** From 0 to 1, of what leaves the text easy to read. */
  strength?: number
  /** In pixels, for still pictures. */
  blur?: number
  fit?: Fit
}
export const DEFAULT: Choice = { page: 'theme', sidebar: 'theme', motion: 'once' }

export interface Scene { page?: Page; sidebar: Sidebar; overlay?: Overlay; motion: Motion; strength: number; blur: number; fit: Fit }

/** What to draw. The user's choice comes first. */
export function sceneOf(choice: Choice, theme: ThemeBackground = {}, animations: Partial<Record<BuiltinAnimation, Picture>> = {}): Scene {
  const page = choice.page === 'theme' ? theme.page
    : choice.page === 'effect' && choice.effect ? { effect: choice.effect }
      : choice.page === 'animation' && choice.animation && animations[choice.animation] ? { picture: animations[choice.animation]! }
        : choice.page === 'picture' && choice.picture ? { picture: choice.picture } : undefined
  const sidebar = choice.sidebar === 'theme' ? theme.sidebar ?? 'plain'
    : choice.sidebar === 'picture' ? choice.sidebarPicture ? { picture: choice.sidebarPicture } : 'plain' : choice.sidebar
  const overlay = !page ? undefined : choice.overlay === 'none' ? undefined : choice.overlay ?? theme.overlay
  return {
    ...page && { page },
    sidebar: sidebar === 'page' && !page ? 'plain' : sidebar,
    ...overlay && { overlay },
    motion: choice.motion,
    strength: choice.strength ?? theme.strength ?? 0.8,
    blur: choice.blur ?? theme.blur ?? 0,
    fit: choice.fit ?? theme.fit ?? 'cover',
  }
}

/** Limits that keep an animation cheap: the frames of the whale take 12 MB, and a small canvas is enlarged for free. */
export const LARGEST_FRAME = 384 * 216
export const LONGEST_SIDE = 1024
export const MOST_DECODED = 24 * 1024 * 1024
export const HIGHEST_FPS = 24
export const MOST_FRAMES = 2000
export const MOST_BLUR = 40

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const one = <T extends string>(values: readonly T[], value: unknown): T | undefined => values.find(entry => entry === value)
const between = (value: unknown, least: number, most: number): value is number => typeof value === 'number' && value >= least && value <= most

export function readAtlas(value: unknown): Atlas {
  if (!isObject(value)) throw new Error('An animation needs width, height, columns, frames and fps.')
  const { width, height, columns, frames, fps, ink } = value
  const whole = (number: unknown, most: number): number => {
    if (!between(number, 1, most) || !Number.isInteger(number)) throw new Error('An animation needs width, height, columns, frames and fps as whole numbers in their limits.')
    return number
  }
  const atlas = { width: whole(width, LONGEST_SIDE), height: whole(height, LONGEST_SIDE), columns: whole(columns, 64), frames: whole(frames, MOST_FRAMES), fps: whole(fps, HIGHEST_FPS), ...ink === true && { ink } }
  if (atlas.width * atlas.height > LARGEST_FRAME) throw new Error('A frame of an animation may have at most 384 x 216 pixels.')
  if (4 * atlas.width * atlas.height * atlas.columns * Math.ceil(atlas.frames / atlas.columns) > MOST_DECODED) throw new Error('The frames of an animation may take at most 24 MB.')
  return atlas
}

/** `strength`, `blur` and `fit`, which themes and choices share. `report` hears of what is wrong. */
export function readLook(value: Json, report: (name: string) => void): Pick<Choice, 'strength' | 'blur' | 'fit'> {
  const look: Pick<Choice, 'strength' | 'blur' | 'fit'> = {}
  if (between(value.strength, 0, 1)) look.strength = value.strength
  else if (value.strength !== undefined) report('strength')
  if (between(value.blur, 0, MOST_BLUR)) look.blur = value.blur
  else if (value.blur !== undefined) report('blur')
  const fit = one(FITS, value.fit)
  if (fit) look.fit = fit
  else if (value.fit !== undefined) report('fit')
  return look
}

const readPicture = (value: unknown): Picture => {
  if (!isObject(value) || typeof value.id !== 'string' || !/^[a-f\d]{64}$/u.test(value.id)) throw new Error('A picture needs its id.')
  return { id: value.id, ...value.atlas !== undefined && { atlas: readAtlas(value.atlas) } }
}

/** Reads a choice from the page or from the disk. */
export function readChoice(value: unknown): Choice {
  if (!isObject(value)) throw new Error('A background must be an object.')
  const page = one(['theme', 'none', 'effect', 'animation', 'picture'], value.page)
  const sidebar = one(['theme', 'plain', 'page', 'picture'], value.sidebar)
  const motion = one(MOTIONS, value.motion)
  if (!page || !sidebar || !motion) throw new Error('A background needs page, sidebar and motion.')
  const effect = one(EFFECTS, value.effect)
  const animation = one(ANIMATIONS, value.animation)
  const overlay = one(['none', ...OVERLAYS], value.overlay)
  if (page === 'effect' && !effect) throw new Error('There is no such effect.')
  if (page === 'animation' && !animation) throw new Error('There is no such animation.')
  if (value.overlay !== undefined && !overlay) throw new Error('"overlay" is out of its limits.')
  if ((page === 'picture' && !value.picture) || (sidebar === 'picture' && !value.sidebarPicture)) throw new Error('Choose a picture first.')
  const sidebarPicture = value.sidebarPicture === undefined ? undefined : readPicture(value.sidebarPicture)
  if (sidebarPicture?.atlas) throw new Error('The sidebar shows still pictures only.')
  return {
    page, sidebar, motion,
    ...effect && { effect },
    ...animation && { animation },
    ...overlay && { overlay },
    ...value.picture !== undefined && { picture: readPicture(value.picture) },
    ...sidebarPicture && { sidebarPicture },
    ...readLook(value, (name) => { throw new Error(`"${name}" is out of its limits.`) }),
  }
}
