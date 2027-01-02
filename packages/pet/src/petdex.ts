/**
 * Browses Petdex and downloads pets from it, only while the user has it connected. The page never contacts Petdex, and
 * a search runs here in Petdex's list, so what the user types stays on this computer.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { ID, LARGEST, pictureOf, sheetOf } from './picture.ts'
import { Refusal, savePet, text } from './store.ts'

export interface Addresses { petdex: string; assets: string }

/** A pet in Petdex's list. */
interface Entry { id: string; name: string; kind: string; by?: string; sheet: string }

const PAGE = 24
/** Petdex's own cache lasts 5 minutes. */
const FRESH = 10 * 60_000
const TIMEOUT = 60_000
const MB = 1024 * 1024

export class Petdex {
  /** The pets that were downloaded here or came in a ZIP file. Petdex's own tool has another folder, which is not ours to change. */
  readonly pets: string
  readonly #settings: string
  readonly #at: Addresses
  #list: { until: number; entries: Promise<Entry[]> } | undefined
  #connectedCache: { mtimeMs: number; ctimeMs: number; size: number; ino: number; value: boolean } | undefined

  constructor(home: string, at: Addresses) {
    this.pets = join(home, 'pets')
    this.#settings = join(home, 'pet.json')
    this.#at = at
  }

  /** Off unless the file says otherwise, also when it is damaged. */
  async connected(): Promise<boolean> {
    const st = await stat(this.#settings).catch(() => undefined)
    if (!st || !st.isFile()) {
      this.#connectedCache = undefined
      return false
    }
    const cached = this.#connectedCache
    if (cached && cached.mtimeMs === st.mtimeMs && cached.ctimeMs === st.ctimeMs && cached.size === st.size && cached.ino === st.ino) {
      return cached.value
    }
    let value = false
    try {
      value = (JSON.parse(await readFile(this.#settings, 'utf8')) as { petdex?: unknown }).petdex === true
    } catch {
      value = false
    }
    this.#connectedCache = { mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, ino: st.ino, value }
    return value
  }

  async connect(on: boolean): Promise<void> {
    const partial = `${this.#settings}.${randomUUID()}.partial`
    await mkdir(dirname(this.#settings), { recursive: true })
    try {
      await writeFile(partial, `${JSON.stringify({ petdex: on })}\n`)
      await rename(partial, this.#settings)
    } finally {
      await rm(partial, { force: true })
    }
    const st = await stat(this.#settings).catch(() => undefined)
    this.#connectedCache = st && st.isFile() ? { mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, ino: st.ino, value: on } : undefined
    if (!on) this.#list = undefined
  }

  async search(query: string, from: number): Promise<{ total: number; pets: Omit<Entry, 'sheet'>[] }> {
    const words = query.toLowerCase().split(/\s+/u).filter(Boolean)
    const found = (await this.#entries()).filter(({ id, name, kind, by }) => {
      const text = `${id} ${name} ${kind} ${by ?? ''}`.toLowerCase()
      return words.every(word => text.includes(word))
    })
    return { total: found.length, pets: found.slice(from, from + PAGE).map(({ sheet: _, ...pet }) => pet) }
  }

  /** The first row of a pet, 6 frames wide. It is about 45 KB, and the whole sheet about 2 MB. */
  async preview(id: string): Promise<{ type: string; body: Buffer }> {
    await this.#find(id)
    const body = await this.#get(`${this.#at.assets}/pets/${id}/preview.webp`, MB)
    const picture = pictureOf(body)
    if (picture?.width !== 1152 || picture.height !== 208) throw new Refusal(404, 'This pet has no preview.')
    return { type: picture.type, body }
  }

  async install(id: string): Promise<void> {
    const { name, by, sheet } = await this.#find(id)
    const body = await this.#get(sheet, LARGEST)
    const picture = sheetOf(body)
    if (!picture) throw new Refusal(502, `${name} is not in the format of a pet.`)
    await savePet(this.pets, { id, name, by, source: `https://petdex.dev/pets/${id}`, type: picture.type, body })
  }

  async remove(id: string): Promise<void> {
    await rm(join(this.pets, id), { recursive: true, force: true })
  }

  async #find(id: string): Promise<Entry> {
    const entry = (await this.#entries()).find(pet => pet.id === id)
    if (!entry) throw new Refusal(404, 'Petdex has no such pet.')
    return entry
  }

  async #entries(): Promise<Entry[]> {
    if (!await this.connected()) {
      this.#list = undefined
      throw new Refusal(403, 'Petdex is not connected.')
    }
    if (this.#list && Date.now() < this.#list.until) return this.#list.entries
    const list = { until: Date.now() + FRESH, entries: this.#read() }
    this.#list = list
    // The next request tries again.
    list.entries.catch(() => { if (this.#list === list) this.#list = undefined })
    return list.entries
  }

  async #read(): Promise<Entry[]> {
    let pets: unknown
    try {
      ({ pets } = JSON.parse((await this.#get(`${this.#at.petdex}/api/manifest`, 32 * MB)).toString('utf8')) as { pets?: unknown })
    } catch (error) {
      if (error instanceof SyntaxError) throw new Refusal(502, 'Petdex sent a list that cannot be read.')
      throw error
    }
    if (!Array.isArray(pets)) throw new Refusal(502, 'Petdex sent a list that cannot be read.')
    return pets.flatMap((pet: Record<string, unknown> | null) => {
      const { slug, displayName, kind, submittedBy, spritesheetUrl } = pet ?? {}
      if (typeof slug !== 'string' || !ID.test(slug) || typeof spritesheetUrl !== 'string' || !this.#isAsset(spritesheetUrl)) return []
      const by = text(submittedBy, 60)
      return [{ id: slug, name: text(displayName, 60) ?? slug, kind: text(kind, 60) ?? '', sheet: spritesheetUrl, ...by && { by } }]
    })
  }

  /** The list comes from outside. It must not send us to another server, such as one in the user's own network. */
  #isAsset(address: string): boolean {
    return URL.canParse(address) && new URL(address).href.startsWith(`${this.#at.assets}/`)
  }

  async #get(address: string, most: number): Promise<Buffer> {
    if (!await this.connected()) throw new Refusal(403, 'Petdex is not connected.')
    const options = { signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'bundsh' } }
    try {
      let response = await fetch(address, { ...options, redirect: 'manual' })
      const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : undefined
      // Its list is a redirect to the server of its files.
      if (next && this.#isAsset(next)) response = await fetch(next, { ...options, redirect: 'error' })
      if (response.status === 404) throw new Refusal(404, 'Petdex does not have this file.')
      if (!response.ok || !response.body) throw new Refusal(502, `Petdex answered ${response.status}.`)
      const chunks: Uint8Array[] = []
      let size = 0
      for await (const chunk of response.body) {
        size += chunk.length
        if (size > most) throw new Refusal(502, 'Petdex sent a file that is too large.')
        chunks.push(chunk)
      }
      return Buffer.concat(chunks)
    } catch (error) {
      if (error instanceof Refusal) throw error
      throw new Refusal(502, 'Petdex could not be reached.')
    }
  }
}
