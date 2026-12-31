/** Makes a file of the user small enough to store and to show. Drawing it again also leaves out what else is in it, such as where a photo was taken. */
import { HIGHEST_FPS, LARGEST_FRAME, LONGEST_SIDE, MOST_DECODED, MOST_FRAMES, type Atlas } from '../background.ts'

const LARGEST_SIDE = 2560
const LARGEST_FILE = 4 * 1024 * 1024
const LARGEST_SHEET = 4096

export interface Converted { bytes: Blob; atlas?: Atlas; note?: string }

/** Chrome's decoder for the frames of an animation. */
interface Decoder {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
  completed: Promise<void>
  decode(options: { frameIndex: number }): Promise<{ image: { duration: number | null; displayWidth: number; displayHeight: number; close(): void } & CanvasImageSource }>
  close(): void
}
type DecoderType = { new(options: { data: ArrayBuffer; type: string }): Decoder; isTypeSupported(type: string): Promise<boolean> }

function sheet(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw the picture.')
  return [canvas, context]
}

/** Safari writes no WebP, and answers with a PNG instead. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const as = (type: string, quality: number): Promise<Blob | null> => new Promise(resolve => { canvas.toBlob(resolve, type, quality) })
  for (const quality of [0.85, 0.7, 0.5]) {
    let blob = await as('image/webp', quality)
    if (blob?.type !== 'image/webp') blob = await as('image/jpeg', quality)
    if (blob && blob.size <= LARGEST_FILE) return blob
  }
  throw new Error('The picture is too detailed to fit into 4 MB. Try a smaller one.')
}

export interface Plan { width: number; height: number; fps: number; frames: number; columns: number }

/** The largest frames and the best rate that fit into the limits, for an animation of that size and length. A long one is cut. */
export function planFrames(width: number, height: number, seconds: number, rate: number): Plan {
  let plan: Plan | undefined
  for (const [area, limit] of [[1, HIGHEST_FPS], [1, 12], [0.6, 12], [0.4, 12], [0.4, 8]] as const) {
    const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height), Math.sqrt(area * LARGEST_FRAME / (width * height)))
    const size = { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) }
    const fps = Math.max(1, Math.min(limit, Math.round(rate)))
    const columns = Math.max(1, Math.min(16, Math.floor(LARGEST_SHEET / size.width)))
    // Whole rows count, also when the last one is not full.
    const rows = Math.floor(Math.min(LARGEST_SHEET / size.height, MOST_DECODED / (4 * size.width * size.height * columns)))
    const frames = Math.max(1, Math.round(seconds * fps))
    const most = Math.min(MOST_FRAMES, rows * columns)
    plan = { ...size, fps, columns, frames: Math.min(frames, most) }
    if (frames <= most) break
  }
  return plan as Plan
}

async function animated(file: File, decoder: Decoder, count: number): Promise<Converted> {
  // Frames of a GIF have times of their own.
  const ends: number[] = []
  let total = 0
  let size = { width: 1, height: 1 }
  for (let i = 0; i < count; i++) {
    const { image } = await decoder.decode({ frameIndex: i })
    size = { width: image.displayWidth, height: image.displayHeight }
    total += Math.max(0.02, (image.duration ?? 100_000) / 1e6)
    ends.push(total)
    image.close()
  }
  const plan = planFrames(size.width, size.height, total, count / total)
  const { width, height, columns, frames, fps } = plan
  const [canvas, context] = sheet(width * columns, height * Math.ceil(frames / columns))
  let index = -1
  let shown: Awaited<ReturnType<Decoder['decode']>>['image'] | undefined
  try {
    for (let frame = 0; frame < frames; frame++) {
      const found = ends.findIndex(end => end > (frame + 0.5) / fps)
      const wanted = found < 0 ? ends.length - 1 : found
      if (wanted !== index) {
        shown?.close()
        shown = (await decoder.decode({ frameIndex: wanted })).image
        index = wanted
      }
      if (shown) context.drawImage(shown, frame % columns * width, Math.floor(frame / columns) * height, width, height)
    }
    const cut = frames / fps < total - 0.5
    return { bytes: await encode(canvas), atlas: { width, height, columns, frames, fps }, ...cut && { note: `${file.name} was cut to its first ${Math.round(frames / fps)} seconds.` } }
  } finally {
    shown?.close()
    canvas.width = canvas.height = 0
  }
}

/** `moving` keeps an animation. Without it, only the first frame is used. */
export async function convert(file: File, moving: boolean): Promise<Converted> {
  if (file.type.startsWith('video/')) throw new Error('A video cannot be a background. An animated GIF or WebP can.')
  if (file.type.includes('svg')) throw new Error('An SVG cannot be a background. Save it as a PNG first.')
  let note: string | undefined
  if (moving && /^image\/(?:gif|webp|avif|png|apng)$/u.test(file.type)) {
    const { ImageDecoder } = globalThis as { ImageDecoder?: DecoderType }
    if (ImageDecoder && await ImageDecoder.isTypeSupported(file.type)) {
      const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type })
      try {
        await decoder.tracks.ready
        await decoder.completed
        const count = decoder.tracks.selectedTrack?.frameCount ?? 1
        if (count > 1) return await animated(file, decoder, Math.min(count, MOST_FRAMES))
      } finally { decoder.close() }
    } else if (file.type === 'image/gif') note = 'This browser cannot read the frames of an animation, so only the first one is used. Add it in Chrome or Edge to have it move.'
  }
  const image = await createImageBitmap(file).catch(() => { throw new Error('The browser cannot read this picture.') })
  try {
    const scale = Math.min(1, LARGEST_SIDE / Math.max(image.width, image.height))
    const [canvas, context] = sheet(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
    try {
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return { bytes: await encode(canvas), ...note && { note } }
    } finally {
      canvas.width = canvas.height = 0
    }
  } finally {
    image.close()
  }
}
