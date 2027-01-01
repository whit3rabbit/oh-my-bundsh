/**
 * Zero-dependency ZIP reader using node:zlib. Supports Stored (0) and Deflate (8) with strict safety checks.
 * `themes` and `pet` have a copy, because plugins cannot import each other. Change it in `skills-manager` first.
 */
import { promisify } from 'node:util'
import { inflateRaw, inflateRawSync } from 'node:zlib'

const inflateRawAsync = promisify(inflateRaw)

export const MAX_ZIP_ARCHIVE_BYTES = 32 * 1024 * 1024
export const MAX_ZIP_UNPACKED_BYTES = 64 * 1024 * 1024
export const MAX_ZIP_ENTRIES = 1000
export const MAX_ZIP_PATH_LENGTH = 512

/** The most that is read, in bytes. A file from a stranger can say anything about its size, so what comes out is counted. */
export interface ZipLimits { archive: number; unpacked: number; entries: number }
const LIMITS: ZipLimits = { archive: MAX_ZIP_ARCHIVE_BYTES, unpacked: MAX_ZIP_UNPACKED_BYTES, entries: MAX_ZIP_ENTRIES }

const EOCD_SIG = 0x06054b50
const CENTRAL_SIG = 0x02014b50
const LOCAL_SIG = 0x04034b50
const WINDOWS_DEVICE_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/

/** The systems on which an entry's upper attribute bits are a Unix mode: Unix and macOS. */
const UNIX_HOSTS = [3, 19]

export interface ArchiveFile {
  data: Uint8Array
  /** The only permission that is kept: the file's owner may run it. */
  executable: boolean
}

const decoder = new TextDecoder('utf-8', { fatal: false })

export function validateArchivePath(raw: string): string {
  if (raw.length === 0 || raw.length > MAX_ZIP_PATH_LENGTH) {
    throw new Error(`Invalid archive path length: ${raw.slice(0, 80)}`)
  }
  if (raw.includes('\\') || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || CONTROL_CHAR_RE.test(raw)) {
    throw new Error(`Unsafe archive path: ${raw.slice(0, 80)}`)
  }
  const normalized = raw.replace(/\/+$/u, '')
  if (normalized === '') return ''
  const parts = normalized.split('/')
  if (parts.length > 64) throw new Error(`Archive path is too deeply nested: ${raw.slice(0, 80)}`)
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..') {
      throw new Error(`Unsafe archive path segment: ${raw.slice(0, 80)}`)
    }
    if (WINDOWS_DEVICE_RE.test(part)) {
      throw new Error(`Reserved filename in archive: ${part}`)
    }
  }
  return parts.join('/')
}

function findEocd(view: DataView, length: number): number {
  const minOffset = Math.max(0, length - 65_557)
  for (let i = length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      const commentLen = view.getUint16(i + 20, true)
      if (i + 22 + commentLen === length) return i
    }
  }
  throw new Error('Not a valid ZIP archive (end of central directory not found).')
}

export function readZip(bytes: Uint8Array, limits: ZipLimits = LIMITS): Map<string, ArchiveFile> {
  if (bytes.byteLength > limits.archive) {
    throw new Error(`ZIP archive exceeds the ${limits.archive / 1024 / 1024} MB limit.`)
  }
  if (bytes.byteLength < 22) throw new Error('ZIP archive is too small or corrupted.')

  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEocd(view, bytes.byteLength)

  const diskNo = view.getUint16(eocd + 4, true)
  const cdDisk = view.getUint16(eocd + 6, true)
  const totalEntries = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)

  if (diskNo !== 0 || cdDisk !== 0) throw new Error('Multi-disk ZIP archives are not supported.')
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported.')
  }
  if (totalEntries > limits.entries) {
    throw new Error(`ZIP archive contains more than ${limits.entries} entries.`)
  }
  if (cdOffset + cdSize > bytes.byteLength) {
    throw new Error('ZIP central directory extends past the end of the file.')
  }

  const files = new Map<string, ArchiveFile>()
  let unpackedTotal = 0
  let cursor = cdOffset

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== CENTRAL_SIG) {
      throw new Error('ZIP central directory is damaged.')
    }
    const host = view.getUint8(cursor + 5)
    const flags = view.getUint16(cursor + 8, true)
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const externalAttr = view.getUint32(cursor + 38, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const nameEnd = cursor + 46 + nameLen
    const entryEnd = nameEnd + extraLen + commentLen
    if (entryEnd > bytes.byteLength) throw new Error('ZIP central directory entry is truncated.')

    const rawName = decoder.decode(bytes.subarray(cursor + 46, nameEnd))
    cursor = entryEnd

    if ((flags & 0x1) !== 0) throw new Error(`Encrypted ZIP entries are not supported: ${rawName}`)
    // Reject Unix symlinks (S_IFLNK = 0o120000).
    const unixMode = (externalAttr >>> 16) & 0o170000
    if (unixMode === 0o120000) throw new Error(`Symlinks are not allowed in ZIP archives: ${rawName}`)

    const isDir = rawName.endsWith('/') || unixMode === 0o040000
    const path = validateArchivePath(rawName)
    if (isDir || path === '') continue

    if (uncompressedSize > limits.unpacked || unpackedTotal + uncompressedSize > limits.unpacked) {
      throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
    }
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== LOCAL_SIG) {
      throw new Error(`ZIP local file header is damaged for ${path}.`)
    }
    const localNameLen = view.getUint16(localOffset + 26, true)
    const localExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > bytes.byteLength) throw new Error(`ZIP file data is truncated for ${path}.`)

    const compressed = buf.subarray(dataStart, dataEnd)
    let data: Uint8Array
    if (method === 0) {
      if (compressedSize !== uncompressedSize) throw new Error(`ZIP stored entry size mismatch for ${path}.`)
      data = new Uint8Array(compressed)
    } else if (method === 8) {
      const remaining = limits.unpacked - unpackedTotal
      if (remaining === 0) {
        const probe = new Uint8Array(inflateRawSync(compressed, { maxOutputLength: 1 }))
        if (probe.byteLength > 0) throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
        data = probe
      } else {
        data = new Uint8Array(inflateRawSync(compressed, { maxOutputLength: remaining }))
      }
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${path}.`)
    }

    unpackedTotal += data.byteLength
    if (unpackedTotal > limits.unpacked) {
      throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
    }
    files.set(path, { data, executable: UNIX_HOSTS.includes(host) && ((externalAttr >>> 16) & 0o100) !== 0 })
  }

  return files
}

/** Async variant using non-blocking zlib.inflateRaw for HTTP upload/import handlers. */
export async function readZipAsync(bytes: Uint8Array, limits: ZipLimits = LIMITS): Promise<Map<string, ArchiveFile>> {
  if (bytes.byteLength > limits.archive) {
    throw new Error(`ZIP archive exceeds the ${limits.archive / 1024 / 1024} MB limit.`)
  }
  if (bytes.byteLength < 22) throw new Error('ZIP archive is too small or corrupted.')

  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEocd(view, bytes.byteLength)

  const diskNo = view.getUint16(eocd + 4, true)
  const cdDisk = view.getUint16(eocd + 6, true)
  const totalEntries = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)

  if (diskNo !== 0 || cdDisk !== 0) throw new Error('Multi-disk ZIP archives are not supported.')
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported.')
  }
  if (totalEntries > limits.entries) {
    throw new Error(`ZIP archive contains more than ${limits.entries} entries.`)
  }
  if (cdOffset + cdSize > bytes.byteLength) {
    throw new Error('ZIP central directory extends past the end of the file.')
  }

  const files = new Map<string, ArchiveFile>()
  let unpackedTotal = 0
  let cursor = cdOffset

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== CENTRAL_SIG) {
      throw new Error('ZIP central directory is damaged.')
    }
    const host = view.getUint8(cursor + 5)
    const flags = view.getUint16(cursor + 8, true)
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const externalAttr = view.getUint32(cursor + 38, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const nameEnd = cursor + 46 + nameLen
    const entryEnd = nameEnd + extraLen + commentLen
    if (entryEnd > bytes.byteLength) throw new Error('ZIP central directory entry is truncated.')

    const rawName = decoder.decode(bytes.subarray(cursor + 46, nameEnd))
    cursor = entryEnd

    if ((flags & 0x1) !== 0) throw new Error(`Encrypted ZIP entries are not supported: ${rawName}`)
    const unixMode = (externalAttr >>> 16) & 0o170000
    if (unixMode === 0o120000) throw new Error(`Symlinks are not allowed in ZIP archives: ${rawName}`)

    const isDir = rawName.endsWith('/') || unixMode === 0o040000
    const path = validateArchivePath(rawName)
    if (isDir || path === '') continue

    if (uncompressedSize > limits.unpacked || unpackedTotal + uncompressedSize > limits.unpacked) {
      throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
    }
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== LOCAL_SIG) {
      throw new Error(`ZIP local file header is damaged for ${path}.`)
    }
    const localNameLen = view.getUint16(localOffset + 26, true)
    const localExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > bytes.byteLength) throw new Error(`ZIP file data is truncated for ${path}.`)

    const compressed = buf.subarray(dataStart, dataEnd)
    let data: Uint8Array
    if (method === 0) {
      if (compressedSize !== uncompressedSize) throw new Error(`ZIP stored entry size mismatch for ${path}.`)
      data = new Uint8Array(compressed)
    } else if (method === 8) {
      const remaining = limits.unpacked - unpackedTotal
      if (remaining === 0) {
        const probe = new Uint8Array(await inflateRawAsync(compressed, { maxOutputLength: 1 }) as Buffer)
        if (probe.byteLength > 0) throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
        data = probe
      } else {
        data = new Uint8Array(await inflateRawAsync(compressed, { maxOutputLength: remaining }) as Buffer)
      }
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${path}.`)
    }

    unpackedTotal += data.byteLength
    if (unpackedTotal > limits.unpacked) {
      throw new Error(`ZIP archive exceeds the ${limits.unpacked / 1024 / 1024} MB unpacked limit.`)
    }
    files.set(path, { data, executable: UNIX_HOSTS.includes(host) && ((externalAttr >>> 16) & 0o100) !== 0 })
  }

  return files
}
