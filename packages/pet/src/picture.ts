/** Which files and names can be a pet. Everything here can come from strangers. */

export const ID = /^[a-z\d][a-z\d-]{0,79}$/u

/** The largest sheet seen on Petdex is about 2.5 MB. */
export const LARGEST = 8 * 1024 * 1024

/** The type and size of a PNG or WebP picture, from its first 30 bytes. The name of a file says nothing about it. */
export function pictureOf(head: Buffer): { type: 'image/png' | 'image/webp'; width: number; height: number } | undefined {
  if (head.length < 30) return undefined
  if (
    head.readUInt32BE(0) === 0x89504E47
    && head.readUInt32BE(4) === 0x0D0A1A0A
    && head.toString('latin1', 12, 16) === 'IHDR'
  ) {
    return { type: 'image/png', width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
  }
  if (head.toString('latin1', 0, 4) !== 'RIFF' || head.toString('latin1', 8, 12) !== 'WEBP') return undefined
  const type = 'image/webp'
  switch (head.toString('latin1', 12, 16)) {
    case 'VP8X': return { type, width: head.readUIntLE(24, 3) + 1, height: head.readUIntLE(27, 3) + 1 }
    case 'VP8L': {
      if (head[20] !== 0x2F) return undefined
      const bits = head.readUInt32LE(21)
      return { type, width: (bits & 0x3FFF) + 1, height: (bits >>> 14 & 0x3FFF) + 1 }
    }
    case 'VP8 ': {
      if (((head[20] ?? 1) & 1) !== 0 || head[23] !== 0x9D || head[24] !== 0x01 || head[25] !== 0x2A) return undefined
      return { type, width: head.readUInt16LE(26) & 0x3FFF, height: head.readUInt16LE(28) & 0x3FFF }
    }
    default: return undefined
  }
}

/** Like `pictureOf`, but only for a sheet of 8 columns and 9 or 11 rows. */
export function sheetOf(head: Buffer): ReturnType<typeof pictureOf> {
  const picture = pictureOf(head)
  return picture?.width === 1536 && [1872, 2288].includes(picture.height) ? picture : undefined
}
