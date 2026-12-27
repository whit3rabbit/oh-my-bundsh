/**
 * Serves the pets on this computer to the page: ours, and those that Petdex or Codex installed in the user's home
 * folder. client.js does the rest. Nothing is downloaded, and nothing is written.
 */
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

export const name = 'bundsh-pet'

export const inject = ['webServer']

const ROUTE = '/bundsh-pet'

/** The part of the engine that is used here. Its package is not among our dependencies. */
interface Engine {
  webServer: {
    register(route: {
      kind: 'prefix'; auth: 'required'; path: string
      handler(req: IncomingMessage, res: ServerResponse): Promise<void>
    }): () => void
  }
}

/** `petdex install` writes to both folders in the home folder, so a pet that is in both is listed once, from the first. */
const folders = {
  bundled: resolve(import.meta.dir, '../pets'),
  petdex: join(homedir(), '.petdex/pets'),
  codex: join(homedir(), '.codex/pets'),
}
type Source = keyof typeof folders

export interface Pet { id: string; source: Source; name: string }

const ID = /^[a-z\d][a-z\d-]{0,79}$/u
/** The largest sheet seen on Petdex is about 2.5 MB. */
const LARGEST = 8 * 1024 * 1024

/** The type and size of a PNG or WebP picture, from its first 30 bytes. The name of a file says nothing about it. */
export function pictureOf(head: Buffer): { type: string; width: number; height: number } | undefined {
  if (head.length < 30) return undefined
  if (head.readUInt32BE(0) === 0x89504E47) return { type: 'image/png', width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
  if (head.toString('latin1', 0, 4) !== 'RIFF' || head.toString('latin1', 8, 12) !== 'WEBP') return undefined
  const type = 'image/webp'
  switch (head.toString('latin1', 12, 16)) {
    case 'VP8X': return { type, width: head.readUIntLE(24, 3) + 1, height: head.readUIntLE(27, 3) + 1 }
    case 'VP8L': { const bits = head.readUInt32LE(21); return { type, width: (bits & 0x3FFF) + 1, height: (bits >>> 14 & 0x3FFF) + 1 } }
    case 'VP8 ': return { type, width: head.readUInt16LE(26) & 0x3FFF, height: head.readUInt16LE(28) & 0x3FFF }
    default: return undefined
  }
}

/** Open a pet's sheet if it is one: a picture of 8 columns and 9 or 11 rows, in the pet's own folder. */
async function sheet<T>(source: Source, id: string, use: (type: string, read: () => Promise<Buffer>) => T | Promise<T>): Promise<T | undefined> {
  const root = await realpath(folders[source]).catch(() => undefined)
  if (root === undefined) return undefined
  for (const name of ['spritesheet.webp', 'spritesheet.png']) {
    // Another program made these folders. A link in one must not hand out a picture from somewhere else.
    const path = await realpath(join(root, id, name)).catch(() => undefined)
    if (!path?.startsWith(join(root, id) + sep)) continue
    const handle = await open(path, 'r').catch(() => undefined)
    if (!handle) continue
    try {
      const file = await handle.stat()
      if (!file.isFile() || file.size > LARGEST) continue
      const head = Buffer.alloc(30)
      const { bytesRead } = await handle.read(head, 0, 30, 0)
      const picture = pictureOf(head.subarray(0, bytesRead))
      if (picture?.width !== 1536 || ![1872, 2288].includes(picture.height)) continue
      return await use(picture.type, () => handle.readFile())
    } finally {
      await handle.close()
    }
  }
  return undefined
}

async function nameOf(source: Source, id: string): Promise<string> {
  try {
    const file = join(folders[source], id, 'pet.json')
    const { size } = await stat(file)
    const { displayName } = size > 64 * 1024 ? {} : JSON.parse(await readFile(file, 'utf8')) as { displayName?: unknown }
    if (typeof displayName === 'string' && displayName.trim()) return displayName.trim().slice(0, 40)
  } catch { /* The sheet alone makes a pet. */ }
  return id
}

export async function listPets(): Promise<Pet[]> {
  const pets = new Map<string, Pet>()
  for (const source of Object.keys(folders) as Source[]) {
    const ids = (await readdir(folders[source]).catch(() => [])).filter(id => ID.test(id)).sort()
    for (const id of ids) {
      const key = source === 'bundled' ? `bundled/${id}` : id
      if (!pets.has(key) && await sheet(source, id, () => true)) pets.set(key, { id, source, name: await nameOf(source, id) })
    }
  }
  return [...pets.values()]
}

async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const [, , source, id, ...rest] = req.method === 'GET' ? new URL(req.url ?? '', 'http://localhost').pathname.split('/') : []
  const send = (type: string, body: Buffer | string, cache: string): true => {
    res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': cache })
    res.end(body)
    return true
  }
  if (source === 'list' && id === undefined) {
    send('application/json; charset=utf-8', JSON.stringify(await listPets()), 'no-store')
    return
  }
  const known = source !== undefined && Object.hasOwn(folders, source) && id !== undefined && ID.test(id) && rest.length === 0
  if (known && await sheet(source as Source, id, async (type, read) => send(type, await read(), 'private, max-age=3600'))) return
  res.writeHead(404)
  res.end()
}

export function apply(ctx: Context): void {
  const { webServer } = ctx as unknown as Engine
  ctx.effect(() => webServer.register({ kind: 'prefix', auth: 'required', path: ROUTE, handler: answer }), 'bundsh-pet: pets')
}
