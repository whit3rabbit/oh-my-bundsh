/**
 * Draws the four built-in animated background atlases in `packages/themes/backgrounds/*.webp`
 * using DeepSeek's exact `breach-atlas.webp` format:
 *   - 192 x 108 pixel cells, 12 columns, 96 frames (8 rows -> 2304 x 864), 24 fps, ink: true
 *   - R: dot radius 0..108 (quantized to multiples of 4)
 *   - G: dot opacity 0..216 (quantized to multiples of 8)
 *   - B: 0, A: 255
 *   - Lossless WebP (WEBPVP8L)
 *
 * Run with: bun scripts/draw-backgrounds.ts
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const W = 192
const H = 108
const COLUMNS = 12
const FRAMES = 96
const ROWS = Math.ceil(FRAMES / COLUMNS)
const SHEET_W = W * COLUMNS
const SHEET_H = H * ROWS
const TAU = Math.PI * 2

const MAX_R = 104
const MAX_G = 208

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Quantizes a normalized intensity (0..1) into DeepSeek's R (dot size) and G (opacity) channels. */
function writeDot(buf: Buffer, offset: number, radiusNorm: number, alphaNorm: number): void {
  const r = Math.round((clamp(radiusNorm, 0, 1) * MAX_R) / 8) * 8
  const g = Math.round((clamp(alphaNorm, 0, 1) * MAX_G) / 16) * 16
  if (r === 0 || g === 0) {
    buf[offset] = 0
    buf[offset + 1] = 0
  } else {
    buf[offset] = r
    buf[offset + 1] = g
  }
  buf[offset + 2] = 0
  buf[offset + 3] = 255
}

/** Encodes raw RGBA pixels as a PNG buffer in memory. */
function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const u32 = (n: number): Buffer => {
    const b = Buffer.alloc(4)
    b.writeUInt32BE(n, 0)
    return b
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    return Buffer.concat([u32(data.length), body, u32(crc32(body))])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA

  const stride = width * 4
  const raw = Buffer.alloc(height * (1 + stride))
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0 // filter: None
    rgba.copy(raw, y * (1 + stride) + 1, y * stride, (y + 1) * stride)
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Encodes raw RGBA into a lossless WebP file using cwebp, falling back to ffmpeg. */
function writeLosslessWebp(outPath: string, rgba: Buffer): void {
  const dir = mkdtempSync(join(tmpdir(), 'bundsh-bg-'))
  try {
    const pngPath = join(dir, 'atlas.png')
    writeFileSync(pngPath, encodePng(SHEET_W, SHEET_H, rgba))
    const cwebp = Bun.which('cwebp')
    if (cwebp) {
      execFileSync(cwebp, ['-lossless', '-z', '9', '-quiet', pngPath, '-o', outPath])
    } else {
      const ffmpeg = Bun.which('ffmpeg')
      if (!ffmpeg) throw new Error('Neither cwebp nor ffmpeg is installed.')
      execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', pngPath, '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', outPath])
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Precomputes a soft edge vignette so animations breathe naturally inside the frame. */
const VIGNETTE = new Float32Array(W * H)
for (let y = 0; y < H; y++) {
  const ny = (y + 0.5) / H
  const vy = smoothstep(0, 0.14, ny) * smoothstep(1, 0.86, ny)
  for (let x = 0; x < W; x++) {
    const nx = (x + 0.5) / W
    const vx = smoothstep(0, 0.08, nx) * smoothstep(1, 0.92, nx)
    VIGNETTE[y * W + x] = vx * vy
  }
}

/** 1. Tide: rolling ocean swell & counter-propagating wave interference with crest bands. */
function drawTide(t: number, x: number, y: number): [number, number] {
  const u = x / W
  const v = y / H
  const phase = t * TAU

  const wave1 = Math.sin(u * TAU * 2 - phase + v * 2.2)
  const wave2 = Math.sin(u * TAU * 3 + phase - v * 3.8 + 0.8)
  const swell = Math.sin(v * TAU * 1.5 - phase + Math.sin(u * TAU + phase) * 0.7)
  const h = (wave1 * 0.45 + wave2 * 0.3 + swell * 0.25)

  // Three softly separated horizontal ribbon swells across the mid-lower band.
  const band = (center: number, amp: number, freq: number, dir: number, width: number): number => {
    const crest = center + amp * Math.sin(u * TAU * freq + phase * dir)
    return Math.exp(-(((v - crest) / width) ** 2))
  }
  const ribbons = Math.max(
    band(0.36, 0.06, 1, 1, 0.09),
    band(0.54, 0.08, 2, -1, 0.11),
    band(0.72, 0.06, 1, 1, 0.10),
  )

  const crestMask = smoothstep(0.05, 0.85, h * 0.5 + 0.5)
  const intensity = (ribbons * (0.35 + 0.65 * crestMask) + Math.max(0, h - 0.35) * 0.45) * VIGNETTE[y * W + x]!
  const val = clamp(intensity, 0, 1)
  if (val < 0.08) return [0, 0]
  return [Math.pow(val, 0.85), Math.pow(val, 1.05)]
}

/** 2. Orbit: two orbiting bodies radiating phase-locked concentric rings with soft wakes. */
function drawOrbit(t: number, x: number, y: number): [number, number] {
  const aspect = W / H
  const px = (x + 0.5) / W - 0.5
  const py = ((y + 0.5) / H - 0.5) / aspect
  const phase = t * TAU

  const bodies: [number, number, number][] = [
    [0.24 * Math.cos(phase), 0.11 * Math.sin(phase), 1],
    [-0.22 * Math.cos(phase + 0.4), -0.10 * Math.sin(phase * 2), -1],
  ]

  let signal = 0
  for (const [bx, by, dir] of bodies) {
    const dx = px - bx
    const dy = py - by
    const dist = Math.hypot(dx, dy)
    // Expanding harmonic rings locked to the cycle phase.
    const rings = Math.pow(Math.max(0, Math.sin(dist * 54 - phase * 2 * dir)), 6)
    const falloff = Math.exp(-dist * 5.2)
    // Soft luminous core around each orbiting body.
    const core = Math.exp(-dist * dist * 420)
    signal = Math.max(signal, rings * falloff * 0.95 + core)
  }

  // Faint elliptical guide halo.
  const er = Math.hypot(px / 0.24, py / 0.11)
  const track = Math.exp(-(((er - 1) / 0.09) ** 2)) * (0.28 + 0.18 * Math.sin(Math.atan2(py, px) * 2 - phase * 2))

  // Wake dot trail behind body 1 (10 steps along the closed ellipse).
  let wake = 0
  for (let s = 1; s <= 10; s++) {
    const back = phase - s * 0.16
    const wx = 0.24 * Math.cos(back)
    const wy = 0.11 * Math.sin(back)
    const d2 = (px - wx) ** 2 + (py - wy) ** 2
    wake = Math.max(wake, Math.exp(-d2 * 900) * (1 - s / 11) * 0.8)
  }

  const val = clamp(Math.max(signal, track, wake) * VIGNETTE[y * W + x]!, 0, 1)
  if (val < 0.08) return [0, 0]
  return [Math.pow(val, 0.78), val]
}

interface Drop { x: number; phase: number; cycles: number; len: number; weight: number }
interface Splash { x: number; y: number; phase: number; radius: number }

// Deterministic PRNG (mulberry32).
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DROPS: Drop[] = (() => {
  const rand = rng(0x51a19)
  const list: Drop[] = []
  for (let i = 0; i < 46; i++) {
    const layer = i < 16 ? 0 : i < 34 ? 1 : 2
    const cycles = layer === 0 ? 1 : layer === 1 ? 2 : 3
    list.push({
      x: Math.round(rand() * (W - 8)) + 4,
      phase: rand(),
      cycles,
      len: layer === 0 ? 12 : layer === 1 ? 16 : 21,
      weight: layer === 0 ? 0.55 : layer === 1 ? 0.78 : 1.0,
    })
  }
  return list
})()

const SPLASHES: Splash[] = (() => {
  const rand = rng(0x7023c)
  return Array.from({ length: 14 }, () => ({
    x: 16 + rand() * (W - 32),
    y: H * (0.76 + rand() * 0.16),
    phase: rand(),
    radius: 5 + rand() * 7,
  }))
})()

/** 3. Rain: integer-cycle parallax falling drops with exponential tails and horizon ripples. */
function drawRainFrame(frame: number, rgba: Buffer): void {
  const t = frame / FRAMES
  const col = frame % COLUMNS
  const row = Math.floor(frame / COLUMNS)
  const ox = col * W
  const oy = row * H

  const field = new Float32Array(W * H)
  const span = H + 28

  for (const drop of DROPS) {
    const headY = (((drop.phase + t * drop.cycles) % 1) * span) - 14
    const x0 = drop.x
    const steps = Math.ceil(drop.len)
    for (let s = 0; s <= steps; s++) {
      const y = Math.round(headY - s)
      if (y < 0 || y >= H) continue
      const tail = Math.exp(-s / (drop.len * 0.38)) * drop.weight
      const idx = y * W + x0
      if (tail > field[idx]!) field[idx] = tail
      // Slight soft halo on the head dot for depth.
      if (s === 0 && x0 > 0 && x0 < W - 1) {
        const side = tail * 0.4
        if (side > field[idx - 1]!) field[idx - 1] = side
        if (side > field[idx + 1]!) field[idx + 1] = side
      }
    }
  }

  for (const splash of SPLASHES) {
    const u = (splash.phase + t) % 1
    if (u > 0.65) continue
    const prog = u / 0.65
    const r = splash.radius * prog
    const fade = (1 - prog) * (1 - prog) * 0.72
    const minY = Math.max(0, Math.floor(splash.y - r * 0.45 - 1))
    const maxY = Math.min(H - 1, Math.ceil(splash.y + r * 0.45 + 1))
    const minX = Math.max(0, Math.floor(splash.x - r - 1))
    const maxX = Math.min(W - 1, Math.ceil(splash.x + r + 1))
    for (let y = minY; y <= maxY; y++) {
      const dy = (y - splash.y) / 0.42
      for (let x = minX; x <= maxX; x++) {
        const dist = Math.hypot(x - splash.x, dy)
        const ring = Math.exp(-(((dist - r) / 1.1) ** 2)) * fade
        const idx = y * W + x
        if (ring > field[idx]!) field[idx] = ring
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const val = clamp(field[y * W + x]! * VIGNETTE[y * W + x]!, 0, 1)
      const off = ((oy + y) * SHEET_W + (ox + x)) * 4
      if (val < 0.08) writeDot(rgba, off, 0, 0)
      else writeDot(rgba, off, Math.pow(val, 0.72), val)
    }
  }
}

/** 4. Pulse: smoothly morphing topographic contour isolines from phase-locked wavefields. */
function drawPulse(t: number, x: number, y: number): [number, number] {
  const aspect = W / H
  const px = ((x + 0.5) / W - 0.5) * aspect
  const py = (y + 0.5) / H - 0.5
  const phase = t * TAU

  const r1 = Math.hypot(px - 0.36 * Math.cos(phase), py - 0.14 * Math.sin(phase))
  const r2 = Math.hypot(px + 0.38 * Math.cos(phase + 0.9), py + 0.16 * Math.sin(phase))
  const field =
    0.55 * Math.sin(r1 * 12.5 - phase) +
    0.45 * Math.sin(r2 * 10.5 + phase) +
    0.25 * Math.cos(px * 4.2 + py * 3.1 - phase)

  // Quantize into smooth repeating contour isoline ridges.
  const contour = Math.cos(field * Math.PI * 1.8)
  const ridge = smoothstep(0.66, 0.98, contour)
  const center = Math.exp(-(px * px * 0.7 + py * py * 2.2))
  const val = clamp(ridge * (0.45 + 0.55 * center) * VIGNETTE[y * W + x]!, 0, 1)
  if (val < 0.08) return [0, 0]
  return [Math.pow(val, 0.85), Math.pow(val, 1.0)]
}

function generate(name: string, render: (frame: number, rgba: Buffer) => void, outDir: string): void {
  const rgba = Buffer.alloc(SHEET_W * SHEET_H * 4)
  for (let frame = 0; frame < FRAMES; frame++) render(frame, rgba)
  const outPath = join(outDir, `${name}.webp`)
  writeLosslessWebp(outPath, rgba)
  const size = readFileSync(outPath).length
  console.log(`${outPath}  ${SHEET_W}x${SHEET_H} (${FRAMES} frames @ 24fps)  ${(size / 1024).toFixed(1)} KB`)
}

function perPixel(fn: (t: number, x: number, y: number) => [number, number]): (frame: number, rgba: Buffer) => void {
  return (frame, rgba) => {
    const t = frame / FRAMES
    const col = frame % COLUMNS
    const row = Math.floor(frame / COLUMNS)
    const ox = col * W
    const oy = row * H
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [r, g] = fn(t, x, y)
        const off = ((oy + y) * SHEET_W + (ox + x)) * 4
        writeDot(rgba, off, r, g)
      }
    }
  }
}

const outDir = resolve(import.meta.dir, '../packages/themes/backgrounds')
mkdirSync(outDir, { recursive: true })

generate('tide', perPixel(drawTide), outDir)
generate('orbit', perPixel(drawOrbit), outDir)
generate('rain', drawRainFrame, outDir)
generate('pulse', perPixel(drawPulse), outDir)
