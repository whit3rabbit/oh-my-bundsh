/** Pictures for backgrounds: what counts as one, and those that the user added, in <dshHome>/themes/backgrounds/. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { Atlas } from './background.ts'

export const LARGEST_PICTURE = 4 * 1024 * 1024
/** Decoded, a picture takes 4 bytes for each pixel. This is a 4K screen. */
const MOST_PIXELS = 3840 * 2400
const ID = /^[a-f\d]{64}$/u
const DATA = /^data:image\/(?:png|jpeg|webp);base64,(?=[A-Za-z\d+/])/u

export interface Kind { type: 'image/png' | 'image/jpeg' | 'image/webp'; width: number; height: number }

/** The type and size of a still PNG, JPEG or WebP, from its bytes. A name or a stated type says nothing. SVG is refused, because it can hold more than a picture. */
export function pictureOf(bytes: Buffer): Kind | undefined {
  if (bytes.length < 30) return undefined
  const ascii = (from: number, to: number): string => bytes.toString('latin1', from, to)
  if (bytes.readUInt32BE(0) === 0x89504E47 && bytes.readUInt32BE(4) === 0x0D0A1A0A && ascii(12, 16) === 'IHDR') {
    // An animated one moves without our player, which knows when to stop. Walk chunks so IDAT bytes cannot match.
    for (let at = 8; at + 12 <= bytes.length;) {
      const len = bytes.readUInt32BE(at)
      const type = ascii(at + 4, at + 8)
      if (type === 'acTL') return undefined
      if (type === 'IDAT' || type === 'IEND') break
      at += 12 + len
    }
    return { type: 'image/png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    const type = 'image/webp'
    switch (ascii(12, 16)) {
      case 'VP8X': return ((bytes[20] ?? 0) & 2) === 0 ? { type, width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 } : undefined
      case 'VP8L': {
        if (bytes[20] !== 0x2F) return undefined
        const bits = bytes.readUInt32LE(21)
        return { type, width: (bits & 0x3FFF) + 1, height: (bits >>> 14 & 0x3FFF) + 1 }
      }
      case 'VP8 ': return bytes.readUIntBE(23, 3) === 0x9D012A ? { type, width: bytes.readUInt16LE(26) & 0x3FFF, height: bytes.readUInt16LE(28) & 0x3FFF } : undefined
      default: return undefined
    }
  }
  if (bytes.readUInt16BE(0) !== 0xFFD8) return undefined
  // JPEG: go from one segment to the next until the one with the size.
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xFF) return undefined
    const marker = bytes[at + 1] ?? 0
    if (marker === 0xFF) at++
    else if (marker === 0xD9 || marker === 0xDA) return undefined
    else if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) at += 2
    else if (marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker)) return { type: 'image/jpeg', width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) }
    else at += 2 + Math.max(2, bytes.readUInt16BE(at + 2))
  }
  return undefined
}

/** Throws if this is no picture that we show, or if the frames are not in it. */
export function checkPicture(bytes: Buffer, atlas?: Atlas): Kind {
  if (bytes.length > LARGEST_PICTURE) throw new Error('A picture may have at most 4 MB.')
  const kind = pictureOf(bytes)
  if (!kind || kind.width < 1 || kind.height < 1) throw new Error('This is not a still PNG, JPEG or WebP picture.')
  if (kind.width * kind.height > MOST_PIXELS) throw new Error('A picture may have at most 3840 x 2400 pixels.')
  if (atlas && (kind.width !== atlas.width * atlas.columns || kind.height !== atlas.height * Math.ceil(atlas.frames / atlas.columns))) throw new Error('The picture does not have the size that its frames need.')
  return kind
}

/** The bytes of a picture that is written into a theme. An address or a path is refused: nothing is loaded for a theme. */
export function embedded(text: unknown, atlas?: Atlas): Buffer {
  if (typeof text !== 'string' || !DATA.test(text.slice(0, 40))) throw new Error('A picture must be in the theme itself, as PNG, JPEG or WebP data.')
  const bytes = Buffer.from(text.slice(text.indexOf(',') + 1), 'base64')
  checkPicture(bytes, atlas)
  return bytes
}

/** The same picture as text, written from its bytes. What a theme says is never kept, because more could stand in it than a picture. */
export function written(text: unknown, atlas?: Atlas): string {
  const bytes = embedded(text, atlas)
  return `data:${checkPicture(bytes).type};base64,${bytes.toString('base64')}`
}

export const idOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

export class Pictures {
  constructor(
    private readonly root: string,
    private readonly lock?: (run: () => Promise<void> | void) => Promise<void>,
  ) {}

  async save(bytes: Buffer): Promise<string> {
    checkPicture(bytes)
    const id = idOf(bytes)
    const write = async (): Promise<void> => {
      mkdirSync(this.root, { recursive: true, mode: 0o700 })
      await writeFileAtomic(join(this.root, id), bytes, { mode: 0o600 })
    }
    if (this.lock) await this.lock(write)
    else await write()
    return id
  }

  read(id: string): Buffer | undefined {
    if (!ID.test(id)) return undefined
    const file = join(this.root, id)
    try {
      const st = statSync(file)
      return st.isFile() && st.size <= LARGEST_PICTURE ? readFileSync(file) : undefined
    } catch {
      return undefined
    }
  }

  /** Deletes all others. Only files with a name that we give are ours. */
  keep(ids: (string | undefined)[]): void {
    if (!existsSync(this.root)) return
    for (const name of readdirSync(this.root)) if (ID.test(name) && !ids.includes(name)) rmSync(join(this.root, name), { force: true })
  }
}
