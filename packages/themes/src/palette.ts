/** Turns a theme into the engine's own tokens, and checks that the result can be read. */
import { alpha, contrast, hex, isDark, mix, nudge, over, parseColor, readableOn, type Rgba, BLACK, WHITE } from './color.ts'
import { MODES, type Colors, type Mode, type Theme } from './format.ts'

export type Tokens = Record<string, string>
/** The tokens for each mode the theme has. The engine keeps its own look in the other one. */
export type Compiled = Partial<Record<Mode, Tokens>>

/** Behind the others or behind text, so never see-through: many community themes count on a wallpaper that we do not show. */
const OPAQUE = [
  'alias-bg-layer-1', 'alias-bg-layer-2', 'alias-bg-layer-3', 'alias-bg-overlay', 'alias-bg-document-preview', 'specific-sidebar-fill', 'specific-input-major',
  'specific-menu', 'menu-surface-fill', 'alias-menu-group-header-fill', 'specific-bubble', 'specific-selector', 'specific-tip', 'alias-markdown-code-block', 'alias-card-fill', 'specific-sidebar-nav-item-active', 'specific-sidebar-nav-item-active-accent',
  'alias-button-primary-fill', 'alias-button-primary-hover', 'alias-button-contrast-fill', 'alias-button-info-fill', 'alias-button-floating-fill', 'alias-button-elevated-fill',
  'alias-toast-bg', 'alias-tooltip-bg', 'alias-hovercard-bg',
].map(name => `--dsw-${name}`)

/** Dark in both modes in the engine, with light text. A theme that changes only the background would hide the text. */
const FLOATING = { toast: ['label'], tooltip: ['label'], hovercard: ['label-primary', 'label-secondary', 'label-tertiary'] }

/** What the main text stands on, besides the page itself. */
const SURFACES = ['alias-bg-layer-1', 'alias-bg-layer-2', 'alias-bg-layer-3', 'alias-bg-overlay', 'specific-sidebar-fill', 'specific-input-major', 'specific-menu', 'menu-surface-fill', 'specific-bubble', 'specific-selector', 'specific-tip', 'alias-markdown-code-block', 'alias-card-fill', 'alias-button-floating-fill', 'alias-button-elevated-fill', 'specific-sidebar-nav-item-active', 'specific-sidebar-nav-item-active-accent']
/** Text on the card of an approval, besides the main text. */
const APPROVAL = ['alias-label-secondary', 'alias-label-tertiary']
/** Text and what it stands on. An approval prompt uses these, so a theme that hides them is refused. */
const TEXT: [text: string, background: string][] = [
  ...['alias-bg-base', ...SURFACES].map(background => ['alias-label-primary', background] as [string, string]),
  // The card of an approval has the color of the message box. These are its description and its command.
  ...APPROVAL.map(label => [label, 'specific-input-major'] as [string, string]),
  ['alias-label-secondary', 'alias-bg-base'], ['alias-label-secondary', 'alias-bg-layer-1'], ['alias-label-secondary', 'alias-bg-layer-2'],
  ['alias-label-primary-foreground', 'alias-button-primary-fill'], ['alias-label-on-color', 'alias-button-primary-fill'], ['alias-label-primary-foreground', 'alias-button-contrast-fill'],
]
/** Signals and lesser text. The engine's own amber has less contrast than text needs, so these are moved a little instead of refused. */
const SIGNALS = ['alias-label-secondary', 'alias-state-error-primary', 'alias-state-warn-label', 'alias-state-warn-primary', 'alias-state-success-primary', 'alias-state-business-primary', 'alias-link', 'alias-label-tertiary'].map(name => `--dsw-${name}`)
export const LEAST_TEXT = 3
export const GOOD_TEXT = 4.5

/** The page's background without the wallpaper that a see-through one was made for: the color itself if the text can be read on it, or else what suits the text. */
function solidBackground(bg: Rgba, text: Rgba | undefined, dark: boolean): Rgba {
  if (bg[3] >= 1) return bg
  if (!text) return over(bg, dark ? BLACK : WHITE)
  const candidates = [...bg[3] > 0.05 ? [alpha(bg, 1)] : [], ...(dark ? [BLACK, WHITE] : [WHITE, BLACK]).map(canvas => over(bg, canvas))]
  return candidates.find(color => contrast(text, color) >= GOOD_TEXT) ?? candidates.reduce((best, color) => contrast(text, color) > contrast(text, best) ? color : best)
}

function derive(colors: Colors, dark: boolean): Record<string, Rgba> {
  const given = (name: keyof Colors): Rgba | undefined => colors[name] ? parseColor(colors[name]) : undefined
  const bg = solidBackground(given('bg') ?? (dark ? BLACK : WHITE), given('text'), dark)
  const ink = isDark(bg) ? WHITE : BLACK
  const surface = over(given('surface') ?? bg, bg)
  const solid = over(given('surface-solid') ?? mix(surface, ink, dark ? 0.04 : 0), surface)
  const sidebar = over(given('sidebar') ?? mix(bg, ink, 0.03), bg)
  const text = given('text') ?? mix(bg, ink, dark ? 0.9 : 0.88)
  const muted = given('muted') ?? nudge(mix(over(text, bg), bg, 0.3), [bg, surface, solid], GOOD_TEXT)
  const accent = over(given('accent') ?? text, bg)
  const onAccent = given('on-accent') ?? readableOn(accent, WHITE, bg, text)
  const focus = given('focus') ?? accent
  const success = given('success') ?? parseColor(dark ? '#7fcf96' : '#21753d') as Rgba
  const warning = given('warning') ?? parseColor(dark ? '#e5bd6a' : '#8a5a09') as Rgba
  const danger = given('danger') ?? parseColor(dark ? '#f58f8a' : '#b3322f') as Rgba
  const code = over(given('code-bg') ?? mix(bg, ink, dark ? 0.03 : 0.025), bg)
  const body = over(text, bg)
  const border = given('border')
  const line = (share: number, plain: number): Rgba => border ? alpha(border, border[3] * share) : alpha(body, plain)
  const hover = given('hover') ?? alpha(body, dark ? 0.08 : 0.06)
  const selected = given('selected') ?? alpha(body, dark ? 0.14 : 0.1)
  const raised = (amount: number): Rgba => mix(solid, body, amount)
  const tint = (color: Rgba, amount: number): Rgba => mix(bg, over(color, bg), amount)

  return {
    'alias-bg-base': bg, 'alias-bg-document-preview': bg, 'alias-label-document-preview': muted,
    'alias-bg-layer-1': surface, 'alias-bg-layer-2': solid, 'alias-bg-layer-3': given('surface-solid') ? solid : mix(solid, ink, dark ? 0.04 : 0),
    'alias-bg-overlay': raised(0.1), 'alias-bg-module-platform': raised(0.04), 'alias-bg-multi-select': raised(0.04),
    'alias-border-l1': line(0.6, 0.06), 'alias-border-l2': line(1, 0.12), 'alias-border-l2-darkmode-thin': line(0.8, 0.08), 'alias-border-l3': line(1, 0.16), 'alias-border-l4': line(1, 0.2),
    'alias-border-selected': muted, 'alias-appearance-selected-border': muted,
    'alias-brand-primary': accent, 'alias-brand-primary-invert': accent, 'alias-brand-primary-new-colorprimary-new-color': accent, 'alias-brand-text': accent,
    'alias-button-primary-fill': accent, 'alias-button-primary-hover': mix(accent, body, 0.12), 'alias-button-primary-dimmed': raised(0.08),
    'alias-button-contrast-fill': accent, 'alias-button-info-fill': accent, 'alias-button-info-hover': mix(accent, body, 0.12),
    'alias-button-elevated-fill': solid, 'alias-button-floating-fill': solid, 'alias-button-floating-hover': raised(0.05),
    'alias-button-ghost-active-fill': raised(0.08), 'alias-button-ghost-active-hover': raised(0.12), 'alias-button-ghost-active-border': muted,
    'alias-card-fill': mix(bg, surface, 0.5), 'alias-card-fill-hover': raised(0.05),
    'alias-label-primary': text, 'alias-label-primary-bluish': text, 'alias-label-primary-dimmed': text, 'alias-label-secondary': muted,
    'alias-label-tertiary': mix(over(muted, bg), bg, 0.12), 'alias-label-caption': mix(over(muted, bg), bg, 0.35), 'alias-label-dimmed': mix(bg, body, 0.2),
    'alias-label-primary-foreground': onAccent, 'alias-label-on-color': onAccent, 'alias-label-primary-inverted': bg,
    'alias-link': accent, 'alias-menu-icon': text,
    'alias-markdown-code-block': code, 'alias-markdown-code-block-banner': mix(code, body, 0.04), 'alias-markdown-inline-code': mix(bg, body, 0.07),
    'alias-markdown-citation': mix(bg, body, 0.08), 'alias-markdown-placeholder': mix(bg, body, 0.05), 'alias-markdown-tag': mix(bg, body, 0.07),
    'alias-markdown-code-segment-selected': solid, 'alias-markdown-code-segment-unselected': code,
    'alias-scrollbar-bg-l1': mix(bg, body, 0.18), 'alias-scrollbar-bg-l2': mix(solid, body, 0.2), 'alias-scrollbar-hover-l1': mix(bg, body, 0.3), 'alias-scrollbar-hover-l2': mix(solid, body, 0.32),
    'alias-interactive-bg-hover': hover, 'alias-interactive-bg-hover-solid': over(hover, solid), 'alias-interactive-bg-active': selected, 'alias-interactive-bg-hover-accent': alpha(body, 0.18),
    'alias-interactive-bg-hover-danger': alpha(danger, 0.12),
    'alias-state-business-primary': focus, 'alias-state-business-tertiary': tint(accent, 0.16), 'alias-state-idle-primary': mix(bg, body, 0.3),
    'alias-state-error-primary': danger, 'alias-state-error-secondary': danger,
    'alias-state-success-primary': success, 'alias-state-success-secondary': success, 'alias-state-success-tertiary': tint(success, 0.16),
    'alias-state-warn-primary': warning, 'alias-state-warn-secondary': warning, 'alias-state-warn-label': warning, 'alias-state-warn-tertiary': tint(warning, 0.16),
    'alias-code-diff-added': alpha(success, 0.12), 'alias-code-diff-deleted': alpha(danger, 0.12),
    'alias-file-diff-added-bg': tint(success, 0.18), 'alias-file-diff-added-gutter': tint(success, 0.1), 'alias-file-diff-added-marker': success,
    'alias-file-diff-deleted-bg': tint(danger, 0.18), 'alias-file-diff-deleted-gutter': tint(danger, 0.1), 'alias-file-diff-deleted-marker': danger,
    'alias-illustration-background': mix(bg, body, 0.05), 'alias-illustration-backing': mix(bg, body, 0.2), 'alias-illustration-detail': mix(bg, body, 0.28), 'alias-illustration-surface': mix(bg, body, 0.12),
    'alias-trajectory-accent': accent,
    'menu-surface-fill': solid, 'specific-menu': solid, 'alias-menu-group-header-fill': solid,
    'specific-bubble': tint(accent, 0.12), 'specific-bubble-highlight': tint(accent, 0.28), 'specific-input-major': surface, 'specific-login-input': surface,
    'specific-selector': raised(0.04), 'specific-tip': raised(0.04), 'specific-sidebar-fill': sidebar,
    // Despite their names, they are in the settings dialog and in the questions above the message box.
    'specific-sidebar-nav-item-active': over(selected, solid), 'specific-sidebar-nav-item-active-accent': mix(surface, accent, 0.18),
    'specific-sidebar-right-flash': accent,
  }
}

/** The engine's tokens for a theme. `notes` gets what was changed to keep it readable. Throws if its text could not be read. */
export function compile(theme: Theme, notes: (note: string) => void = () => {}): Compiled {
  const compiled: Compiled = {}
  for (const mode of MODES) {
    const colors = theme.colors[mode]
    if (!colors) continue
    const tokens = new Map(Object.entries(derive(colors, mode === 'dark')).map(([name, color]) => [`--dsw-${name}`, color]))
    const syntax = Object.entries(theme.syntax?.[mode] ?? {}).map(([name, value]) => [`--shiki-token-${name}`, value] as const)
    for (const [name, value] of [...syntax, ...Object.entries(theme.tokens?.[mode] ?? {})]) {
      const color = parseColor(value)
      if (color) tokens.set(name, color)
    }
    const get = (name: string): Rgba => tokens.get(`--dsw-${name}`) as Rgba

    const text = get('alias-label-primary')
    const base = solidBackground(get('alias-bg-base'), text, mode === 'dark')
    tokens.set('--dsw-alias-bg-base', base)
    for (const name of OPAQUE) {
      const color = tokens.get(name)
      if (color) tokens.set(name, over(color, base))
    }
    for (const [kind, labels] of Object.entries(FLOATING)) {
      const background = tokens.get(`--dsw-alias-${kind}-bg`)
      for (const name of labels.map(part => `--dsw-alias-${kind}-${part}`)) {
        const own = tokens.get(name)
        if (background && (!own || contrast(own, background) < GOOD_TEXT)) tokens.set(name, readableOn(background, text))
        // Text for a background that the engine chooses.
        else if (!background) tokens.delete(name)
      }
    }

    // One surface that does not fit, such as the bubble of a message, is no reason to refuse a theme whose page can be read.
    let moved = 0
    const plain = derive({ ...colors, bg: hex(base), text: hex(text) }, mode === 'dark')
    for (const name of SURFACES) {
      if (contrast(text, get(name)) >= LEAST_TEXT) continue
      tokens.set(`--dsw-${name}`, [plain[name] as Rgba, base].find(color => contrast(text, color) >= LEAST_TEXT) ?? base)
      moved++
    }
    const button = get('alias-button-primary-fill')
    if (contrast(get('alias-label-primary-foreground'), button) < LEAST_TEXT) { tokens.set('--dsw-alias-label-primary-foreground', readableOn(button, base, text)); moved++ }
    if (contrast(get('alias-label-on-color'), button) < LEAST_TEXT) { tokens.set('--dsw-alias-label-on-color', readableOn(button, base, text)); moved++ }
    if (contrast(get('alias-label-primary-foreground'), get('alias-button-contrast-fill')) < LEAST_TEXT) { tokens.set('--dsw-alias-button-contrast-fill', button); moved++ }

    const surfaces = [base, get('alias-bg-layer-1'), get('alias-bg-layer-2')]
    for (const name of SIGNALS) {
      const color = tokens.get(name) as Rgba
      const behind = APPROVAL.includes(name.slice('--dsw-'.length)) ? [...surfaces, get('specific-input-major')] : surfaces
      const nudged = nudge(color, behind, LEAST_TEXT)
      // The main text can be read on all of them by now.
      const readable = behind.length === surfaces.length || behind.every(surface => contrast(nudged, surface) >= LEAST_TEXT) ? nudged : text
      if (readable !== color) { tokens.set(name, readable); moved++ }
    }
    if (moved > 0) notes(`${mode}: ${moved} ${moved === 1 ? 'color was' : 'colors were'} changed to stay readable`)

    let weakest = Infinity
    for (const [ink, background] of TEXT) {
      const value = contrast(get(ink), get(background))
      // Meant to be fainter than other text, so only the limit below counts for it.
      if (ink !== 'alias-label-tertiary') weakest = Math.min(weakest, value)
      if (value < LEAST_TEXT) throw new Error(`The ${mode} colors cannot be read: ${ink.replace('alias-', '')} on ${background.replace(/^alias-|^specific-/u, '')} has a contrast of ${value.toFixed(1)}, and ${LEAST_TEXT} is the least.`)
    }
    if (weakest < GOOD_TEXT) notes(`${mode}: some text has a low contrast (${weakest.toFixed(1)}, where ${GOOD_TEXT} is good)`)

    const code = [get('alias-markdown-code-block')]
    for (const [name, color] of tokens) if (name.startsWith('--shiki-token-')) tokens.set(name, nudge(color, code, LEAST_TEXT))

    const result: Tokens = {}
    for (const [name, color] of tokens) result[name] = hex(color)
    for (const [size, radius] of Object.entries(theme.radius ?? {})) result[`--dsw-radius-${size}`] = radius
    compiled[mode] = result
  }
  return compiled
}

/** Background, surface, accent and text, to show a theme as a small picture. */
export function swatches(compiled: Compiled): Partial<Record<Mode, string[]>> {
  return Object.fromEntries(MODES.flatMap((mode) => {
    const tokens = compiled[mode]
    return tokens ? [[mode, ['alias-bg-base', 'alias-bg-layer-1', 'alias-brand-primary', 'alias-label-primary'].map(name => tokens[`--dsw-${name}`] as string)]] : []
  }))
}

/**
 * CSS for the first paint, before the page has asked for the theme. It holds colors and lengths that were written by
 * `hex` and `parseRadius`, and names that passed `isColorToken`, so it cannot close the element it stands in.
 */
export function bootStyle(compiled: Compiled): string {
  return MODES.flatMap((mode) => {
    const tokens = compiled[mode]
    if (!tokens) return []
    const background = tokens['--dsw-alias-bg-base'] as string
    const selector = mode === 'dark' ? 'html body[data-ds-dark-theme]' : 'html body:not([data-ds-dark-theme])'
    return [`${selector}{background-color:${background};--dsh-boot-bg:${background};${Object.entries(tokens).map(([name, value]) => `${name}:${value}`).join(';')}}`]
  }).join('\n')
}
