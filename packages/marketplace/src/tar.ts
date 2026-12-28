/**
 * Reads the tar archives that git writes. Bun.Archive hides three things an install depends on: which files are
 * executable, which entries are links, and the commit, which git puts in the archive's global header.
 */

export interface TreeFile { data: Uint8Array; executable: boolean }

export interface Tree {
  commit?: string
  /** By path below the archive's top folder, with forward slashes. */
  files: Map<string, TreeFile>
  /** Entries that were left out because they point somewhere else. */
  links: string[]
}

const BLOCK = 512
const decoder = new TextDecoder()

/** Unpack `archive`, keeping the files that `wanted` accepts. */
export function readTar(archive: Uint8Array, maxFiles: number, wanted: (path: string) => boolean = () => true): Tree {
  const tree: Tree = { files: new Map(), links: [] }
  const seenFolded = new Map<string, string>()
  const seenDirs = new Set<string>()
  const claimPath = (path: string): void => {
    const folded = path.toLowerCase()
    const existing = seenFolded.get(folded)
    if (existing !== undefined) throw new Error(`The archive has conflicting paths: ${JSON.stringify(existing)} and ${JSON.stringify(path)}`)
    const parts = folded.split('/')
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(0, i).join('/')
      if (seenFolded.has(parent)) throw new Error(`The archive has conflicting file and directory: ${JSON.stringify(path)}`)
      seenDirs.add(parent)
    }
    if (seenDirs.has(folded)) throw new Error(`The archive has conflicting file and directory: ${JSON.stringify(path)}`)
    seenFolded.set(folded, path)
  }
  let extended: Record<string, string> = Object.create(null) as Record<string, string>
  let count = 0
  for (let at = 0; at + BLOCK <= archive.length;) {
    const header = archive.subarray(at, at + BLOCK)
    if (header.every(byte => byte === 0)) return tree
    checkSum(header)
    const type = String.fromCharCode(header[156] as number)
    let size: number
    if ('size' in extended) {
      if (!/^\d+$/u.test(extended.size ?? '')) throw new Error('The archive is damaged.')
      size = Number(extended.size)
    } else {
      size = octal(header, 124, 12)
    }
    const start = at + BLOCK
    if (!Number.isSafeInteger(size) || size < 0 || start + size > archive.length) throw new Error('The archive is damaged.')
    const data = archive.subarray(start, start + size)
    at = start + Math.ceil(size / BLOCK) * BLOCK
    if (type === 'g') {
      const { comment } = records(data)
      if (comment !== undefined && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(comment)) tree.commit = comment
      continue
    }
    if (type === 'x') {
      extended = records(data)
      continue
    }
    const prefix = text(header, 345, 155)
    const name = extended.path ?? (prefix ? `${prefix}/${text(header, 0, 100)}` : text(header, 0, 100))
    extended = Object.create(null) as Record<string, string>
    if (type === '5') continue
    if (++count > maxFiles) throw new Error(`The archive has more than ${maxFiles} files.`)
    const path = safePath(name)
    if (type === '1' || type === '2') tree.links.push(path)
    else if (type !== '0' && type !== '\0') throw new Error(`The archive has an entry of an unknown kind: ${path}`)
    else if (wanted(path)) {
      claimPath(path)
      tree.files.set(path, { data, executable: (octal(header, 100, 8) & 0o100) !== 0 })
    }
  }
  throw new Error('The archive ends too early.')
}

/** The path without the archive's top folder. Anything that could leave the target folder fails the whole archive. */
function safePath(name: string): string {
  const parts = name.split('/')
  // On Windows a colon can name a stream or a drive.
  if (parts.some(part => part === '' || part === '.' || part === '..') || /[\\\0]/u.test(name)
    || (process.platform === 'win32' && /[<>:"|?*]|[. ](?:\/|$)/u.test(name))) throw new Error(`The archive has an unsafe path: ${JSON.stringify(name)}`)
  if (parts.length < 2) throw new Error(`The archive has a file outside its top folder: ${JSON.stringify(name)}`)
  return parts.slice(1).join('/')
}

function text(header: Uint8Array, offset: number, length: number): string {
  const field = header.subarray(offset, offset + length)
  const end = field.indexOf(0)
  return decoder.decode(end < 0 ? field : field.subarray(0, end))
}

function octal(header: Uint8Array, offset: number, length: number): number {
  const digits = text(header, offset, length).trim()
  return /^[0-7]+$/u.test(digits) ? Number.parseInt(digits, 8) : digits === '' ? 0 : Number.NaN
}

function checkSum(header: Uint8Array): void {
  let sum = 0
  for (let index = 0; index < BLOCK; index++) sum += index >= 148 && index < 156 ? 32 : header[index] as number
  if (sum !== octal(header, 148, 8)) throw new Error('The archive is damaged.')
}

/** "<length> <key>=<value>\n", where the length counts the whole record in bytes. */
function records(data: Uint8Array): Record<string, string> {
  const found: Record<string, string> = Object.create(null) as Record<string, string>
  for (let at = 0; at < data.length;) {
    const space = data.indexOf(32, at)
    if (space <= at) throw new Error('The archive is damaged.')
    const lengthText = decoder.decode(data.subarray(at, space))
    if (!/^\d+$/u.test(lengthText)) throw new Error('The archive is damaged.')
    const length = Number(lengthText)
    if (!Number.isSafeInteger(length) || length < 5 || at + length > data.length || space >= at + length - 1 || data[at + length - 1] !== 0x0a) {
      throw new Error('The archive is damaged.')
    }
    const record = decoder.decode(data.subarray(space + 1, at + length - 1))
    const equals = record.indexOf('=')
    if (equals <= 0) throw new Error('The archive is damaged.')
    found[record.slice(0, equals)] = record.slice(equals + 1)
    at += length
  }
  return found
}
