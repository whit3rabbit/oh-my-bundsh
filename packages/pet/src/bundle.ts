/** Reads a pet from a ZIP file with a sheet and a pet.json, as Petdex and Codex have them. Everything else in there is ignored. */
import type { IncomingMessage } from 'node:http'
import { LARGEST, pictureOf, sheetOf } from './picture.ts'
import { Refusal, text, type NewPet } from './store.ts'
import { readZip, readZipAsync, type ZipLimits } from './zip.ts'

const MB = 1024 * 1024
/** A sheet does not get smaller in a ZIP file, so this is the largest one and some room. */
const LIMITS: ZipLimits = { archive: LARGEST + MB, unpacked: 2 * LARGEST, entries: 100 }
const SHEETS = ['spritesheet.webp', 'spritesheet.png']

const base = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
const slug = (value: unknown): string => typeof value === 'string' ? value.slice(0, 200).toLowerCase().replace(/[^a-z\d]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 80).replace(/-$/u, '') : ''

function petFromZip(packed: ReturnType<typeof readZip>, file: string): NewPet {
  // The Finder adds a folder with files of the same names.
  const sheets = [...packed.keys()].filter(path => SHEETS.includes(base(path)) && !path.startsWith('__MACOSX/'))
  const folders = new Set(sheets.map(path => path.slice(0, -base(path).length)))
  const [folder] = folders
  if (folder === undefined) throw new Refusal(400, 'There is no pet in this ZIP file. It needs a spritesheet.webp or spritesheet.png.')
  if (folders.size > 1) throw new Refusal(400, 'There are several pets in this ZIP file. Put each one into a ZIP file of its own.')
  const body = Buffer.from(packed.get(SHEETS.map(name => folder + name).find(path => packed.has(path)) ?? '')?.data ?? [])
  if (body.length > LARGEST) throw new Refusal(400, 'The sheet of a pet may have at most 8 MB.')
  const picture = pictureOf(body)
  if (!picture) throw new Refusal(400, 'The sheet is not a PNG or WebP picture.')
  if (!sheetOf(body)) throw new Refusal(400, `The sheet has ${picture.width} x ${picture.height} pixels. It must have 1536 x 1872, or 1536 x 2288.`)

  let about: Record<string, unknown> = {}
  const json = packed.get(`${folder}pet.json`)?.data
  if (json) {
    try {
      about = Object(JSON.parse(Buffer.from(json).toString('utf8').replace(/^\uFEFF/u, ''))) as typeof about
    } catch {
      throw new Refusal(400, 'The pet.json in this ZIP file is not valid JSON.')
    }
  }
  const name = text(about.displayName)
  const id = slug(about.id) || slug(name) || slug(file.replace(/\.zip$/iu, '')) || 'pet'
  return { id, name: name ?? id, by: text(about.author), license: text(about.license), source: 'zip', type: picture.type, body }
}

/** `file` is the name of the ZIP file, for a pet that has no name of its own. */
export function readPet(zip: Buffer, file: string): NewPet {
  let packed: ReturnType<typeof readZip>
  try {
    packed = readZip(zip, LIMITS)
  } catch (error) {
    throw new Refusal(400, (error as Error).message)
  }
  return petFromZip(packed, file)
}

/** Async variant of `readPet()` so HTTP handlers do not block the event loop while inflating ZIP entries. */
export async function readPetAsync(zip: Buffer, file: string): Promise<NewPet> {
  let packed: ReturnType<typeof readZip>
  try {
    packed = await readZipAsync(zip, LIMITS)
  } catch (error) {
    throw new Refusal(400, (error as Error).message)
  }
  return petFromZip(packed, file)
}

/** The ZIP file that the page sends. One that is a little too large is still read to its end, or the page would not learn why it is refused. */
export async function receive(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length
    if (size <= LIMITS.archive) parts.push(part)
    else if (size > 8 * LIMITS.archive) break
  }
  if (size > LIMITS.archive) throw new Refusal(413, 'The ZIP file of a pet may have at most 9 MB.')
  return Buffer.concat(parts)
}
