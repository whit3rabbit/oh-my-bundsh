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

const savingLocks = new Map<string, Promise<void>>()

async function withFolderLock<T>(folder: string, work: () => Promise<T>): Promise<T> {
  const previous = savingLocks.get(folder) ?? Promise.resolve()
  const run = previous.then(work, work)
  const tail = run.then(() => undefined, () => undefined)
  savingLocks.set(folder, tail)
  try {
    return await run
  } finally {
    if (savingLocks.get(folder) === tail) savingLocks.delete(folder)
  }
}

/** The id must match `ID`, and the body must be a sheet. */
export async function savePet(pets: string, { id, name, by, license, source, type, body }: NewPet): Promise<void> {
  const folder = join(pets, id)
  await withFolderLock(folder, async () => {
    const file = `spritesheet.${type.slice('image/'.length)}`
    const partialMeta = join(folder, `${randomUUID()}.pet.partial`)
    const partialSheet = join(folder, `${randomUUID()}.partial`)
    await mkdir(folder, { recursive: true })
    try {
      await writeFile(partialMeta, `${JSON.stringify({ id, displayName: name, author: by, license, source }, undefined, 2)}\n`)
      await rename(partialMeta, join(folder, 'pet.json'))
      // The sheet is what makes a pet, so it comes last and whole.
      await writeFile(partialSheet, body)
      await rename(partialSheet, join(folder, file))
      const alternate = file.endsWith('.webp') ? 'spritesheet.png' : 'spritesheet.webp'
      await rm(join(folder, alternate), { force: true })
    } finally {
      await rm(partialMeta, { force: true })
      await rm(partialSheet, { force: true })
    }
  })
}
