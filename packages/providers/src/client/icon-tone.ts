/** Finds icons that are all white or all black, which cannot be seen on a tile of the same brightness. */

export type IconTone = 'light' | 'dark'

/** Takes RGBA bytes. Undefined for an icon with colors, or with a background of its own. */
export function toneOf(rgba: ArrayLike<number>): IconTone | undefined {
  let drawn = 0
  let light = 0
  let dark = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! <= 128) continue
    drawn++
    const brightness = (0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!) / 255
    if (brightness > 0.9) light++
    else if (brightness < 0.15) dark++
  }
  if (drawn === 0 || drawn > rgba.length / 4 * 0.9) return undefined
  // Not all of them: Kimi's icon is white with a small blue dot.
  if (light > drawn * 0.8) return 'light'
  return dark > drawn * 0.8 ? 'dark' : undefined
}

const SIZE = 32

/** Measured in the page, because the weekly sync can bring any icon. */
export function toneOfImage(image: HTMLImageElement): IconTone | undefined {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const context = canvas.getContext('2d')
    if (!context) return undefined
    context.drawImage(image, 0, 0, SIZE, SIZE)
    return toneOf(context.getImageData(0, 0, SIZE, SIZE).data)
  } catch {
    // A browser that blocks reading a canvas shows the icon on the usual tile.
    return undefined
  }
}
