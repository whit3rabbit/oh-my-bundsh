/** Backgrounds that are drawn instead of loaded, in the colors of the theme. */
import type { Effect } from '../background.ts'
import { hex, mix, type Rgba } from '../color.ts'
import type { Film } from './player.ts'

/** Pixels of the canvas. The browser enlarges them, which also makes them soft. For `dots`, each pixel is a dot. */
const SIZE: Record<Effect, readonly [number, number]> = { aurora: [96, 54], waves: [384, 216], dots: [96, 54] }

/** The accent, and two colors beside it on the color wheel. */
export function shades([r, g, b]: Rgba): [Rgba, Rgba, Rgba] {
  // A color without a hue stays as it is, because its channels are equal.
  return [[r, g, b, 1], mix([r, g, b, 1], [g, b, r, 1], 0.45), mix([r, g, b, 1], [b, r, g, 1], 0.45)]
}

export function effect(canvas: HTMLCanvasElement, name: Effect, accent: Rgba): Film {
  const [width, height] = SIZE[name]
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  const colors = shades(accent)
  let image: ImageData | undefined
  const distance = Float32Array.from({ length: name === 'dots' ? width * height : 0 }, (_, i) => Math.hypot(i % width - width / 2, Math.floor(i / width) - height / 2) * 0.16)
  const across = new Float32Array(name === 'dots' ? width : 0)
  const down = new Float32Array(name === 'dots' ? height : 0)
  const slanted = new Float32Array(name === 'dots' ? width + height : 0)
  const draw: Record<Effect, (pen: CanvasRenderingContext2D, t: number) => void> = {
    aurora(pen, t) {
      pen.clearRect(0, 0, width, height)
      const glows = [...colors, colors[0]]
      glows.forEach((color, i) => {
        const x = width * (0.5 + 0.42 * Math.sin(t * 0.11 + i * 1.9))
        const y = height * (0.45 + 0.4 * Math.cos(t * 0.09 + i * 2.6))
        const glow = pen.createRadialGradient(x, y, 0, x, y, width * 0.42)
        glow.addColorStop(0, hex([color[0], color[1], color[2], 0.75]))
        glow.addColorStop(1, hex([color[0], color[1], color[2], 0]))
        pen.fillStyle = glow
        pen.fillRect(0, 0, width, height)
      })
    },
    waves(pen, t) {
      pen.clearRect(0, 0, width, height)
      colors.forEach((color, i) => {
        pen.fillStyle = hex([color[0], color[1], color[2], 0.4])
        pen.beginPath()
        pen.moveTo(0, height)
        for (let x = 0; x <= width; x += 6) pen.lineTo(x, height * (0.5 + 0.13 * i) + 16 * Math.sin(x / (52 + 14 * i) + t * (0.42 - 0.08 * i) + i * 2) + 8 * Math.sin(x / 29 - t * 0.3 + i))
        pen.lineTo(width, height)
        pen.fill()
      })
    },
    dots(pen, t) {
      if (!image) {
        image = pen.createImageData(width, height)
        for (let at = 0; at < image.data.length; at += 4) {
          image.data[at] = accent[0]
          image.data[at + 1] = accent[1]
          image.data[at + 2] = accent[2]
        }
      }
      // Only the opacity changes, and each swell but the last depends on one number. This runs for every dot of every frame.
      for (let x = 0; x < width; x++) across[x] = Math.sin(x * 0.11 + t * 0.6)
      for (let y = 0; y < height; y++) down[y] = Math.sin(y * 0.17 - t * 0.45)
      for (let sum = 0; sum < width + height; sum++) slanted[sum] = Math.sin(sum * 0.07 + t * 0.35)
      let at = 3
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++, at += 4) {
          const swell = across[x]! + down[y]! + slanted[x + y]! + Math.sin(distance[y * width + x]! - t * 0.7)
          image.data[at] = swell > 0 ? 255 / 8 * swell * Math.sqrt(swell) : 0
        }
      }
      pen.putImageData(image, 0, 0)
    },
  }
  return { fps: 12, draw(frame) { if (context) draw[name](context, frame / 12) }, close() {} }
}
