/** Writes pets to <dshHome>/pets/, from Petdex and from ZIP files. */
import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** A failure that the page shows as it is. */
export class Refusal extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** `source` is the address of its page at Petdex, or `zip`. */
export interface NewPet { id: string; name: string; by?: string; license?: string; source: string; type: string; body: Buffer }

/** Text about a pet, which comes from strangers. */
export const text = (value: unknown, most = 40): string | undefined => typeof value === 'string' && value.trim() ? value.trim().slice(0, most) : undefined

/** The id must match `ID`, and the body must be a sheet. */
export async function savePet(pets: string, { id, name, by, license, source, type, body }: NewPet): Promise<void> {
  const folder = join(pets, id)
  const file = `spritesheet.${type.slice('image/'.length)}`
  const partial = join(folder, `${randomUUID()}.partial`)
  await mkdir(folder, { recursive: true })
  try {
    await writeFile(join(folder, 'pet.json'), `${JSON.stringify({ id, displayName: name, author: by, license, source }, undefined, 2)}\n`)
    // The sheet is what makes a pet, so it comes last and whole.
    await writeFile(partial, body)
    await rename(partial, join(folder, file))
    const alternate = file.endsWith('.webp') ? 'spritesheet.png' : 'spritesheet.webp'
    await rm(join(folder, alternate), { force: true })
  } finally {
    await rm(partial, { force: true })
  }
}
