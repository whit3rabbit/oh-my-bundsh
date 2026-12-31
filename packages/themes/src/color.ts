/** Colors as numbers. Text from a theme never leaves this file: what is stored and sent is always written again from the numbers. */

/** Red, green and blue from 0 to 255, and alpha from 0 to 1. */
export type Rgba = readonly [number, number, number, number]

/** Reads any CSS color, or nothing. Bun ignores what follows a color, so never keep `text` itself. */
export function parseColor(text: string): Rgba | undefined {
  if (text.length > 400) return undefined
  try {
    const [r, g, b, a] = Bun.color(text.trim(), '[rgba]') ?? []
    if (r === undefined || g === undefined || b === undefined || a === undefined) return undefined
    return [r, g, b, a / 255]
  } catch {
    return undefined
  }
}

const channel = (value: number): string => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')

export function hex([r, g, b, a]: Rgba): string {
  return `#${channel(r)}${channel(g)}${channel(b)}${a >= 1 ? '' : channel(a * 255)}`
}

/** `amount` of `to` in `from`, both opaque. */
export function mix(from: Rgba, to: Rgba, amount: number): Rgba {
  const at = (i: 0 | 1 | 2): number => from[i] * (1 - amount) + to[i] * amount
  return [at(0), at(1), at(2), 1]
}

export const alpha = ([r, g, b]: Rgba, a: number): Rgba => [r, g, b, a]

/** What a translucent color looks like on an opaque one. */
export const over = (top: Rgba, below: Rgba): Rgba => mix(below, top, top[3])

function luminance([r, g, b]: Rgba): number {
  const linear = (value: number): number => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

export const isDark = (color: Rgba): boolean => luminance(color) < 0.18

/** The WCAG contrast of text on an opaque background, from 1 to 21. */
export function contrast(text: Rgba, background: Rgba): number {
  const [a, b] = [luminance(over(text, background)), luminance(background)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** How much of a picture may cover `background` so that every text stays readable, from 0 to 1. `low` and `high` hold the least and the most of each channel in the picture. */
export function strongest(background: Rgba, [low, high]: readonly [Rgba, Rgba], texts: readonly { color: Rgba; least: number }[]): number {
  const readable = (amount: number): boolean => texts.every(({ color, least }) => {
    const [dark, light] = [mix(background, low, amount), mix(background, high, amount)]
    const text = luminance(color)
    // Between the two, some pixel has the brightness of the text.
    if (text >= luminance(dark) && text <= luminance(light)) return false
    return Math.min(contrast(color, dark), contrast(color, light)) >= Math.min(least, contrast(color, background))
  })
  let steps = 0
  while (steps < 100 && readable((steps + 1) / 100)) steps++
  return steps / 100
}

export const WHITE: Rgba = [255, 255, 255, 1]
export const BLACK: Rgba = [0, 0, 0, 1]

/** The first of the colors that is easy to read on `background`, or else the best of black and white. */
export function readableOn(background: Rgba, ...wanted: Rgba[]): Rgba {
  return wanted.find(color => contrast(color, background) >= 4.5)
    ?? (contrast(WHITE, background) >= contrast(BLACK, background) ? WHITE : BLACK)
}

/** `color`, moved towards black or white only as far as it takes to reach `least` on every background. */
export function nudge(color: Rgba, backgrounds: Rgba[], least: number): Rgba {
  const worst = (candidate: Rgba): number => Math.min(...backgrounds.map(background => contrast(candidate, background)))
  if (worst(color) >= least) return color
  const [first] = backgrounds
  const preferred = first && isDark(first) ? WHITE : BLACK
  const alternate = preferred === WHITE ? BLACK : WHITE
  for (const target of [preferred, alternate]) {
    for (let step = 1; step <= 20; step++) {
      const candidate = mix(color, target, step / 20)
      if (worst(candidate) >= least) return candidate
    }
  }
  return worst(preferred) >= worst(alternate) ? preferred : alternate
}
