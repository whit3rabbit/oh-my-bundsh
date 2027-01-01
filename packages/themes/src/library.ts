/** All themes there are: those that come with bundsh, the user's, and those of other plugins. */
import { builtinAnimationBytes, BUILTIN_ANIMATIONS } from './animations.ts'
import { DEFAULT, readChoice, type BuiltinAnimation, type Choice, type Picture, type ThemeBackground } from './background.ts'
import { BUILTIN } from './builtin.ts'
import { unpack, unpackAsync } from './bundle.ts'
import { FORMAT, MODES, readTheme, type Mode, type Theme } from './format.ts'
import { exportTheme, importTheme, type ExportFormat, type ThemeFile } from './import.ts'
import { bootStyle, compile, swatches, type Compiled } from './palette.ts'
import { embedded, idOf, pictureOf } from './pictures.ts'
import type { ThemeStore } from './store.ts'

export type Origin = 'builtin' | 'user' | 'plugin'
export interface ThemeCard {
  id: string
  name: string
  origin: Origin
  modes: Mode[]
  swatches: Partial<Record<Mode, string[]>>
  author?: string
  license?: string
  /** It has a background of its own. */
  background?: true
}
export type Backgrounds = Partial<Record<Mode, ThemeBackground>>
/** The colors of a theme and its backgrounds, whose pictures the page asks for by id. */
export interface Active { active: Compiled | null; backgrounds: Backgrounds }
export interface State extends Active { selected: string | null; themes: ThemeCard[]; choice: Choice; animations: Record<BuiltinAnimation, Picture> }
export interface Preview { card: ThemeCard; compiled: Compiled; backgrounds: Backgrounds; source: string; notes: string[]; replaces: boolean }

/** What other plugins get as `ctx.bundshThemes`. */
export interface ThemesService {
  /** Adds a theme in the `bundsh-theme/v1` format, checked like an import. Throws if it is not valid. Returns what removes it. */
  register(theme: unknown): () => void
  list(): ThemeCard[]
}

const compiledCache = new WeakMap<Theme, Compiled>()
function compiledOf(theme: Theme): Compiled {
  const cached = compiledCache.get(theme)
  if (cached) return cached
  const compiled = compile(theme)
  compiledCache.set(theme, compiled)
  return compiled
}

export class ThemeLibrary implements ThemesService {
  private readonly registered = new Map<string, Theme>()
  /** The pictures of the theme in use, and of the one last looked at in the import dialog. */
  private readonly shown = { active: new Map<string, Buffer>(), preview: new Map<string, Buffer>() }

  constructor(private readonly store: ThemeStore) {}

  register(value: unknown): () => void {
    const theme = readTheme(value)
    compile(theme)
    if (BUILTIN.some(({ id }) => id === theme.id) || this.registered.has(theme.id)) throw new Error(`There is a theme "${theme.id}" already.`)
    this.registered.set(theme.id, theme)
    return () => { if (this.registered.get(theme.id) === theme) this.registered.delete(theme.id) }
  }

  list(): ThemeCard[] {
    return this.all().flatMap(({ theme, origin }) => {
      // A file that was edited by hand may have become unreadable. The others still count.
      try { return [card(theme, origin, compiledOf(theme))] } catch { return [] }
    })
  }

  state(): State {
    const active = this.active()
    return { selected: active?.id ?? null, ...this.look(active), themes: this.list(), choice: this.store.background(), animations: BUILTIN_ANIMATIONS }
  }

  /** The chosen theme. A theme of a plugin that is off is missing only for now, so the choice is kept. */
  active(): { id: string; theme: Theme; compiled: Compiled } | undefined {
    const id = this.store.selected()
    const theme = id && this.find(id)
    if (!theme) return undefined
    try { return { id, theme, compiled: compiledOf(theme) } } catch { return undefined }
  }

  boot(): string {
    const active = this.active()
    return active ? bootStyle(active.compiled) : ''
  }

  async select(id: string | null): Promise<Active> {
    if (id === null) {
      await this.store.select(undefined)
      return this.look(undefined)
    }
    const theme = this.find(id)
    if (!theme) throw new Error('There is no such theme.')
    const compiled = compiledOf(theme)
    await this.store.select(id)
    return this.look({ theme, compiled })
  }

  private look(active: { theme: Theme; compiled: Compiled } | undefined): Active {
    this.shown.active.clear()
    return { active: active?.compiled ?? null, backgrounds: active ? backgroundsOf(active.theme, this.shown.active) : {} }
  }

  async choose(value: unknown): Promise<Choice> {
    const choice = value === null ? DEFAULT : readChoice(value)
    await this.store.setBackground(choice)
    return choice
  }

  /** A picture that the user added or that a theme brought, by its id. */
  picture(id: string): { bytes: Buffer; type: string } | undefined {
    let bytes = builtinAnimationBytes(id) ?? this.shown.active.get(id) ?? this.shown.preview.get(id) ?? this.store.pictures.read(id)
    if (!bytes) {
      // The engine may have started again since the page asked for the state.
      this.look(this.active())
      bytes = this.shown.active.get(id)
    }
    const type = bytes && pictureOf(bytes)?.type
    return bytes && type ? { bytes, type } : undefined
  }

  addPicture(bytes: Buffer): Promise<string> { return this.store.pictures.save(bytes) }

  /** Reads a theme without keeping it. */
  inspect(files: ThemeFile[]): Preview {
    const { theme, compiled, source, notes } = this.importUnpacked(unpack(files))
    this.shown.preview.clear()
    return { card: card(theme, 'user', compiled), compiled, backgrounds: backgroundsOf(theme, this.shown.preview), source, notes, replaces: this.store.read(theme.id) !== undefined }
  }

  /** Async variant of `inspect()` for HTTP handlers. */
  async inspectAsync(files: ThemeFile[]): Promise<Preview> {
    const { theme, compiled, source, notes } = this.importUnpacked(await unpackAsync(files))
    this.shown.preview.clear()
    return { card: card(theme, 'user', compiled), compiled, backgrounds: backgroundsOf(theme, this.shown.preview), source, notes, replaces: this.store.read(theme.id) !== undefined }
  }

  async save(files: ThemeFile[]): Promise<ThemeCard> {
    const { theme, compiled } = this.importUnpacked(await unpackAsync(files))
    await this.store.save(theme)
    return card(theme, 'user', compiled)
  }

  async remove(id: string): Promise<void> {
    await this.store.remove(id)
  }

  export(id: string, format: ExportFormat): { name: string; text: string } {
    const theme = this.find(id)
    if (!theme) throw new Error('There is no such theme.')
    return { name: format === FORMAT ? `${id}.json` : `${id}.dsh-theme-plugin.json`, text: exportTheme(theme, format) }
  }

  private importUnpacked(files: ThemeFile[]): ReturnType<typeof importTheme> {
    const imported = importTheme(files)
    // An exported theme of ours keeps its id. The copy gets one of its own.
    const taken = (id: string): boolean => this.registered.has(id) || (BUILTIN.some(theme => theme.id === id) && !this.store.read(id))
    if (taken(imported.theme.id)) {
      const base = `my-${imported.theme.id}`.slice(0, 48).replace(/-$/u, '')
      let candidate = base
      for (let n = 2; taken(candidate); n++) {
        const suffix = `-${n}`
        candidate = `${base.slice(0, 48 - suffix.length).replace(/-$/u, '')}${suffix}`
      }
      imported.theme.id = candidate
    }
    return imported
  }

  /** The user's file comes before ours: they may have saved it before we had a theme with that id, and could neither use nor delete it otherwise. */
  private find(id: string): Theme | undefined {
    return this.registered.get(id) ?? this.store.read(id) ?? BUILTIN.find(theme => theme.id === id)
  }

  private all(): { theme: Theme; origin: Origin }[] {
    const saved = this.store.list().filter(({ id }) => !this.registered.has(id))
    const own = new Set(saved.map(({ id }) => id))
    return [
      ...BUILTIN.filter(({ id }) => !own.has(id)).map(theme => ({ theme, origin: 'builtin' as const })),
      ...[...this.registered.values()].map(theme => ({ theme, origin: 'plugin' as const })),
      ...saved.map(theme => ({ theme, origin: 'user' as const })),
    ]
  }
}

function card(theme: Theme, origin: Origin, compiled: Compiled): ThemeCard {
  const { id, name, author, license } = theme
  return { id, name, origin, modes: MODES.filter(mode => compiled[mode]), swatches: swatches(compiled), ...author && { author }, ...license && { license }, ...theme.background && { background: true } }
}

/** Pictures leave the engine only by their id, so that the page can keep them and the state stays small. */
function backgroundsOf(theme: Theme, pictures: Map<string, Buffer>): Backgrounds {
  const keep = (text: string): string => {
    const bytes = embedded(text)
    const id = idOf(bytes)
    pictures.set(id, bytes)
    return id
  }
  return Object.fromEntries(MODES.flatMap((mode) => {
    const background = theme.background?.[mode]
    if (!background) return []
    const { picture, animation, effect, sidebar, ...look } = background
    const { atlas, ...frames } = animation ?? {}
    const page = effect ? { effect } : picture ? { picture: { id: keep(picture) } } : atlas ? { picture: { id: keep(atlas), atlas: frames } } : undefined
    return [[mode, { ...look, ...page && { page }, ...sidebar && { sidebar: typeof sidebar === 'string' ? sidebar : { picture: { id: keep(sidebar.picture) } } } }]]
  })) as Backgrounds
}
