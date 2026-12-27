/** Shows a theme by laying its tokens over the engine's own. */
import type { Compiled } from '../palette.ts'
import type { Mode } from '../format.ts'
import type { ClientContext } from './dsh-types.ts'

const SOURCE = 'bundsh-themes'

export interface Layer {
  /** `null` shows the engine's own look. */
  show(compiled: Compiled | null): void
}

export function createLayer(ctx: ClientContext): Layer {
  let compiled: Compiled | null = null
  let drawn: { compiled: Compiled | null; mode: Mode } | undefined
  let remove: (() => void) | undefined

  const draw = (): void => {
    const mode = ctx.theme.getTheme().active.colorScheme
    // The layer itself causes a `theme/change`, so stop where nothing is new.
    if (drawn?.compiled === compiled && drawn.mode === mode) return
    drawn = { compiled, mode }
    const tokens = compiled?.[mode]
    const before = remove
    // The engine wants a value for each mode, and a theme may have only one. So the layer holds the current mode, and is made anew when that changes.
    remove = tokens && ctx.theme.overrideTokens(SOURCE, Object.fromEntries(Object.entries(tokens).map(([name, value]) => [name, { light: value, dark: value }])))
    if (!tokens) before?.()
  }

  ctx.on('theme/change', draw)
  ctx.effect(() => () => { remove?.() }, 'bundsh-themes: colors')
  return { show(next) { compiled = next; draw() } }
}
