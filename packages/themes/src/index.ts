/**
 * @bundsh/themes, the part in the engine: keeps the themes, answers the settings page, and colors the first paint.
 * It adds no tool for the model and makes no request to anyone.
 */
import { homedir } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import { ThemeLibrary } from './library.ts'
import { registerRoutes } from './routes.ts'
import { ThemeStore } from './store.ts'

export type { ThemeCard, ThemesService } from './library.ts'
export type { Theme } from './format.ts'

export const name = 'bundsh-themes'
export const BOOT_STYLE_ID = 'bundsh-themes-boot'

/** The engine's `webserver/index-inject`, whose types are in a package that we do not depend on. */
type IndexTable = { kind: 'html'; placement: 'head'; html: string }[]

export function apply(ctx: Context): void {
  const library = new ThemeLibrary(new ThemeStore(process.env.DSH_HOME ?? `${homedir()}/.dsh`))
  ctx.provide('bundshThemes' as never, library as never)

  // The page asks for the theme only after it has started. Until then this style shows it, and then the page removes it.
  ctx.on('webserver/index-inject' as never, ((table: IndexTable) => {
    const css = library.boot()
    if (css) table.push({ kind: 'html', placement: 'head', html: `<style id="${BOOT_STYLE_ID}">${css}</style>` })
  }) as never)

  // Without the Web UI there is no `connection`.
  ctx.inject(['connection' as never], (inner) => {
    const dispose = registerRoutes(inner, library)
    inner.effect(() => dispose, 'bundsh-themes: routes')
  })
}
