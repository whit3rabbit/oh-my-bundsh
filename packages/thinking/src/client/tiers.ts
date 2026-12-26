/**
 * Per-tier signature palette and detent math for the reasoning-effort slider.
 * Adapted from `dsh-model-switcher-pro` (MIT, commit 61ae64cee7894fda5bd5c71f2d55e3c308b209c6).
 */

/** Ramp stops: normalized position (0..1) -> hex hue (ice -> teal -> sky -> blue -> violet -> magenta). */
const STOPS: readonly (readonly [number, string])[] = [
  [0, '#8A93A3'],
  [0.25, '#2DD4A7'],
  [0.5, '#38BDF8'],
  [0.7, '#5B8CFF'],
  [0.85, '#8B5BFF'],
  [1, '#FF5B8C'],
]

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  const c = ca.map((v, i) => Math.round(v + ((cb[i] ?? v) - v) * t))
  return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`
}

/** Signature hue of a normalized tier position (0..1). */
export function tierColor(t: number): string {
  const x = clamp01(t)
  for (let i = 1; i < STOPS.length; i++) {
    const prev = STOPS[i - 1]
    const next = STOPS[i]
    if (prev === undefined || next === undefined) continue
    const [pa, ca] = prev
    const [pb, cb] = next
    if (x <= pb) return mix(ca, cb, pb === pa ? 0 : (x - pa) / (pb - pa))
  }
  const last = STOPS[STOPS.length - 1]
  return last === undefined ? '#5B8CFF' : last[1]
}

/** rgba() form of a hex hue at the given alpha. */
export function tierAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Lightened ink for text on dark surfaces. */
export function tierInk(hex: string): string {
  return mix(hex, '#FFFFFF', 0.55)
}

/** Darkened ink for text on light surfaces. */
export function tierLightInk(hex: string): string {
  return mix(hex, '#1A2233', 0.42)
}

/** Mid hue between the ice fill start and the tier hue, for the fill ramp. */
export function tierMid(hex: string): string {
  return mix('#A9C4FF', hex, 0.5)
}

/** Landing-burst scale: higher tiers burst wider. */
export function tierBurst(t: number): number {
  return 0.7 + clamp01(t) * 1.1
}

/**
 * Apply magnetic detent pull near each discrete stop so dragging feels notched.
 */
export function magneticDetent(raw: number, stopCount: number): number {
  const clamped = clamp01(raw)
  const stops = Math.max(1, stopCount - 1)
  const nearest = Math.round(clamped * stops) / stops
  const dist = Math.abs(clamped - nearest)
  return dist < 0.05 ? clamped + (nearest - clamped) * 0.45 : clamped
}

/** Convert a normalized 0..1 track position to the nearest stop index. */
export function indexFromPos(pos: number, stopCount: number): number {
  if (stopCount <= 1) return 0
  return Math.max(0, Math.min(stopCount - 1, Math.round(pos * (stopCount - 1))))
}
