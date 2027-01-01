/** Browser entry for @bundsh/themes: shows the chosen theme, and adds the settings page. */
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import { DEFAULT, type BuiltinAnimation, type Choice, type Picture } from '../background.ts'
import type { Mode } from '../format.ts'
import type { Active } from '../library.ts'
import { api } from './api.ts'
import { createBackdrop } from './backdrop.ts'
import type { ClientContext, DshPrimitives } from './dsh-types.ts'
import { createLayer } from './layer.ts'
import { addStyles } from './styles.ts'
import { ThemesPage, type Stage } from './ThemesPage.tsx'

const NS = 'bundsh-themes'
/** The engine half puts this style into the page for the first paint. */
const BOOT_STYLE_ID = 'bundsh-themes-boot'

function ThemesIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 1.75a6.25 6.25 0 1 0 0 12.5c1 0 1.45-.6 1.45-1.3 0-.9-.7-1.15-.7-1.95 0-.75.6-1.2 1.35-1.2h1.4c1.6 0 2.75-1.1 2.75-2.6 0-3.1-2.8-5.45-6.25-5.45Z" />
      <circle cx="4.9" cy="8.2" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="6.2" cy="5.1" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="9.4" cy="4.5" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="11.7" cy="6.7" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  )
}

export const inject = ['slots', 'locale', 'theme']

export function apply(ctx: ClientContext): void {
  const ui = primitives as unknown as DshPrimitives
  const removeBootStyle = (): void => { document.getElementById(BOOT_STYLE_ID)?.remove() }
  ctx.effect(() => addStyles(), 'bundsh-themes: styles')
  ctx.effect(() => removeBootStyle, 'bundsh-themes: first paint')
  ctx.effect(() => ctx.locale.register(NS, { zh: { nav: '主题' }, en: { nav: 'Themes' } }), 'bundsh-themes: locale')
  const t = ctx.locale.bind(NS)

  const layer = createLayer(ctx)
  const backdrop = createBackdrop(ctx)
  let used: Active = { active: null, backgrounds: {} }
  let choice: Choice = DEFAULT
  let animations: Partial<Record<BuiltinAnimation, Picture>> = {}
  let currentMode: Mode = ctx.theme.getTheme().active.colorScheme
  const modeListeners = new Set<(mode: Mode) => void>()
  ctx.on('theme/change', () => {
    const next = ctx.theme.getTheme().active.colorScheme
    if (next === currentMode) return
    currentMode = next
    for (const listener of modeListeners) listener(next)
  })
  /** The page may have changed the theme before the first answer is there. */
  let changed = false
  let ended = false
  ctx.effect(() => () => { ended = true; modeListeners.clear() }, 'bundsh-themes: end')
  const stage: Stage = {
    use(next) {
      if (ended) return
      changed = true
      used = next
      layer.show(used.active)
      backdrop.show(choice, used.backgrounds, animations)
      removeBootStyle()
    },
    preview(next) {
      if (ended) return
      const { active, backgrounds } = next ?? used
      layer.show(active)
      backdrop.show(choice, backgrounds, animations)
      removeBootStyle()
    },
    choose(next, nextAnimations) {
      if (ended) return
      if (nextAnimations) animations = nextAnimations
      choice = next
      backdrop.show(choice, used.backgrounds, animations)
    },
    mode: () => ctx.theme.getTheme().active.colorScheme,
    onMode(listener) {
      modeListeners.add(listener)
      return () => { modeListeners.delete(listener) }
    },
  }
  // If this fails, the style for the first paint stays, which shows the same colors.
  api.state().then((state) => {
    if (changed) return
    stage.choose(state.choice, state.animations)
    stage.use(state)
  }, () => {})

  ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: NS, order: 5, label: () => t('nav'), locale: NS },
    () => <ThemesPage ui={ui} stage={stage} />,
  ))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: NS }, ThemesIcon))
}
