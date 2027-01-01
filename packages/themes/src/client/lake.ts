import type { Rgba } from '../color.ts'
import type { Film } from './player.ts'

export const MIST_COLOR: Rgba = [255, 249, 232, 1]
export const TROUGH: Rgba = [128, 97, 68, 1]

const WIDTH = 320
const HEIGHT = 180
const clamp = (x: number): number => Math.max(0, Math.min(1, x))

/** A periodic strip of value noise. Sample it at two speeds so the fog curls as it drifts. */
let cachedFog: ((x: number, y: number) => number) | undefined
function fogBank(): (x: number, y: number) => number {
  if (cachedFog) return cachedFog
  const strip = new Float32Array(512 * 80)
  let seed = 97
  const smooth = (n: number) => n * n * (3 - 2 * n)
  for (const scale of [64, 32, 16, 8, 4]) {
    const columns = 512 / scale
    const rows = Math.ceil(160 / scale) + 1
    const knots = Float32Array.from({ length: columns * rows }, () => {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0
      return seed / 2147483648
    })
    for (let y = 0; y < 80; y++) {
      const row = Math.floor(2 * y / scale)
      const v = smooth(2 * y / scale - row)
      for (let x = 0; x < 512; x++) {
        const left = Math.floor(x / scale)
        const right = (left + 1) % columns
        const u = smooth(x / scale - left)
        const across = (r: number) => knots[r * columns + left]! * (1 - u) + knots[r * columns + right]! * u
        strip[y * 512 + x]! += (across(row) * (1 - v) + across(row + 1) * v) * Math.sqrt(scale / 64)
      }
    }
  }
  cachedFog = (x, y) => {
    const left = Math.floor(x)
    const u = x - left
    return strip[y * 512 + (left & 511)]! * (1 - u) + strip[y * 512 + ((left + 1) & 511)]! * u
  }
  return cachedFog
}

/** Follow the underside of the bridge and the rocky bank at the right. */
const shore = Float32Array.from({ length: WIDTH }, (_, x) =>
  117 + 0.022 * x + 0.00011 * x * x + Math.max(0, x - 248) * 0.075)

export function lake(canvas: HTMLCanvasElement): Film {
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const pen = canvas.getContext('2d')
  const image = pen?.createImageData(WIDTH, HEIGHT)
  const fog = fogBank()
  return {
    fps: 12,
    draw(frame) {
      if (!pen || !image) return
      const t = frame / 12
      const pixels = image.data
      for (let x = 0; x < WIDTH; x++) {
        const bank = shore[x]!
        const lift = 5 * Math.sin(x * 0.042 - t * 0.36)
        for (let y = 49; y < 115; y++) {
          const noise = fog(x - t * 8, y - 49) + 0.65 * fog(x - t * 3.5 + 180, 114 - y)
          const ridge = (y - 82 - lift - noise * 5) / 24
          const low = (y - 104 + lift * 0.45 - noise * 2) / 9
          const veil = Math.max(0, 1 - ridge * ridge, 1 - low * low)
          const at = (y * WIDTH + x) * 4
          pixels[at] = 255
          pixels[at + 1] = 249
          pixels[at + 2] = 232
          pixels[at + 3] = 215 * veil * clamp(0.42 + noise * 0.55) * clamp((115 - y) / 5)
        }
        // Crossing wave fronts compress in the distance. Sunlight adds to the glints across the whole lake.
        const sun = Math.exp(-(((x - 176) / 19) ** 2))
        for (let y = Math.ceil(bank); y < HEIGHT; y++) {
          const depth = y - 115
          const phase = 42 * Math.log(1 + depth / 17)
          const slope = Math.sin(phase * 1.9 + x * 0.083 - t * 0.88)
            + 0.74 * Math.sin(phase * 2.7 - x * 0.14 + t * 0.61)
            + 0.54 * Math.sin(phase * 4.3 + x * 0.21 + t * 0.48)
          const color = slope > 0 ? MIST_COLOR : TROUGH
          const at = (y * WIDTH + x) * 4
          pixels[at] = color[0]
          pixels[at + 1] = color[1]
          pixels[at + 2] = color[2]
          pixels[at + 3] = clamp((y - bank) / 5) * slope ** 2 * (slope > 0 ? 35 + 28 * sun : 17 + 6 * sun)
        }
      }
      pen.putImageData(image, 0, 0)
    },
    close() {},
  }
}
