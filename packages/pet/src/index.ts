/**
 * Serves the pets on this computer to the page: ours, those downloaded here, and those that Petdex or Codex installed in
 * the user's home folder. client.js does the rest. petdex.ts goes online, and only after the user connected it.
 */
import { open, readdir, realpath } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { Petdex, Refusal, type Addresses } from './petdex.ts'
import { ID, LARGEST, sheetOf } from './picture.ts'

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

const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')

/** `petdex install` writes to both folders in the home folder, so a pet that is in several is listed once, from the first. */
const folders = {
  bundled: resolve(import.meta.dir, '../pets'),
  downloaded: join(home, 'pets'),
  petdex: join(homedir(), '.petdex/pets'),
  codex: join(homedir(), '.codex/pets'),
}
type Source = keyof typeof folders

export interface Pet { id: string; source: Source; name: string; by?: string }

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
      const picture = sheetOf(head.subarray(0, bytesRead))
      if (!picture) continue
      return await use(picture.type, () => handle.readFile())
    } finally {
      await handle.close()
    }
  }
  return undefined
}

async function describe(source: Source, id: string): Promise<{ name: string; by?: string }> {
  try {
    const root = await realpath(folders[source]).catch(() => undefined)
    if (root === undefined) return { name: id }
    const path = await realpath(join(root, id, 'pet.json')).catch(() => undefined)
    if (!path?.startsWith(join(root, id) + sep)) return { name: id }
    const handle = await open(path, 'r').catch(() => undefined)
    if (!handle) return { name: id }
    let raw: string
    try {
      const file = await handle.stat()
      if (!file.isFile() || file.size > 64 * 1024) return { name: id }
      raw = await handle.readFile('utf8')
    } finally {
      await handle.close()
    }
    const { displayName, author } = JSON.parse(raw) as { displayName?: unknown; author?: unknown }
    const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : undefined
    const by = text(author)
    return { name: text(displayName) ?? id, ...by && { by } }
  } catch { /* The sheet alone makes a pet. */ }
  return { name: id }
}

export async function listPets(): Promise<Pet[]> {
  const pets = new Map<string, Pet>()
  for (const source of Object.keys(folders) as Source[]) {
    const ids = (await readdir(folders[source]).catch(() => [])).filter(id => ID.test(id)).sort()
    for (const id of ids) {
      const key = source === 'bundled' ? `bundled/${id}` : id
      if (!pets.has(key) && await sheet(source, id, () => true)) pets.set(key, { id, source, ...await describe(source, id) })
    }
  }
  return [...pets.values()]
}

type Send = (type: string, body: Buffer | string, cache: string) => true

async function answer(petdex: Petdex, req: IncomingMessage, res: ServerResponse): Promise<void> {
  let url: URL
  try {
    url = new URL(req.url ?? '', 'http://localhost')
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  const { pathname, searchParams } = url
  const [, , source, id, ...rest] = pathname.split('/')
  const send: Send = (type, body, cache) => {
    res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': cache })
    res.end(body)
    return true
  }
  if (source === 'online' && rest.length < 2) {
    try {
      const value = await online(petdex, req, id, rest[0], searchParams, send)
      if (value === true) return
      if (value) {
        send('application/json; charset=utf-8', JSON.stringify(value), 'no-store')
        return
      }
    } catch (error) {
      const known = error instanceof Refusal
      res.writeHead(known ? error.status : 500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify({ error: known ? error.message : 'This did not work. The pet could not be read or saved.' }))
      return
    }
  } else if (req.method === 'GET' && source === 'list' && id === undefined) {
    send('application/json; charset=utf-8', JSON.stringify(await listPets()), 'no-store')
    return
  } else {
    const known = req.method === 'GET' && source !== undefined && Object.hasOwn(folders, source) && id !== undefined && ID.test(id) && rest.length === 0
    if (known && await sheet(source as Source, id, async (type, read) => send(type, await read(), 'private, max-age=3600'))) return
  }
  res.writeHead(404)
  res.end()
}

/** What the settings page asks for. Undefined for an address that does not exist, true when the answer is sent. */
async function online(petdex: Petdex, req: IncomingMessage, action: string | undefined, id: string | undefined, search: URLSearchParams, send: Send): Promise<object | true | undefined> {
  if (req.method === 'GET') {
    if (action === 'state' && id === undefined) return { connected: await petdex.connected() }
    if (action === 'search' && id === undefined) return petdex.search(search.get('q')?.slice(0, 100) ?? '', Math.max(0, Math.trunc(Number(search.get('from'))) || 0))
    if (action === 'preview' && id !== undefined && ID.test(id)) {
      const { type, body } = await petdex.preview(id)
      return send(type, body, 'private, max-age=86400')
    }
    return undefined
  }
  if (req.method !== 'POST') return undefined
  // Another website can make the browser post here, but not with a header of its own.
  if (req.headers['x-bundsh-pet'] !== '1') throw new Refusal(403, 'This request does not come from the settings page.')
  if (id === undefined && (action === 'connect' || action === 'disconnect')) {
    await petdex.connect(action === 'connect')
    return { connected: action === 'connect' }
  }
  if (id === undefined || !ID.test(id)) return undefined
  if (action === 'install') await petdex.install(id)
  else if (action === 'remove') await petdex.remove(id)
  else return undefined
  return { id }
}

export function apply(ctx: Context, config?: Partial<Addresses>): void {
  const { webServer } = ctx as unknown as Engine
  // The addresses can be set for tests.
  const petdex = new Petdex(home, { petdex: config?.petdex ?? 'https://petdex.dev', assets: config?.assets ?? 'https://assets.petdex.dev' })
  ctx.effect(() => webServer.register({ kind: 'prefix', auth: 'required', path: ROUTE, handler: (req, res) => answer(petdex, req, res) }), 'bundsh-pet: pets')
}
