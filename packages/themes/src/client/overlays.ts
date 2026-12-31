/** Procedural animated overlays layered on top of a still picture or theme background. */
import type { Overlay } from '../background.ts'
import { hex, isDark, mix, type Rgba, WHITE } from '../color.ts'
import { lake, MIST_COLOR, TROUGH } from './lake.ts'
import { shades } from './effects.ts'
import type { Film } from './player.ts'

const WIDTH = 384
const HEIGHT = 216
const FPS = 12

type Range = readonly [Rgba, Rgba]

/** Deterministic PRNG (mulberry32) so frames are reproducible and never allocate randomness during playback. */
function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function rangeOf(...colors: Rgba[]): Range {
  const each = (pick: (...values: number[]) => number): Rgba => [
    pick(...colors.map(c => c[0])),
    pick(...colors.map(c => c[1])),
    pick(...colors.map(c => c[2])),
    1,
  ]
  return [each(Math.min), each(Math.max)]
}

function paletteOf(name: Overlay, background: Rgba, accent: Rgba): Rgba[] {
  const dark = isDark(background)
  switch (name) {
    case 'lake': return [MIST_COLOR, TROUGH]
    case 'rain':
      return dark
        ? [mix(WHITE, accent, 0.25), mix([180, 210, 240, 1], accent, 0.3)]
        : [mix([75, 98, 128, 1], accent, 0.25), mix([110, 134, 165, 1], accent, 0.2)]
    case 'snow':
      return dark
        ? [WHITE, mix([215, 232, 250, 1], accent, 0.12)]
        : [mix([140, 170, 205, 1], accent, 0.18), mix([195, 218, 242, 1], accent, 0.15)]
    case 'flares':
      return [...shades(accent), dark ? mix(WHITE, accent, 0.25) : mix(WHITE, accent, 0.45)]
    case 'lightning':
      return dark
        ? [WHITE, mix([185, 218, 255, 1], accent, 0.28)]
        : [mix([70, 95, 150, 1], accent, 0.35), mix([140, 175, 235, 1], accent, 0.3)]
    case 'fireflies': {
      const warm: Rgba = dark ? [255, 224, 128, 1] : [205, 140, 30, 1]
      return [mix(warm, accent, 0.22), dark ? [255, 246, 198, 1] : [180, 118, 22, 1]]
    }
    case 'sunbeams':
      return dark
        ? [mix([255, 240, 205, 1], accent, 0.18), WHITE]
        : [mix([245, 206, 130, 1], accent, 0.22), mix([255, 236, 188, 1], accent, 0.15)]
  }
}

/** Channel bounds of an overlay's drawn colors, used by `strongest()` to keep text readable. */
export function overlayRange(name: Overlay, background: Rgba, accent: Rgba): Range {
  return rangeOf(background, ...paletteOf(name, background, accent))
}

interface Drop { x: number; y0: number; speed: number; len: number; alpha: number; width: number }
interface Splash { x: number; y: number; phase: number; period: number; radius: number }
interface Flake { x: number; y0: number; speed: number; r: number; sway: number; freq: number; phase: number; alpha: number; near: boolean }
interface Bokeh { x0: number; y0: number; r: number; dx: number; dy: number; fx: number; fy: number; phase: number; color: number; alpha: number }
interface Segment { x1: number; y1: number; x2: number; y2: number; width: number }
interface Bolt { glowX: number; glowY: number; segments: Segment[] }
interface Firefly { x0: number; y0: number; speedY: number; driftX: number; fx: number; fy: number; phase: number; pulseFreq: number; pulsePhase: number; r: number; color: number }
interface Beam { xTop: number; widthTop: number; spread: number; sway: number; freq: number; phase: number; alpha: number }
interface Mote { x0: number; y0: number; vx: number; vy: number; r: number; phase: number; freq: number }

function makeBolt(rand: () => number): Bolt {
  const startX = WIDTH * (0.2 + rand() * 0.6)
  const segments: Segment[] = []
  let x = startX
  let y = 0
  const steps = 11
  for (let i = 0; i < steps; i++) {
    const nx = x + (rand() - 0.5) * 34
    const ny = y + (HEIGHT * (0.72 / steps)) * (0.8 + rand() * 0.4)
    const width = Math.max(0.7, 2.3 - i * 0.14)
    segments.push({ x1: x, y1: y, x2: nx, y2: ny, width })
    // Occasional forked branches off the main trunk.
    if (i >= 1 && i <= 7 && rand() < 0.45) {
      let bx = nx
      let by = ny
      const dir = rand() < 0.5 ? -1 : 1
      const branchSteps = 2 + Math.floor(rand() * 3)
      for (let b = 0; b < branchSteps; b++) {
        const bnx = bx + dir * (6 + rand() * 14) + (rand() - 0.5) * 8
        const bny = by + 10 + rand() * 14
        segments.push({ x1: bx, y1: by, x2: bnx, y2: bny, width: Math.max(0.45, 1.15 - b * 0.25) })
        bx = bnx
        by = bny
      }
    }
    x = nx
    y = ny
  }
  return { glowX: startX, glowY: HEIGHT * 0.28, segments }
}

const rgbaCss = (color: Rgba, a: number): string => hex([color[0], color[1], color[2], Math.max(0, Math.min(1, a))])

export function overlay(canvas: HTMLCanvasElement, name: Overlay, background: Rgba, accent: Rgba): Film {
  if (name === 'lake') return lake(canvas)
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  const dark = isDark(background)
  const palette = paletteOf(name, background, accent)
  const [c0, c1] = [palette[0] ?? WHITE, palette[1] ?? WHITE]

  // Precompute deterministic tables once per overlay mount.
  const drops: Drop[] = (() => {
    if (name !== 'rain') return []
    const rand = rng(0x1f3a7)
    return Array.from({ length: 84 }, (_, i) => {
      const near = i >= 48
      return {
        x: rand() * (WIDTH + 60) - 30,
        y0: rand() * (HEIGHT + 40),
        speed: near ? 155 + rand() * 55 : 95 + rand() * 40,
        len: near ? 14 + rand() * 10 : 8 + rand() * 6,
        alpha: near ? 0.42 + rand() * 0.28 : 0.22 + rand() * 0.18,
        width: near ? 1.1 : 0.75,
      }
    })
  })()

  const splashes: Splash[] = (() => {
    if (name !== 'rain') return []
    const rand = rng(0x3a92d)
    return Array.from({ length: 10 }, () => ({
      x: 24 + rand() * (WIDTH - 48),
      y: HEIGHT * (0.78 + rand() * 0.17),
      phase: rand(),
      period: 1.4 + rand() * 1.1,
      radius: 5 + rand() * 7,
    }))
  })()

  const flakes: Flake[] = (() => {
    if (name !== 'snow') return []
    const rand = rng(0x28c41)
    return Array.from({ length: 76 }, (_, i) => {
      const layer = i < 32 ? 0 : i < 60 ? 1 : 2
      return {
        x: rand() * WIDTH,
        y0: rand() * (HEIGHT + 24),
        speed: layer === 0 ? 12 + rand() * 8 : layer === 1 ? 22 + rand() * 10 : 34 + rand() * 14,
        r: layer === 0 ? 1.0 + rand() * 0.6 : layer === 1 ? 1.8 + rand() * 0.9 : 2.9 + rand() * 1.4,
        sway: 6 + rand() * 12,
        freq: 0.45 + rand() * 0.55,
        phase: rand() * Math.PI * 2,
        alpha: layer === 0 ? 0.35 + rand() * 0.2 : layer === 1 ? 0.52 + rand() * 0.22 : 0.68 + rand() * 0.22,
        near: layer === 2,
      }
    })
  })()

  const bokeh: Bokeh[] = (() => {
    if (name !== 'flares') return []
    const rand = rng(0x4b71e)
    return Array.from({ length: 6 }, (_, i) => ({
      x0: WIDTH * (0.14 + rand() * 0.72),
      y0: HEIGHT * (0.16 + rand() * 0.68),
      r: 22 + rand() * 34,
      dx: 16 + rand() * 24,
      dy: 10 + rand() * 16,
      fx: 0.14 + rand() * 0.14,
      fy: 0.12 + rand() * 0.13,
      phase: rand() * Math.PI * 2,
      color: i % palette.length,
      alpha: 0.16 + rand() * 0.16,
    }))
  })()

  const bolts: Bolt[] = (() => {
    if (name !== 'lightning') return []
    const rand = rng(0x6c21b)
    return Array.from({ length: 4 }, () => makeBolt(rand))
  })()

  const fireflies: Firefly[] = (() => {
    if (name !== 'fireflies') return []
    const rand = rng(0x7e409)
    return Array.from({ length: 42 }, (_, i) => ({
      x0: rand() * WIDTH,
      y0: rand() * (HEIGHT + 24),
      speedY: 4 + rand() * 7,
      driftX: 8 + rand() * 14,
      fx: 0.25 + rand() * 0.35,
      fy: 0.2 + rand() * 0.3,
      phase: rand() * Math.PI * 2,
      pulseFreq: 0.55 + rand() * 0.9,
      pulsePhase: rand() * Math.PI * 2,
      r: 4 + rand() * 5.5,
      color: i % palette.length,
    }))
  })()

  const beams: Beam[] = (() => {
    if (name !== 'sunbeams') return []
    const rand = rng(0x8d53a)
    return Array.from({ length: 6 }, (_, i) => ({
      xTop: -40 + i * 68 + rand() * 22,
      widthTop: 22 + rand() * 26,
      spread: 46 + rand() * 38,
      sway: 10 + rand() * 14,
      freq: 0.2 + rand() * 0.16,
      phase: rand() * Math.PI * 2,
      alpha: 0.12 + rand() * 0.14,
    }))
  })()

  const motes: Mote[] = (() => {
    if (name !== 'sunbeams') return []
    const rand = rng(0x9a11f)
    return Array.from({ length: 34 }, () => ({
      x0: rand() * WIDTH,
      y0: rand() * HEIGHT,
      vx: 3 + rand() * 5,
      vy: 1.5 + rand() * 3,
      r: 0.8 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      freq: 0.7 + rand() * 0.9,
    }))
  })()

  const draw: Record<Exclude<Overlay, 'lake'>, (pen: CanvasRenderingContext2D, t: number) => void> = {
    rain(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      const slant = 0.18
      const span = HEIGHT + 40
      pen.lineCap = 'round'
      pen.strokeStyle = rgbaCss(c0, dark ? 0.62 : 0.48)
      for (const drop of drops) {
        const y = ((drop.y0 + t * drop.speed) % span) - 20
        const x = ((drop.x - y * slant) % (WIDTH + 60) + (WIDTH + 60)) % (WIDTH + 60) - 30
        pen.globalAlpha = drop.alpha
        pen.lineWidth = drop.width
        pen.beginPath()
        pen.moveTo(x, y)
        pen.lineTo(x + drop.len * slant, y - drop.len)
        pen.stroke()
      }
      pen.strokeStyle = rgbaCss(c1, dark ? 0.5 : 0.38)
      pen.lineWidth = 0.85
      for (const s of splashes) {
        const u = ((t / s.period) + s.phase) % 1
        if (u > 0.72) continue
        const p = u / 0.72
        const r = s.radius * p
        pen.globalAlpha = (1 - p) * (1 - p) * 0.42
        pen.beginPath()
        pen.ellipse(s.x, s.y, r, r * 0.36, 0, 0, Math.PI * 2)
        pen.stroke()
      }
      pen.globalAlpha = 1
    },

    snow(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      const span = HEIGHT + 24
      for (const f of flakes) {
        const y = ((f.y0 + t * f.speed) % span) - 12
        const x = ((f.x + Math.sin(t * f.freq + f.phase) * f.sway) % WIDTH + WIDTH) % WIDTH
        const color = f.near ? c0 : c1
        if (f.near) {
          const glow = pen.createRadialGradient(x, y, 0, x, y, f.r * 2.1)
          glow.addColorStop(0, rgbaCss(color, f.alpha))
          glow.addColorStop(0.45, rgbaCss(color, f.alpha * 0.48))
          glow.addColorStop(1, rgbaCss(color, 0))
          pen.fillStyle = glow
          pen.beginPath()
          pen.arc(x, y, f.r * 2.1, 0, Math.PI * 2)
          pen.fill()
        } else {
          pen.fillStyle = rgbaCss(color, f.alpha)
          pen.beginPath()
          pen.arc(x, y, f.r, 0, Math.PI * 2)
          pen.fill()
        }
      }
    },

    flares(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      const cx = WIDTH * 0.5
      const cy = HEIGHT * 0.5
      // Optical bokeh orbs drifting lazily.
      for (const orb of bokeh) {
        const x = orb.x0 + Math.sin(t * orb.fx + orb.phase) * orb.dx
        const y = orb.y0 + Math.cos(t * orb.fy + orb.phase) * orb.dy
        const color = palette[orb.color] ?? c0
        const pulse = 0.78 + 0.22 * Math.sin(t * 0.5 + orb.phase)
        const grad = pen.createRadialGradient(x, y, 0, x, y, orb.r)
        grad.addColorStop(0, rgbaCss(color, orb.alpha * pulse))
        grad.addColorStop(0.65, rgbaCss(color, orb.alpha * pulse * 0.55))
        grad.addColorStop(1, rgbaCss(color, 0))
        pen.fillStyle = grad
        pen.beginPath()
        pen.arc(x, y, orb.r, 0, Math.PI * 2)
        pen.fill()
      }
      // Lens flare source and mirrored ghosts along the optical axis through center.
      const sx = WIDTH * (0.28 + 0.14 * Math.sin(t * 0.17))
      const sy = HEIGHT * (0.24 + 0.1 * Math.cos(t * 0.13))
      const ghostFactors = [0, 0.45, 0.9, 1.35, 1.75]
      const ghostRadii = [34, 14, 22, 10, 28]
      ghostFactors.forEach((factor, i) => {
        const gx = sx + (cx - sx) * factor
        const gy = sy + (cy - sy) * factor
        const r = ghostRadii[i] ?? 14
        const color = palette[i % palette.length] ?? c0
        const grad = pen.createRadialGradient(gx, gy, 0, gx, gy, r)
        const a = i === 0 ? (dark ? 0.48 : 0.34) : (dark ? 0.22 : 0.16)
        grad.addColorStop(0, rgbaCss(i === 0 ? palette[palette.length - 1] ?? WHITE : color, a))
        grad.addColorStop(0.7, rgbaCss(color, a * 0.38))
        grad.addColorStop(1, rgbaCss(color, 0))
        pen.fillStyle = grad
        pen.beginPath()
        pen.arc(gx, gy, r, 0, Math.PI * 2)
        pen.fill()
      })
      // Two gentle anamorphic horizontal light streaks.
      for (const [syOff, h, a] of [[0, 6, dark ? 0.28 : 0.18], [HEIGHT * 0.14, 4, dark ? 0.16 : 0.11]] as const) {
        const y = sy + syOff
        const streak = pen.createLinearGradient(0, y, WIDTH, y)
        streak.addColorStop(0, rgbaCss(c0, 0))
        streak.addColorStop(Math.max(0.05, Math.min(0.95, sx / WIDTH)), rgbaCss(palette[palette.length - 1] ?? WHITE, a))
        streak.addColorStop(1, rgbaCss(c1, 0))
        pen.fillStyle = streak
        pen.fillRect(0, y - h / 2, WIDTH, h)
      }
    },

    lightning(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      const period = 3.6
      const cycle = Math.floor(t / period)
      const u = (t % period) / period
      // Double-flicker strike at u in [0.05..0.22]. At t = 3.92s (Still mode default), u ≈ 0.089 captures the peak.
      let flash = 0
      if (u >= 0.05 && u < 0.11) flash = 1 - Math.abs(u - 0.08) / 0.03
      else if (u >= 0.13 && u < 0.22) flash = 0.68 * (1 - (u - 0.13) / 0.09)
      if (flash <= 0.01) return

      const bolt = bolts[cycle % bolts.length]!
      const glow = pen.createRadialGradient(bolt.glowX, bolt.glowY, 0, bolt.glowX, bolt.glowY, WIDTH * 0.48)
      glow.addColorStop(0, rgbaCss(c1, flash * (dark ? 0.36 : 0.22)))
      glow.addColorStop(1, rgbaCss(c1, 0))
      pen.fillStyle = glow
      pen.fillRect(0, 0, WIDTH, HEIGHT)

      pen.lineCap = 'round'
      pen.lineJoin = 'round'
      // Outer soft glow pass, then sharp core pass.
      for (const [mult, color, a] of [[3.2, c1, flash * 0.35], [1, c0, flash * 0.92]] as const) {
        pen.strokeStyle = rgbaCss(color, a)
        for (const seg of bolt.segments) {
          pen.lineWidth = seg.width * mult
          pen.beginPath()
          pen.moveTo(seg.x1, seg.y1)
          pen.lineTo(seg.x2, seg.y2)
          pen.stroke()
        }
      }
    },

    fireflies(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      const span = HEIGHT + 24
      for (const f of fireflies) {
        const pulse = Math.pow(Math.max(0, Math.sin(t * f.pulseFreq + f.pulsePhase) * 0.5 + 0.5), 2.5)
        if (pulse < 0.03) continue
        const y = span - ((f.y0 + t * f.speedY) % span) - 12
        const x = ((f.x0 + Math.sin(t * f.fx + f.phase) * f.driftX + Math.cos(t * f.fy + f.phase * 1.3) * 5) % WIDTH + WIDTH) % WIDTH
        const color = palette[f.color] ?? c0
        const halo = pen.createRadialGradient(x, y, 0, x, y, f.r)
        halo.addColorStop(0, rgbaCss(color, pulse * (dark ? 0.85 : 0.65)))
        halo.addColorStop(0.35, rgbaCss(color, pulse * (dark ? 0.38 : 0.28)))
        halo.addColorStop(1, rgbaCss(color, 0))
        pen.fillStyle = halo
        pen.beginPath()
        pen.arc(x, y, f.r, 0, Math.PI * 2)
        pen.fill()
        // Tiny bright core.
        pen.fillStyle = rgbaCss(c1, pulse * 0.45)
        pen.beginPath()
        pen.arc(x, y, Math.max(0.6, f.r * 0.16), 0, Math.PI * 2)
        pen.fill()
      }
    },

    sunbeams(pen, t) {
      pen.clearRect(0, 0, WIDTH, HEIGHT)
      for (const b of beams) {
        const shift = Math.sin(t * b.freq + b.phase) * b.sway
        const breathe = 0.72 + 0.28 * Math.cos(t * b.freq * 1.3 + b.phase)
        const x1 = b.xTop + shift
        const x2 = x1 + b.widthTop
        const bx1 = x1 + b.spread + 78
        const bx2 = x2 + b.spread + 108
        const grad = pen.createLinearGradient(x1, 0, (bx1 + bx2) * 0.5, HEIGHT)
        grad.addColorStop(0, rgbaCss(c1, b.alpha * breathe))
        grad.addColorStop(0.55, rgbaCss(c0, b.alpha * breathe * 0.58))
        grad.addColorStop(1, rgbaCss(c0, 0))
        pen.fillStyle = grad
        pen.beginPath()
        pen.moveTo(x1, 0)
        pen.lineTo(x2, 0)
        pen.lineTo(bx2, HEIGHT)
        pen.lineTo(bx1, HEIGHT)
        pen.closePath()
        pen.fill()
      }
      // Subtle drifting dust motes catching the diagonal light.
      for (const m of motes) {
        const x = (m.x0 + t * m.vx) % WIDTH
        const y = (m.y0 + t * m.vy + Math.sin(t * m.freq + m.phase) * 4) % HEIGHT
        const shimmer = 0.25 + 0.75 * Math.pow(Math.sin(t * m.freq + m.phase) * 0.5 + 0.5, 2)
        pen.fillStyle = rgbaCss(c1, shimmer * (dark ? 0.55 : 0.36))
        pen.beginPath()
        pen.arc(x, y, m.r, 0, Math.PI * 2)
        pen.fill()
      }
    },
  }

  return { fps: FPS, draw(frame) { if (context) draw[name](context, frame / FPS) }, close() {} }
}
