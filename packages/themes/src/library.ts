/** All themes there are: those that come with bundsh, the user's, and those of other plugins. */
import { BUILTIN } from './builtin.ts'
import { FORMAT, MODES, readTheme, type Mode, type Theme } from './format.ts'
import { exportTheme, importTheme, type ExportFormat, type ThemeFile } from './import.ts'
import { bootStyle, compile, swatches, type Compiled } from './palette.ts'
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
}
export interface State { selected: string | null; active: Compiled | null; themes: ThemeCard[] }
export interface Preview { card: ThemeCard; compiled: Compiled; source: string; notes: string[]; replaces: boolean }

/** What other plugins get as `ctx.bundshThemes`. */
export interface ThemesService {
  /** Adds a theme in the `bundsh-theme/v1` format, checked like an import. Throws if it is not valid. Returns what removes it. */
  register(theme: unknown): () => void
  list(): ThemeCard[]
}

export class ThemeLibrary implements ThemesService {
  private readonly registered = new Map<string, Theme>()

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
      try { return [card(theme, origin, compile(theme))] } catch { return [] }
    })
  }

  state(): State {
    const active = this.active()
    return { selected: active?.id ?? null, active: active?.compiled ?? null, themes: this.list() }
  }

  /** The chosen theme. A theme of a plugin that is off is missing only for now, so the choice is kept. */
  active(): { id: string; compiled: Compiled } | undefined {
    const id = this.store.selected()
    const theme = id && this.find(id)
    if (!theme) return undefined
    try { return { id, compiled: compile(theme) } } catch { return undefined }
  }

  boot(): string {
    const active = this.active()
    return active ? bootStyle(active.compiled) : ''
  }

  async select(id: string | null): Promise<Compiled | null> {
    if (id === null) {
      await this.store.select(undefined)
      return null
    }
    const theme = this.find(id)
    if (!theme) throw new Error('There is no such theme.')
    const compiled = compile(theme)
    await this.store.select(id)
    return compiled
  }

  /** Reads a theme without keeping it. */
  inspect(files: ThemeFile[]): Preview {
    const { theme, compiled, source, notes } = this.import(files)
    return { card: card(theme, 'user', compiled), compiled, source, notes, replaces: this.store.read(theme.id) !== undefined }
  }

  async save(files: ThemeFile[]): Promise<ThemeCard> {
    const { theme, compiled } = this.import(files)
    await this.store.save(theme)
    return card(theme, 'user', compiled)
  }

  async remove(id: string): Promise<void> {
    await this.store.remove(id)
    if (this.store.selected() === id) await this.store.select(undefined)
  }

  export(id: string, format: ExportFormat): { name: string; text: string } {
    const theme = this.find(id)
    if (!theme) throw new Error('There is no such theme.')
    return { name: format === FORMAT ? `${id}.json` : `${id}.dsh-theme-plugin.json`, text: exportTheme(theme, format) }
  }

  private import(files: ThemeFile[]): ReturnType<typeof importTheme> {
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
  return { id, name, origin, modes: MODES.filter(mode => compiled[mode]), swatches: swatches(compiled), ...author && { author }, ...license && { license } }
}
