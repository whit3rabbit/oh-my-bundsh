/** The route in the real engine, the pictures that come with it, and client.js in jsdom with a stand-in for the engine and for time. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { readPet } from '../packages/pet/src/bundle.ts'
import { pictureOf } from '../packages/pet/src/picture.ts'
import { drawWhale } from '../scripts/draw-whale.ts'
import { bundsh, freshEnv, open, packages, temp } from './helpers.ts'
import { makeZip, type ZipEntry } from './make-zip.ts'

const root = join(packages, 'pet')
/** What the engine gives the page for a request. Through a variable: the submodule has its own type check. */
interface PendingApproval { answerable: boolean; result: Promise<string>; abort(reason: unknown): void }
const engineApproval = join(packages, '../upstream/dsh-bun/packages/client/ui-approval/src/client/contract/slots.ts')
const { PendingApproval } = await import(engineApproval) as { PendingApproval: new (session: string, request: object) => PendingApproval }
const bundled = readdirSync(join(root, 'pets'), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
const sheetOf = (id: string): string => join(root, 'pets', id, 'spritesheet.webp')
/** The number of frames in each row of the format, which client.js must play and every sheet must have. */
const FRAMES = [6, 8, 8, 4, 5, 8, 6, 6, 6]

// Windows takes the home folder from another variable.
const homeEnv = (home: string): Record<string, string> => ({ HOME: home, USERPROFILE: home })

test('the engine lists and serves the pets on this computer, and no other file', async () => {
  const home = temp()
  const env = freshEnv(homeEnv(home))
  const plant = (folder: string, id: string, file = 'spritesheet.webp'): string => {
    mkdirSync(join(home, folder, id), { recursive: true })
    return join(home, folder, id, file)
  }
  const good = readFileSync(sheetOf('otto'))
  for (const folder of ['.petdex/pets', '.codex/pets']) writeFileSync(plant(folder, 'both'), good)
  writeFileSync(plant('.petdex/pets', 'both', 'pet.json'), JSON.stringify({ displayName: `<b>${'x'.repeat(100)}` }))
  writeFileSync(plant('.codex/pets', 'mine', 'spritesheet.png'), drawWhale())
  writeFileSync(plant('.codex/pets', 'mine', 'pet.json'), 'not JSON')
  // What a hostile or broken pet could be.
  writeFileSync(plant('.petdex/pets', 'text'), 'password')
  const wrong = drawWhale()
  wrong.writeUInt32BE(1535, 16)
  writeFileSync(plant('.petdex/pets', 'size', 'spritesheet.png'), wrong)
  writeFileSync(plant('.petdex/pets', 'huge', 'spritesheet.png'), Buffer.concat([drawWhale(), Buffer.alloc(8 * 1024 * 1024)]))
  writeFileSync(plant('.petdex/pets', 'Upper'), good)
  mkdirSync(join(home, 'elsewhere'))
  writeFileSync(join(home, 'elsewhere/spritesheet.webp'), good)
  if (process.platform !== 'win32') {
    symlinkSync(join(home, 'elsewhere/spritesheet.webp'), plant('.petdex/pets', 'link'))
    symlinkSync(join(home, 'elsewhere'), join(home, '.petdex/pets/linked'))
  }

  expect((await bundsh(env, 'plugin', 'list')).stdout).toMatch(/^off +pet\b/mu)
  expect((await bundsh(env, 'plugin', 'enable', 'pet')).code).toBe(0)
  await open(env, async (page, get) => {
    expect(page).toContain('@bundsh/pet')
    const list = await (await get('/bundsh-pet/list')).json() as { id: string; source: string; name: string }[]
    expect(list.filter(({ source }) => source === 'bundled').map(({ id }) => id)).toEqual(bundled)
    expect(list.find(({ id }) => id === 'whale')?.name).toBe('Whale')
    expect(list.filter(({ source }) => source !== 'bundled')).toEqual([
      { id: 'both', source: 'petdex', name: `<b>${'x'.repeat(37)}` },
      { id: 'mine', source: 'codex', name: 'mine' },
    ])
    for (const [path, type, bytes] of [['bundled/otto', 'image/webp', good], ['codex/mine', 'image/png', drawWhale()]] as const) {
      const answer = await get(`/bundsh-pet/${path}`)
      expect(answer.status, path).toBe(200)
      expect(answer.headers.get('content-type')).toBe(type)
      expect(answer.headers.get('x-content-type-options')).toBe('nosniff')
      expect(Buffer.from(await answer.arrayBuffer()).equals(bytes)).toBe(true)
      expect((await fetch(answer.url)).status, 'without the cookie').toBe(401)
    }
    for (const path of ['', 'bundled', 'bundled/', 'bundled/none', 'bundled/otto/pet.json', 'bundled/..%2fpets%2fotto', 'constructor/otto', 'petdex/text', 'petdex/size', 'petdex/huge', 'petdex/Upper', 'petdex/link', 'petdex/linked', 'petdex/..', 'petdex/%2e%2e']) {
      expect((await get(`/bundsh-pet/${path}`)).status, path).toBe(404)
    }
  })
}, 60_000)

test('Petdex is asked only while it is connected, and what it sends is not trusted', async () => {
  const good = readFileSync(sheetOf('otto'))
  // The header of a lossless WebP of 1152x208. The bundled sheets are lossy, so they do not cover this format.
  const preview = Buffer.concat([Buffer.from('RIFF0000WEBPVP8L0000/', 'latin1'), Buffer.alloc(64)])
  preview.writeUInt32LE(1152 - 1 | 208 - 1 << 14, 21)
  const asked: string[] = []
  const other = Bun.serve({ port: 0, fetch: ({ url }) => { asked.push(`other ${url}`); return new Response(good) } })
  const petdex = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname, origin } = new URL(request.url)
      asked.push(pathname)
      const entry = (slug: unknown, file: string, more = {}): object => ({ slug, displayName: `The ${String(slug)}`, kind: 'creature', submittedBy: 'Ann', spritesheetUrl: `${origin}/files/${file}`, ...more })
      switch (pathname) {
        case '/api/manifest': return Response.redirect(`${origin}/files/list.json`, 307)
        case '/files/list.json': return Response.json({ pets: [
          entry('fine', 'fine.webp', { displayName: '<b>Fine</b>' }), entry('text', 'text.webp'), entry('huge', 'huge.webp'), entry('moved', 'moved.webp'),
          entry('elsewhere', '', { spritesheetUrl: `${other.url}fine.webp` }), entry('disguised', '', { spritesheetUrl: `${origin}/files/../../x` }), entry('../up', 'fine.webp'), entry(7, 'fine.webp'), null,
          ...Array.from({ length: 30 }, (_, index) => entry(`more-${index}`, 'fine.webp', { displayName: undefined, submittedBy: null })),
        ] })
        case '/files/fine.webp': return new Response(good)
        case '/files/text.webp': return new Response('<script>')
        case '/files/huge.webp': return new Response(Buffer.concat([good, Buffer.alloc(8 * 1024 * 1024)]))
        case '/files/moved.webp': return Response.redirect(`${other.url}fine.webp`, 302)
        case '/files/pets/fine/preview.webp': return new Response(preview)
        case '/files/pets/text/preview.webp': return new Response('<script>')
        default: return new Response(undefined, { status: 404 })
      }
    },
  })
  const env = freshEnv(homeEnv(temp()))
  const patch = join(temp(), 'patch.yml')
  writeFileSync(patch, JSON.stringify([{ id: 'bundsh-pet', disabled: false, config: { petdex: petdex.url.origin, assets: `${petdex.url.origin}/files` } }]))
  try {
    await open(env, async (_page, get) => {
      const post = (path: string, headers: Record<string, string> = { 'x-bundsh-pet': '1' }): Promise<Response> => get(`/bundsh-pet/online/${path}`, { method: 'POST', headers })
      const json = async (path: string): Promise<any> => (await get(`/bundsh-pet/${path}`)).json()
      const statusOf = async (path: string): Promise<number> => (await get(`/bundsh-pet/online/${path}`)).status

      // Off until the user turns it on, and another website cannot turn it on.
      expect(await json('online/state')).toEqual({ connected: false })
      expect([await statusOf('search'), await statusOf('preview/fine'), (await post('install/fine')).status]).toEqual([403, 403, 403])
      expect((await post('connect', {})).status).toBe(403)
      expect(await statusOf('connect')).toBe(404)
      expect(await json('online/state')).toEqual({ connected: false })
      expect(asked).toEqual([])

      expect((await post('connect')).status).toBe(200)
      expect(asked).toEqual([])
      const first = await json('online/search')
      expect([first.total, first.pets.length]).toEqual([35 - 1, 24])
      expect(first.pets.slice(0, 5).map(({ id }: { id: string }) => id)).toEqual(['fine', 'text', 'huge', 'moved', 'more-0'])
      expect(first.pets[0]).toEqual({ id: 'fine', name: '<b>Fine</b>', kind: 'creature', by: 'Ann' })
      expect((await json('online/search?from=24')).pets).toHaveLength(10)
      expect((await json('online/search?q=ANN%20fine')).pets.map(({ id }: { id: string }) => id)).toEqual(['fine'])
      // The list is asked for once, and never with the user's words.
      expect(asked).toEqual(['/api/manifest', '/files/list.json'])

      const picture = await get('/bundsh-pet/online/preview/fine')
      expect([picture.status, picture.headers.get('content-type'), picture.headers.get('x-content-type-options')]).toEqual([200, 'image/webp', 'nosniff'])
      expect([await statusOf('preview/text'), await statusOf('preview/moved'), await statusOf('preview/none'), await statusOf('preview/..%2fup')]).toEqual([404, 404, 404, 404])

      const pets = join(env.BUNDSH_HOME!, 'pets')
      const answers: [string, number, string][] = []
      for (const id of ['text', 'huge', 'moved', 'elsewhere', 'disguised', 'none']) {
        const answer = await post(`install/${id}`)
        answers.push([id, answer.status, (await answer.json() as { error: string }).error])
      }
      expect(answers).toEqual([
        ['text', 502, 'The text is not in the format of a pet.'],
        ['huge', 502, 'Petdex sent a file that is too large.'],
        ['moved', 502, 'Petdex answered 302.'],
        ...['elsewhere', 'disguised', 'none'].map((id): [string, number, string] => [id, 404, 'Petdex has no such pet.']),
      ])
      expect(asked.filter(path => path.startsWith('other'))).toEqual([])
      expect((await post('install/fine', {})).status).toBe(403)

      expect((await post('install/fine')).status).toBe(200)
      const mine = (await json('list')).filter(({ source }: { source: string }) => source !== 'bundled')
      expect(mine).toEqual([{ id: 'fine', source: 'downloaded', name: '<b>Fine</b>', by: 'Ann' }])
      expect(readdirSync(join(pets, 'fine')).sort()).toEqual(['pet.json', 'spritesheet.webp'])
      expect(Buffer.from(await (await get('/bundsh-pet/downloaded/fine')).arrayBuffer()).equals(good)).toBe(true)

      expect((await post('disconnect')).status).toBe(200)
      asked.length = 0
      expect([await statusOf('search'), await statusOf('preview/fine')]).toEqual([403, 403])
      // What was downloaded stays, and can go without a connection.
      expect((await get('/bundsh-pet/downloaded/fine')).status).toBe(200)
      expect((await post('remove/..')).status).toBe(404)
      expect((await post('remove/fine')).status).toBe(200)
      expect([existsSync(join(pets, 'fine')), existsSync(pets), asked]).toEqual([false, true, []])
    }, ['--patch', patch])
  } finally {
    await petdex.stop(true)
    await other.stop(true)
  }
}, 60_000)

describe('a pet in a ZIP file', () => {
  const otto = readFileSync(sheetOf('otto'))
  const about = { id: 'mine', displayName: ' My owl ', author: 'Ann', license: 'MIT', description: 'x', evil: '../..' }
  const json = (value: unknown = about, name = 'pet.json'): ZipEntry => ({ name, data: JSON.stringify(value), method: 8 })
  const sheet = (name = 'spritesheet.webp', data: Uint8Array = otto): ZipEntry => ({ name, data })
  const zip = (...entries: ZipEntry[]): Buffer => Buffer.from(makeZip(entries))

  test('is read as Petdex and the Finder pack it, and has an id in any case', () => {
    const wanted = { id: 'mine', name: 'My owl', by: 'Ann', license: 'MIT', source: 'zip', type: 'image/webp', body: otto }
    expect(readPet(zip(json(), sheet()), 'x.zip')).toEqual(wanted)
    expect(readPet(zip(json(), json('x', '__MACOSX/._pet.json'), sheet(), sheet('__MACOSX/._spritesheet.webp', Buffer.from('x')), sheet('__MACOSX/spritesheet.webp', Buffer.from('x'))), '')).toEqual(wanted)
    expect(readPet(zip(json(about, 'owl/pet.json'), sheet('owl/spritesheet.webp'), { name: 'owl/LICENSE', data: 'MIT' }), '')).toEqual(wanted)
    expect(readPet(zip(sheet('spritesheet.png', drawWhale())), 'Big Whale.ZIP')).toMatchObject({ id: 'big-whale', name: 'big-whale', type: 'image/png' })
    expect(readPet(zip(json({ displayName: '../../Émile' }), sheet()), '')).toMatchObject({ id: 'mile', name: '../../Émile' })
    for (const nothing of [null, [], 7, { id: 7, displayName: {} }]) expect(readPet(zip(json(nothing), sheet()), '…')).toMatchObject({ id: 'pet', name: 'pet' })
  })

  test('is refused with a reason if it is not one', () => {
    const wrong = drawWhale()
    wrong.writeUInt32BE(1535, 16)
    for (const [bytes, reason] of [
      [Buffer.from('no ZIP file, but long enough'), 'Not a valid ZIP'],
      [zip(json()), 'no pet in this ZIP file'],
      [zip(sheet('a/spritesheet.webp'), sheet('b/spritesheet.webp')), 'several pets'],
      [zip(sheet('spritesheet.png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))), 'not a PNG or WebP'],
      [zip(sheet('spritesheet.png', wrong)), '1535 x 1872'],
      [zip({ ...sheet('spritesheet.png', Buffer.concat([drawWhale(), Buffer.alloc(8 * 1024 * 1024)])), method: 8 }), '8 MB'],
      [zip({ name: 'pet.json', data: '{ "id": ' }, sheet()), 'not valid JSON'],
      [zip(sheet('../spritesheet.webp')), 'Unsafe'],
      [zip({ ...sheet(), externalAttr: (0o120777 << 16) >>> 0 }), 'Symlinks'],
      [zip(sheet(), { name: 'zeros', data: Buffer.alloc(17 * 1024 * 1024), method: 8 }), '16 MB'],
    ] as const) expect(() => readPet(bytes, ''), reason).toThrow(reason)
  })

  test('is added, replaced after a question, and removed, without Petdex', async () => {
    let asked = 0
    const petdex = Bun.serve({ port: 0, fetch: () => { asked++; return new Response() } })
    const env = freshEnv(homeEnv(temp()))
    const patch = join(temp(), 'patch.yml')
    writeFileSync(patch, JSON.stringify([{ id: 'bundsh-pet', disabled: false, config: { petdex: petdex.url.origin, assets: petdex.url.origin } }]))
    try {
      await open(env, async (_page, get) => {
        const send = async (body: Buffer, query = '', headers: Record<string, string> = { 'x-bundsh-pet': '1' }): Promise<[number, unknown]> => {
          const answer = await get(`/bundsh-pet/import${query}`, { method: 'POST', headers, body: new Uint8Array(body) })
          return [answer.status, await answer.json()]
        }
        const list = async (): Promise<{ source: string }[]> => (await (await get('/bundsh-pet/list')).json() as { source: string }[]).filter(({ source }) => source !== 'bundled')
        const folder = join(env.BUNDSH_HOME!, 'pets')

        expect((await send(zip(json(), sheet()), '', {}))[0]).toBe(403)
        expect((await get('/bundsh-pet/import')).status).toBe(404)
        expect(await send(zip(json()))).toEqual([400, { error: expect.stringContaining('no pet') }])
        expect(await send(Buffer.alloc(9 * 1024 * 1024 + 1))).toEqual([413, { error: expect.stringContaining('9 MB') }])
        expect(existsSync(folder)).toBe(false)

        expect(await send(zip(json(), sheet()))).toEqual([200, { id: 'mine', name: 'My owl' }])
        expect(await list()).toEqual([{ id: 'mine', source: 'downloaded', name: 'My owl', by: 'Ann', zip: true }] as never)
        // Only what is known of the file is kept.
        expect(JSON.parse(readFileSync(join(folder, 'mine/pet.json'), 'utf8'))).toEqual({ id: 'mine', displayName: 'My owl', author: 'Ann', license: 'MIT', source: 'zip' })
        expect(Buffer.from(await (await get('/bundsh-pet/downloaded/mine')).arrayBuffer()).equals(otto)).toBe(true)

        const other = zip(json({ ...about, displayName: 'Whale' }), sheet('spritesheet.png', drawWhale()))
        expect(await send(other)).toEqual([409, { error: 'You have a pet "mine" already.' }])
        expect((await list())[0]).toMatchObject({ name: 'My owl' })
        expect((await send(other, '?replace=1'))[0]).toBe(200)
        expect(readdirSync(join(folder, 'mine')).sort()).toEqual(['pet.json', 'spritesheet.png'])
        expect(Buffer.from(await (await get('/bundsh-pet/downloaded/mine?v=2')).arrayBuffer()).equals(drawWhale())).toBe(true)

        expect((await get('/bundsh-pet/online/remove/mine', { method: 'POST', headers: { 'x-bundsh-pet': '1' } })).status).toBe(200)
        expect(await list()).toEqual([])
        expect(asked).toBe(0)
      }, ['--patch', patch])
    } finally {
      await petdex.stop(true)
    }
  }, 60_000)
})

test('docs/PETS.md has the rows that client.js plays', () => {
  const table = [...readFileSync(join(packages, '../docs/PETS.md'), 'utf8').matchAll(/^\| (\d) \| `([a-z-]+)` \| (\d) \| (\d+) ms \|/gmu)].map(([, row, name, frames, length]) => [name, Number(row) - 1, Number(frames), Number(length)])
  const played = [...readFileSync(join(root, 'client.js'), 'utf8').matchAll(/^ {6}'([a-z-]+)': \[(\d), (\d), (\d+)\],$/gmu)].map(([, name, ...numbers]) => [name, ...numbers.map(Number)])
  expect(played).toHaveLength(9)
  expect(table).toEqual(played)
})

describe('the pets that come with it', () => {
  /** How opaque each pixel is. Bun writes PNG files with 8 bits for each of red, green, blue and alpha. */
  async function alphaOf(file: string): Promise<(x: number, y: number) => number> {
    const png = Buffer.from(await new Bun.Image(file).png().bytes())
    const data: Buffer[] = []
    for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
      if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
    }
    expect([...png.subarray(24, 26)]).toEqual([8, 6])
    const lines = inflateSync(Buffer.concat(data))
    const stride = 1536 * 4 + 1
    for (let at = 0; at < lines.length; at += stride) {
      const filter = lines[at]
      for (let i = 1; i < stride; i++) {
        const left = i > 4 ? lines[at + i - 4]! : 0
        const up = at ? lines[at + i - stride]! : 0
        const corner = at && i > 4 ? lines[at + i - stride - 4]! : 0
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)]
        const paeth = a <= b && a <= c ? left : b <= c ? up : corner
        lines[at + i]! += [0, left, up, left + up >> 1, paeth][filter!]!
      }
    }
    return (x, y) => lines[y * stride + 1 + x * 4 + 3]!
  }

  test.each(bundled)('%s has every frame that is played', async (id) => {
    const picture = pictureOf(readFileSync(sheetOf(id)).subarray(0, 30))
    expect(picture).toEqual({ type: 'image/webp', width: 1536, height: 1872 })
    const alpha = await alphaOf(sheetOf(id))
    FRAMES.forEach((frames, row) => {
      for (let column = 0; column < frames; column++) {
        let filled = 0
        for (let y = 0; y < 208; y += 4) for (let x = 0; x < 192; x += 4) if (alpha(column * 192 + x, row * 208 + y) > 128) filled++
        expect(filled, `row ${row}, frame ${column}`).toBeGreaterThan(100)
      }
    })
  })

  test('each has a license, and those of others are the files that the notices name', () => {
    const notices = readFileSync(join(root, 'THIRD-PARTY-NOTICES.md'), 'utf8')
    for (const id of bundled) {
      const pet = JSON.parse(readFileSync(join(root, 'pets', id, 'pet.json'), 'utf8')) as Record<string, string>
      expect(pet.id).toBe(id)
      if (id === 'whale' || id === 'fire-goat' || id === 'neko-princess') {
        expect(pet.license).toBe('MIT')
        continue
      }
      expect(pet).toMatchObject({ author: 'devkancheti4-design', license: 'Apache-2.0' })
      const hash = createHash('sha256').update(readFileSync(sheetOf(id))).digest('hex')
      expect(notices.split('\n').find(line => line.includes(hash)), id).toContain(id)
    }
  })

  test('drawWhale produces a valid PNG sheet', () => {
    expect(pictureOf(drawWhale().subarray(0, 30))).toEqual({ type: 'image/png', width: 1536, height: 1872 })
  })

  test('it stays small', () => {
    expect(statSync(join(root, 'client.js')).size).toBeLessThan(43_000)
    expect(bundled.reduce((sum, id) => sum + statSync(sheetOf(id)).size, 0)).toBeLessThan(5_000_000)
  })
})

describe('in the page', () => {
  interface Status { running?: boolean; pendingInteraction?: boolean; completionUnread?: boolean; completionFailed?: boolean }
  interface Choice { id: string; label: string; active?: boolean }
  interface Command { name: string; ui: { options(session: unknown, signal?: AbortSignal): Promise<Choice[]>; onSelect(choice: { id: string }): void } }
  const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')

  let window: Window & typeof globalThis & Record<string, any>
  let command: Command
  let stop: () => void
  let statuses: Map<string, Status>
  let rows: Record<string, { origin?: string; displayTitle?: string }>
  let ends: Record<string, string>
  let opened: unknown[]
  let missing: string[]
  let still: boolean
  let canvas: unknown
  let hidden: boolean
  let changed: () => void
  /** Pending timers and the time, in milliseconds. */
  let timers: Map<number, { at: number; run: () => void }>
  let now: number

  const pet = (): HTMLButtonElement => window.document.querySelector('.bundsh-pet')!
  const bubble = (): string => pet().querySelector('b')!.textContent!
  const row = (): number => Math.round(Number.parseFloat(pet().querySelector('i')!.style.backgroundPosition.split(' ')[1]!) / 100 * 8)
  const frame = (): number => Math.round(Number.parseFloat(pet().querySelector('i')!.style.backgroundPosition) / 100 * 7)
  const [IDLE, RIGHT, LEFT, WAVING, JUMPING, FAILED, WAITING, RUNNING, REVIEW] = [0, 1, 2, 3, 4, 5, 6, 7, 8]

  function pass(ms: number): void {
    const end = now + ms
    for (;;) {
      const next = [...timers].filter(([, { at }]) => at <= end).sort(([, a], [, b]) => a.at - b.at)[0]
      if (!next) break
      timers.delete(next[0])
      now = next[1].at
      next[1].run()
    }
    now = end
  }
  function become(next: Record<string, Status>): void {
    statuses = new Map(Object.entries(next))
    changed()
  }
  function pointer(type: string, x: number, y: number): void {
    pet().dispatchEvent(Object.assign(new window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), { pointerId: 1 }))
  }

  function start(stored?: object): void {
    window = new JSDOM('', { url: 'http://127.0.0.1/' }).window
    if (stored) window.localStorage.setItem('bundsh-pet', JSON.stringify(stored))
    let ids = 0
    Object.assign(window, {
      setTimeout: (run: () => void, ms: number) => { timers.set(++ids, { at: now + ms, run }); return ids },
      clearTimeout: (id: number) => { timers.delete(id) },
      matchMedia: () => ({ get matches() { return still }, addEventListener: () => {}, removeEventListener: () => {} }),
      Image: class {
        naturalHeight = 1872
        onload?: () => void
        onerror?: () => void
        #src = ''
        get src() { return this.#src }
        set src(value: string) {
          this.#src = value
          queueMicrotask(() => { (missing.includes(value) ? this.onerror : this.onload)?.() })
        }
      },
      fetch: async (path: string) => Response.json(path === '/bundsh-pet/list' ? [{ id: 'whale', source: 'bundled', name: 'Whale' }, { id: 'rex', source: 'petdex', name: 'Rex' }] : undefined),
    })
    Object.defineProperty(window.document, 'hidden', { get: () => hidden })
    window.HTMLElement.prototype.setPointerCapture = () => {}
    window.HTMLCanvasElement.prototype.getContext = (() => canvas) as never
    let load: { factory(require: (name: string) => unknown): { inject: string[]; apply(ctx: unknown): void } } | undefined
    window.__ModuleLoader__ = { load: (module: typeof load) => { load = module } }
    // Its globals are those of this window, with the clock above.
    new Function('page', `with (page) {${readFileSync(join(root, 'client.js'), 'utf8')}}`)(window)
    let effect: (() => () => void) | undefined
    // Enough for the pet. The settings page has its own test, with the real one.
    const React = {
      createElement: (type: string, props: Record<string, unknown>) => ({ type, props }),
      useRef: (current: unknown) => ({ current }),
      useEffect: (run: () => () => void) => { effect = run },
    }
    load!.factory(name => name === 'react' ? React : {}).apply({
      get: (name: string) => name === 'settingsNavigation' ? { open: (target: unknown) => { opened.push(target) } } : undefined,
      effect: (run: () => void) => { run() },
      slots: {
        inject: (name: string, add: () => void) => { if (name === 'shell.overlay') add() },
        register: ({ id }: { id: string }, component: () => { type: string; props: Record<string, any> }) => {
          // What it says beside the pet has its own tests, with the real React.
          if (id !== 'bundsh-pet') return
          const { type, props } = component()
          const { ref, ...rest } = props
          ref.current = Object.assign(window.document.body.appendChild(window.document.createElement(type)), rest)
          stop = effect!()
        },
      },
      commandUi: { register: (value: Command) => { command = value } },
      sessions: {
        list: { getSnapshot: () => ({ byId: rows }) },
        subagentAddress: (id: string) => rows[id]?.origin === 'subagent' ? { parent: 'main', id } : undefined,
        binding: (id: string) => ends[id] && { eventSource: { getSnapshot: () => ({ entries: [{ event: { type: 'turn/end', data: { reason: { kind: ends[id] } } } }, { event: { type: 'other' } }, {}] }) } },
      },
      uiSession: { sessionStatus: { getSnapshot: () => statuses, subscribe: (listener: () => void) => { changed = listener; return () => { changed = () => {} } } } },
      uiWorkspace: { openSession: (target: unknown) => { opened.push(target) } },
    })
  }
  /** Start, and let it finish its greeting. */
  async function settled(stored?: object): Promise<void> {
    start(stored)
    await Bun.sleep(0)
    pass(701)
  }

  beforeEach(() => {
    timers = new Map()
    now = 0
    statuses = new Map()
    rows = { a: { displayTitle: 'Fix the cart' }, b: {}, child: { origin: 'subagent' }, side: { origin: 'side' } }
    ends = {}
    opened = []
    missing = []
    still = false
    canvas = undefined
    hidden = false
  })
  afterEach(() => {
    stop()
    // Nothing goes on after the plugin is switched off.
    expect(timers.size).toBe(0)
  })

  test('it waves, then idles at the speed of its picture', async () => {
    start()
    expect(pet().hidden).toBe(true)
    await Bun.sleep(0)
    expect(pet().hidden).toBe(false)
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/bundsh-pet/bundled/whale')
    expect(row()).toBe(WAVING)
    pass(701)
    expect([row(), frame(), bubble()]).toEqual([IDLE, 0, ''])
    const frames = Array.from({ length: 7 }, () => { pass(1100 / 6); return frame() })
    expect(frames).toEqual([1, 2, 3, 4, 5, 0, 1])
    // One timer, not one for each refresh of the screen.
    expect(timers.size).toBe(1)
  })

  test('it plays as many frames of each row as a sheet has', () => {
    const table = [...readFileSync(join(root, 'client.js'), 'utf8').matchAll(/^ +'[\w-]+': \[(\d+), (\d+), \d+\],$/gmu)]
    expect(table.map(([, index, frames]) => [Number(index), Number(frames)])).toEqual(FRAMES.map((frames, index) => [index, frames]))
    start()
  })

  test('the most urgent state wins, and a click opens the session it is about', async () => {
    await settled()
    pet().click()
    expect(opened).toEqual([])
    expect(row()).toBe(WAVING)
    pass(701)
    const all: Record<string, Status> = { a: { running: true }, b: { completionUnread: true } }
    become({ b: all.b! })
    expect([row(), bubble()]).toEqual([REVIEW, 'Done'])
    become(all)
    expect([row(), bubble()]).toEqual([RUNNING, ''])
    expect(pet().title).toBe('Working: Fix the cart')
    pet().click()
    become({ ...all, b: { completionFailed: true, completionUnread: true } })
    expect([row(), bubble()]).toEqual([REVIEW, 'Failed'])
    pet().click()
    become({ ...all, b: { completionFailed: true }, child: { running: true, pendingInteraction: true } })
    expect([row(), bubble()]).toEqual([WAITING, 'Needs you'])
    pet().click()
    expect(opened).toEqual(['a', 'b', { parent: 'main', id: 'child' }])
  })

  test('child agents and side chats count only when they need an answer', async () => {
    await settled()
    become({ child: { running: true, completionFailed: true }, side: { running: true, completionUnread: true } })
    expect([row(), bubble()]).toEqual([IDLE, ''])
    become({ child: { running: false }, side: { running: false } })
    pass(300)
    expect(row()).toBe(IDLE)
    become({ side: { pendingInteraction: true } })
    expect(row()).toBe(WAITING)
  })

  test('it celebrates a finished turn, shows a failed one, and neither when the user stopped it', async () => {
    await settled()
    for (const [end, shown] of [['completed', JUMPING], ['error', FAILED], ['aborted', IDLE], ['interrupted', IDLE]] as const) {
      ends = { a: end }
      become({ a: { running: true } })
      expect(row()).toBe(RUNNING)
      become({ a: { running: false } })
      expect(row()).toBe(IDLE)
      pass(251)
      expect(row(), end).toBe(shown)
      pass(1300)
      expect(row()).toBe(IDLE)
    }
  })

  test('it does not celebrate while another session works, and new work ends the party', async () => {
    await settled()
    become({ a: { running: true }, b: { running: true } })
    become({ a: { running: false }, b: { running: true } })
    pass(260)
    expect(row()).toBe(RUNNING)
    become({ a: { running: false }, b: { running: false } })
    pass(260)
    expect(row()).toBe(JUMPING)
    become({ a: { running: true } })
    expect(row()).toBe(RUNNING)
  })

  test('nothing moves while nobody can see it', async () => {
    await settled()
    hidden = true
    window.document.dispatchEvent(new window.Event('visibilitychange'))
    expect(timers.size).toBe(0)
    become({ a: { pendingInteraction: true } })
    expect(timers.size).toBe(0)
    hidden = false
    window.document.dispatchEvent(new window.Event('visibilitychange'))
    expect([row(), timers.size]).toEqual([WAITING, 1])
    command.ui.onSelect({ id: 'hide' })
    expect([pet().hidden, timers.size]).toEqual([true, 0])
  })

  test('with less motion it stands still, and still shows each state', async () => {
    still = true
    await settled()
    expect([row(), frame(), timers.size]).toEqual([IDLE, 0, 0])
    become({ a: { running: true } })
    expect([row(), frame(), timers.size]).toEqual([RUNNING, 0, 0])
    become({ a: { running: false } })
    pass(300)
    expect([row(), timers.size]).toEqual([IDLE, 0])
  })

  test('a drag moves it, is remembered, and opens nothing', async () => {
    await settled()
    become({ a: { completionUnread: true } })
    pet().getBoundingClientRect = () => ({ right: window.innerWidth - 20, bottom: window.innerHeight - 20 }) as DOMRect
    pointer('pointerdown', 500, 500)
    pointer('pointermove', 497, 498)
    expect(row()).toBe(REVIEW)
    pointer('pointermove', 400, 450)
    expect(row()).toBe(LEFT)
    pointer('pointermove', 410, 450)
    expect(row()).toBe(RIGHT)
    pointer('pointerup', 410, 450)
    pet().click()
    expect(opened).toEqual([])
    expect([row(), pet().style.right, pet().style.bottom]).toEqual([REVIEW, '110px', '70px'])
    expect(JSON.parse(window.localStorage.getItem('bundsh-pet')!)).toMatchObject({ right: 110, bottom: 70 })
    pet().click()
    expect(opened).toEqual(['a'])
  })

  test('the arrow keys move it too, and not past the edge', async () => {
    await settled({ right: 30, bottom: 200 })
    const press = (key: string, more = {}): boolean => pet().dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))
    expect(press('ArrowLeft')).toBe(false)
    press('ArrowUp')
    expect([pet().style.right, pet().style.bottom]).toEqual(['54px', '224px'])
    for (let times = 0; times < 5; times++) press('ArrowRight')
    press('ArrowDown')
    expect(JSON.parse(window.localStorage.getItem('bundsh-pet')!)).toMatchObject({ right: 0, bottom: 200 })
    // These belong to the browser.
    expect(press('ArrowLeft', { altKey: true })).toBe(true)
    expect(pet().style.right).toBe('0px')
  })

  test('it starts beside the message box, or above it when there is no room', async () => {
    await settled()
    // The window of jsdom is 1024 pixels wide.
    expect(pet().style.bottom).toBe('140px')
    Object.assign(window, { innerWidth: 1280 })
    window.dispatchEvent(new window.Event('resize'))
    expect([pet().style.right, pet().style.bottom]).toEqual(['20px', '20px'])
  })

  test('it cannot be lost outside a smaller window', async () => {
    await settled({ right: 5000, bottom: 5000 })
    expect([pet().style.right, pet().style.bottom]).toEqual([`${window.innerWidth - 96}px`, `${window.innerHeight - 132}px`])
  })

  test('/pet chooses, hides and shows it, and the choice stays', async () => {
    await settled()
    expect(command.name).toBe('pet')
    expect((await command.ui.options(undefined)).map(({ id, active }) => [id, active])).toEqual([['hide', undefined], ['bundled/whale', true], ['petdex/rex', false], ['more', undefined]])
    command.ui.onSelect({ id: 'hide' })
    expect((await command.ui.options(undefined))[0]!.id).toBe('show')
    command.ui.onSelect({ id: 'petdex/rex' })
    await Bun.sleep(0)
    expect(pet().hidden).toBe(false)
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/bundsh-pet/petdex/rex')
    expect((await command.ui.options(undefined)).map(({ id }) => id)).toEqual(['hide', 'petdex/rex', 'bundled/whale', 'more'])
    expect(JSON.parse(window.localStorage.getItem('bundsh-pet')!)).toMatchObject({ pet: 'petdex/rex', hidden: false })
    command.ui.onSelect({ id: 'more' })
    expect(opened).toEqual([{ section: 'bundsh-pet' }])
  })

  test('the bubble sits on the head of the pet, however much room is above it', async () => {
    // A stand-in for the canvas, which jsdom lacks: the first 13 of 52 lines are empty.
    const data = new Uint8ClampedArray(48 * 52 * 4)
    data.fill(255, 48 * 13 * 4)
    canvas = { drawImage: () => {}, getImageData: () => ({ data }) }
    await settled()
    expect(pet().querySelector('b')!.style.marginBottom).toBe('-26px')
  })

  test('smooth HD sheets use smooth scaling, and pixel art stays pixelated', async () => {
    const hd = new Uint8ClampedArray(192 * 208 * 4)
    hd.fill(128)
    const pixel = new Uint8ClampedArray(192 * 208 * 4)
    pixel.fill(255)
    let data = hd
    canvas = { drawImage: () => {}, getImageData: () => ({ data }) }
    await settled()
    expect(pet().querySelector('i')!.style.imageRendering).toBe('auto')
    data = pixel
    command.ui.onSelect({ id: 'petdex/rex' })
    await Bun.sleep(0)
    pass(701)
    expect(pet().querySelector('i')!.style.imageRendering).toBe('pixelated')
  })

  test('the whale replaces a pet that is gone, and a stored value that is not a pet', async () => {
    missing = ['/bundsh-pet/petdex/gone']
    await settled({ pet: 'petdex/gone' })
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/bundled/whale')
    stop()
    // The version makes the browser load a sheet that was replaced.
    await settled({ pet: 'downloaded/owl', version: 5 })
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/downloaded/owl?v=5')
    stop()
    await settled({ pet: 'downloaded/owl', version: '5/../x' })
    expect(pet().querySelector('i')!.style.backgroundImage).toMatch(/\/downloaded\/owl"?\)/u)
    stop()
    await settled({ pet: '../../api' })
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/bundled/whale')
  })
})

describe('the settings page', () => {
  const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
  // The sidebar has a React with a matching React DOM.
  const requireReact = createRequire(join(packages, 'sidebar/package.json'))
  const names = ['window', 'document', 'fetch', 'localStorage', 'HTMLElement', 'Node', 'createImageBitmap']
  const globals = globalThis as Record<string, unknown>
  const before = Object.fromEntries(names.map(name => [name, globals[name]]))

  let window: Window & typeof globalThis
  let root: { render(node: unknown): void; unmount(): void }
  let asked: string[]
  let connected: boolean
  let refuse: string | undefined
  let pets: { id: string; source: string; name: string; by?: string }[]

  const text = (): string => window.document.body.textContent!
  const button = (label: string): HTMLButtonElement | undefined => [...window.document.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === label)
  const stored = (): { pet: string; right?: number; bottom?: number } => JSON.parse(window.localStorage.getItem('bundsh-pet') ?? '{}')
  async function until(find: () => unknown): Promise<void> {
    for (let tries = 0; tries < 200 && !find(); tries++) await Bun.sleep(5)
    expect(find()).toBeTruthy()
  }
  async function click(label: string): Promise<void> {
    await until(() => button(label) && !button(label)!.disabled)
    button(label)!.click()
  }

  beforeEach(async () => {
    asked = []
    connected = false
    refuse = undefined
    pets = [{ id: 'whale', source: 'bundled', name: 'Whale' }]
    const found = Array.from({ length: 30 }, (_, index) => ({ id: `cat-${index}`, name: index ? `Cat ${index}` : '<img src=x>', kind: 'creature', by: 'Ann' }))
    window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
    Object.assign(globals, {
      window, document: window.document, localStorage: window.localStorage, HTMLElement: window.HTMLElement, Node: window.Node,
      createImageBitmap: async () => { throw new Error('jsdom draws nothing') },
      async fetch(path: string, { method = 'GET', headers }: { method?: string; headers?: Record<string, string> } = {}) {
        const { pathname, searchParams } = new URL(path, 'http://127.0.0.1')
        const [, , , action, id] = pathname.split('/')
        if (pathname === '/bundsh-pet/list') return Response.json(pets)
        if (!pathname.startsWith('/bundsh-pet/online/')) return new Response('')
        asked.push(`${method} ${pathname.slice('/bundsh-pet/online/'.length)}${searchParams.size ? `?${searchParams}` : ''}`)
        if (method === 'POST') expect(headers).toEqual({ 'x-bundsh-pet': '1' })
        if (refuse) return Response.json({ error: refuse }, { status: 502 })
        if (action === 'connect' || action === 'disconnect') connected = action === 'connect'
        if (action === 'install') pets = [...pets, { id: id!, source: 'downloaded', name: 'My cat', by: 'Ann' }]
        if (action === 'remove') pets = pets.filter(pet => pet.id !== id)
        if (action !== 'search') return Response.json({ connected })
        const matching = found.filter(({ name }) => name.toLowerCase().includes(searchParams.get('q')!))
        const from = Number(searchParams.get('from'))
        return Response.json({ total: matching.length, pets: matching.slice(from, from + 24) })
      },
    })
    const React = requireReact('react')
    const primitives = {
      Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', props),
      Input: (props: Record<string, unknown>) => React.createElement('input', props),
      Switch: ({ checked, label, onChange }: { checked: boolean; label: string; onChange(value: boolean): void }) => React.createElement('button', { 'role': 'switch', 'aria-label': label, 'aria-checked': checked, 'onClick': () => { onChange(!checked) } }),
    }
    let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
    Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
    new Function('window', readFileSync(join(packages, 'pet/client.js'), 'utf8'))(window)
    let page: unknown
    load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
      effect: () => {}, get: () => undefined, commandUi: { register: () => {} },
      slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: unknown) => { if (name === 'settings.section') page = component } },
    })
    root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
    root.render(React.createElement(page))
    await until(() => button('Connect to Petdex'))
  })
  afterEach(() => {
    root.unmount()
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete globals[name]
      else globals[name] = value
    }
  })

  test('nothing is loaded from Petdex before the user connects, and it can be left again', async () => {
    await Bun.sleep(300)
    expect(asked).toEqual(['GET state'])
    expect(text()).toContain('Petdex sees your IP address')
    expect(window.document.querySelector('img')).toBeNull()
    await click('Connect to Petdex')
    await until(() => text().includes('30 pets'))
    expect(asked.slice(1)).toEqual(['POST connect', 'GET search?q='])
    // A name from outside is text.
    expect(text()).toContain('<img src=x>')
    expect([...window.document.querySelectorAll('img')].every(image => image.getAttribute('src')!.startsWith('/bundsh-pet/online/preview/'))).toBe(true)
    await click('Disconnect')
    await until(() => button('Connect to Petdex'))
    expect(window.document.querySelector('img')).toBeNull()
  })

  test('a pet is searched, downloaded, used and removed', async () => {
    await click('Connect to Petdex')
    await until(() => window.document.querySelectorAll('img').length === 24)
    await click('Show more')
    await until(() => window.document.querySelectorAll('img').length === 30)
    const input = window.document.querySelector<HTMLInputElement>('input[type=search]')!
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, 'cat 12')
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
    await until(() => window.document.querySelectorAll('img').length === 1)
    await click('Get Cat 12')
    await until(() => button('Remove My cat'))
    await until(() => stored().pet === 'downloaded/cat-12')
    await until(() => !button('Get Cat 12'))
    await click('Use Whale')
    expect(stored().pet).toBe('bundled/whale')
    await click('Use My cat')
    await click('Remove My cat')
    await until(() => !button('Remove My cat'))
    expect(stored().pet).toBe('bundled/whale')
  })

  test('a pet from a ZIP file is used at once, and replaces another only after a click', async () => {
    const before = globals.fetch as (path: string, init?: object) => Promise<Response>
    const sent: [string, unknown][] = []
    globals.fetch = async (path: string, init: { headers?: Record<string, string>; body?: unknown } = {}) => {
      if (!path.startsWith('/bundsh-pet/import')) return before(path, init)
      expect(init.headers!['x-bundsh-pet']).toBe('1')
      sent.push([path, init.body])
      if (path.includes('bad')) return Response.json({ error: 'There is no pet in this ZIP file.' }, { status: 400 })
      if (pets.length > 1 && !path.includes('replace=1')) return Response.json({ error: 'You have a pet "owl" already.' }, { status: 409 })
      pets = [pets[0]!, { id: 'owl', source: 'downloaded', name: 'Owl', zip: true } as typeof pets[number]]
      return Response.json({ id: 'owl', name: 'Owl' })
    }
    const input = window.document.querySelector<HTMLInputElement>('input[type=file]')!
    const choose = (name: string): File => {
      const file = new File(['x'], name)
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      input.dispatchEvent(new window.Event('change', { bubbles: true }))
      return file
    }
    const version = (): number => (stored() as unknown as { version: number }).version

    const first = choose('my owl.zip')
    await until(() => stored().pet === 'downloaded/owl')
    await until(() => text().includes('From a ZIP file'))
    expect(sent).toEqual([['/bundsh-pet/import?file=my%20owl.zip', first]])
    const old = version()
    expect(old).toBeGreaterThan(0)

    await click('Use Whale')
    const second = choose('my owl.zip')
    await until(() => text().includes('You have a pet "owl" already.'))
    await click('Cancel')
    await until(() => !button('Replace it'))
    expect([sent.length, stored().pet]).toEqual([2, 'bundled/whale'])
    choose('my owl.zip')
    await click('Replace it')
    await until(() => stored().pet === 'downloaded/owl')
    expect(sent.at(-1)).toEqual(['/bundsh-pet/import?file=my%20owl.zip&replace=1', second])
    // The browser keeps the picture of an address.
    expect(version()).toBeGreaterThan(old)
    await until(() => !button('Replace it'))

    choose('bad.zip')
    await until(() => window.document.querySelector('[role=alert]')?.textContent === 'There is no pet in this ZIP file.')
    await click('Remove Owl')
    await until(() => stored().pet === 'bundled/whale')
    expect(asked).toContain('POST remove/owl')
  })

  test('it says what went wrong, and works again', async () => {
    await click('Connect to Petdex')
    await until(() => button('Get Cat 1'))
    refuse = 'Petdex could not be reached.'
    await click('Get Cat 1')
    await until(() => window.document.querySelector('[role=alert]')?.textContent === refuse)
    expect(stored().pet).toBeUndefined()
    refuse = undefined
    await click('Get Cat 1')
    await until(() => stored().pet === 'downloaded/cat-1')
    expect(window.document.querySelector('[role=alert]')).toBeNull()
  })

  test('its corner can be chosen', async () => {
    const place = (): HTMLSelectElement => window.document.querySelector('#bundsh-pet-place')!
    await until(() => place() !== null)
    expect([place().value, place().labels![0]!.textContent]).toEqual(['bottomRight', 'Place'])
    expect([...place().options].map(({ text }) => text)).toEqual(['Bottom right', 'Bottom left', 'Top right', 'Top left'])
    for (const name of ['topLeft', 'bottomRight']) {
      place().value = name
      place().dispatchEvent(new window.Event('change', { bubbles: true }))
      await until(() => place().value === name && (name === 'topLeft') === (stored().bottom !== undefined))
    }
    expect(stored().right).toBeUndefined()
  })

  test('answering approvals can be switched off', async () => {
    const label = 'Answer approvals from the pet'
    expect(button(label)!.getAttribute('aria-checked')).toBe('true')
    await click(label)
    await until(() => button(label)!.getAttribute('aria-checked') === 'false')
    expect(stored()).toMatchObject({ answers: false })
  })
})

describe('beside the pet', () => {
  const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
  const requireReact = createRequire(join(packages, 'sidebar/package.json'))
  const { unstable_getFirstCallbackNode: nextReactTask } = createRequire(requireReact.resolve('react-dom/client'))('scheduler')
  const names = ['window', 'document', 'HTMLElement', 'Node']
  const globals = globalThis as Record<string, unknown>
  const before = Object.fromEntries(names.map(name => [name, globals[name]]))

  interface Status { running?: boolean; pendingInteraction?: unknown; completionUnread?: boolean; completionFailed?: boolean }
  let window: Window & typeof globalThis & Record<string, any>
  let root: { render(node: unknown): void; unmount(): void }
  let statuses: Map<string, Status>
  let list: { byId: Record<string, { displayTitle: string; cwd?: string; origin?: string; retainedBy?: Record<string, number> }> }
  let events: Record<string, { event: { type: string; data: unknown } }[]>
  let opened: unknown[]
  let retained: string[]
  let ready: Promise<void>
  let changed: Set<() => void>
  let timers: Map<number, { at: number; run: () => void }>
  let now: number

  const panel = (): HTMLElement | null => window.document.querySelector('.bundsh-pet-panel')
  const pet = (): HTMLElement => window.document.querySelector('.bundsh-pet')!
  const button = (label: string): HTMLButtonElement | undefined => [...panel()?.querySelectorAll('button') ?? []].find(item => (item.getAttribute('aria-label') ?? item.textContent) === label)
  /** React draws in one task and adds the pet's listeners in a later one. How long that takes depends on the computer. */
  async function settle(): Promise<void> {
    do await Bun.sleep(1)
    while (nextReactTask() !== null)
  }
  async function pass(ms: number): Promise<void> {
    now += ms
    for (const [id, { at, run }] of [...timers]) {
      if (at > now || !timers.delete(id)) continue
      run()
    }
    await settle()
  }
  async function become(next: Record<string, Status>): Promise<void> {
    statuses = new Map(Object.entries(next))
    for (const listener of [...changed]) listener()
    await settle()
  }
  const call = (args: unknown, { callId = 'c1', name = 'bash' } = {}): { event: { type: string; data: unknown } } =>
    ({ event: { type: 'tool/call', data: { callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } } })
  function request(session: string, more: object = {}): { pending: PendingApproval; outcome: () => string | undefined } {
    const pending = new PendingApproval(session, { toolName: 'bash', callId: 'c1', reason: 'It wants out', ...more })
    let outcome: string | undefined
    pending.result.then((value) => { outcome = value }, () => { outcome = 'none' })
    return { pending, outcome: () => outcome }
  }
  function key(target: Element, name: string): KeyboardEvent {
    const event = new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    return event
  }
  const point = (target: Element, type: string, more: object = {}): void => {
    // React makes enter and leave from over and out.
    target.dispatchEvent(Object.assign(new window.MouseEvent(type, { bubbles: true }), { pointerId: 1, pointerType: 'mouse', ...more }))
  }

  async function start(stored?: object): Promise<void> {
    window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
    Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node })
    if (stored) window.localStorage.setItem('bundsh-pet', JSON.stringify(stored))
    let ids = 0
    Object.assign(window, {
      setTimeout: (run: (...args: unknown[]) => void, ms: number, ...args: unknown[]) => { timers.set(++ids, { at: now + ms, run: () => { run(...args) } }); return ids },
      clearTimeout: (id: number) => { timers.delete(id) },
      matchMedia: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
    })
    const React = requireReact('react')
    const primitives = {
      Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', props),
      StateDot: ({ state }: { state: string }) => React.createElement('i', { 'data-state': state }),
    }
    let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
    window.__ModuleLoader__ = { load: (module: typeof load) => { load = module } }
    new Function('page', `with (page) {${readFileSync(join(packages, 'pet/client.js'), 'utf8')}}`)(window)
    const overlays: unknown[] = []
    const subscribe = (listener: () => void): (() => void) => { changed.add(listener); return () => { changed.delete(listener) } }
    load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
      get: (name: string) => name === 'locale' ? { resolveText: (text: Record<string, string>) => text.fr } : undefined,
      effect: () => {}, commandUi: { register: () => {} },
      slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: unknown) => { if (name === 'shell.overlay') overlays.push(component) } },
      sessions: {
        list: { getSnapshot: () => list, subscribe },
        binding: () => undefined,
        subagentAddress: (id: string) => list.byId[id]?.origin === 'subagent' ? `parent of ${id}` : undefined,
        retain: (target: string, options: unknown) => {
          expect(options).toEqual({ source: 'bundsh-pet' })
          retained.push(target)
          return {
            ready, release: () => { retained.splice(retained.indexOf(target), 1) },
            binding: { eventSource: { getSnapshot: () => ({ entries: events[target.replace('parent of ', '')] ?? [] }), subscribe } },
          }
        },
      },
      uiSession: { sessionStatus: { getSnapshot: () => statuses, subscribe } },
      uiWorkspace: { openSession: (target: unknown) => { opened.push(target) } },
    })
    root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
    root.render(overlays.map((overlay, index) => React.createElement(overlay, { key: index })))
    await settle()
  }

  beforeEach(() => {
    timers = new Map()
    now = 0
    statuses = new Map()
    changed = new Set()
    list = { byId: { a: { displayTitle: 'Fix the cart', cwd: '/home/me/shop' }, b: { displayTitle: 'Other' }, child: { displayTitle: 'Child', origin: 'subagent' } } }
    events = { a: [call({ command: 'npm test' })] }
    opened = []
    retained = []
    ready = Promise.resolve()
  })
  afterEach(async () => {
    root.unmount()
    await settle()
    // It keeps no session loaded, and nothing goes on.
    expect([retained, timers.size, changed.size]).toEqual([[], 0, 0])
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete globals[name]
      else globals[name] = value
    }
  })

  test.each([['Allow once', 'allowed-once'], ['Reject', 'rejected']])('%s answers the request, once', async (label, expected) => {
    await start()
    expect(panel()).toBeNull()
    // There before it has something to say, or a screen reader would miss the first request.
    const status = window.document.querySelector('.bundsh-pet-status[role=status]')!
    expect(status.textContent).toBe('')
    const { pending, outcome } = request('a')
    await become({ a: { pendingInteraction: pending } })
    expect(window.document.querySelector('.bundsh-pet-status')).toBe(status as HTMLElement)
    expect(status.textContent).toBe('Fix the cart needs you')
    expect(panel()!.textContent).toContain('Fix the cart')
    expect(panel()!.textContent).toContain('It wants out')
    expect(panel()!.textContent).toContain('npm test')
    // It must not take what the user types.
    expect(window.document.activeElement).toBe(window.document.body)
    // Too early: this click was meant for something else.
    await pass(599)
    expect(button(label)!.disabled).toBe(true)
    button(label)!.click()
    expect(outcome()).toBeUndefined()
    await pass(1)
    const ready = button(label)!
    ready.click()
    ready.click()
    await settle()
    expect(outcome()).toBe(expected)
    expect(pending.answerable).toBe(false)
    await become({})
    expect(panel()).toBeNull()
  })

  test('it shows every argument, as text, and spells out what cannot be seen', async () => {
    await start()
    const hidden = ['\u202e', '\u200b', '\u00a0', '\u3164', '\r', '\u001b', '\u2028']
    events.a = [call({ timeout: 5, nested: { env: 'X' }, command: `<b>echo</b>${hidden.join('')}\n\tend`, ['na\u202eme']: 'v' })]
    list.byId.a!.displayTitle = '<i>\u202etitle'
    await become({ a: { pendingInteraction: request('a', { displayReason: { en: 'Reason', fr: 'Raison\u202e' } }).pending } })
    const box = panel()!.querySelector('section')!
    expect(panel()!.querySelector('b, header i:not([data-state])')).toBeNull()
    expect(box.querySelector('p')!.textContent).toBe('Raison\\u{202e}')
    expect([...box.querySelectorAll('dt')].map(item => item.textContent)).toEqual(['tool', 'command', 'timeout', 'nested', 'na\\u{202e}me'])
    expect([...box.querySelectorAll('dd')].map(item => item.textContent)).toEqual(['bash', `<b>echo</b>${hidden.map(item => `\\u{${item.charCodeAt(0).toString(16)}}`).join('')}\n\tend`, '5', '{\n  "env": "X"\n}', 'v'])
    expect(panel()!.querySelector('header strong')!.textContent).toBe('<i>\\u{202e}title')
  })

  const result = { event: { type: 'tool/result', data: { message: { toolCallId: 'c1' } } } }
  test.each<[string, () => void]>([
    ['the call is not there', () => { events.a = [] }],
    ['the call belongs to another tool', () => { events.a = [call({ command: 'ls' }, { name: 'run_code' })] }],
    ['the call is an older one with the same identity', () => { events.a = [call({ command: 'ls' }), result] }],
    ['the call is too long to read', () => { events.a = [call({ command: 'x'.repeat(20_000) })] }],
    ['the arguments are not an object', () => { events.a = [call('"ls"')] }],
    ['the arguments are broken', () => { events.a = [call('{"command": "ls')] }],
    ['the session cannot be loaded', () => {
      ready = Promise.reject(new Error('offline'))
      ready.catch(() => {})
    }],
  ])('it can only be rejected if %s', async (_name, prepare) => {
    prepare()
    await start()
    const { pending, outcome } = request('a')
    await become({ a: { pendingInteraction: pending } })
    await pass(600)
    expect(button('Allow once')!.disabled).toBe(true)
    expect(panel()!.querySelector('[role=status]')!.textContent).toContain('cannot show all')
    button('Reject')!.click()
    await settle()
    expect(outcome()).toBe('rejected')
  })

  test('the newest call with an identity is the one that waits', async () => {
    events.a = [call({ command: 'ls' }), result, call({ command: 'rm -r build' })]
    await start()
    await become({ a: { pendingInteraction: request('a').pending } })
    expect(panel()!.textContent).toContain('rm -r build')
    expect(panel()!.textContent).not.toContain('ls')
  })

  test('a call that arrives late is shown then', async () => {
    events.a = []
    await start()
    await become({ a: { pendingInteraction: request('a').pending } })
    await pass(600)
    events.a = [call({ command: 'late' })]
    for (const listener of [...changed]) listener()
    await settle()
    expect(panel()!.textContent).toContain('late')
    expect(button('Allow once')!.disabled).toBe(false)
  })

  test('a long one must be scrolled to its end first', async () => {
    await start()
    const sizes = { scrollHeight: 900, clientHeight: 300 }
    for (const [name, value] of Object.entries(sizes)) Object.defineProperty(window.HTMLElement.prototype, name, { get: () => value, configurable: true })
    const { pending, outcome } = request('a')
    await become({ a: { pendingInteraction: pending } })
    await pass(600)
    const box = panel()!.querySelector('section')!
    expect(button('Allow once')!.disabled).toBe(true)
    expect(panel()!.textContent).toContain('Scroll to the end')
    for (const [top, locked] of [[500, true], [600, false], [0, false]] as const) {
      box.scrollTop = top
      box.dispatchEvent(new window.Event('scroll'))
      await settle()
      expect(button('Allow once')!.disabled, `at ${top}`).toBe(locked)
    }
    button('Allow once')!.click()
    await settle()
    expect(outcome()).toBe('allowed-once')
  })

  test('a click never answers another request than the one on the screen', async () => {
    await start()
    const [one, two] = [request('a'), request('a')]
    await become({ a: { pendingInteraction: one.pending } })
    await pass(600)
    // The next request is there, but the page has not drawn it yet.
    statuses = new Map([['a', { pendingInteraction: two.pending }]])
    button('Allow once')!.click()
    await become({ a: { pendingInteraction: two.pending } })
    expect(button('Allow once')!.disabled).toBe(true)
    button('Allow once')!.click()
    await settle()
    expect([one.outcome(), two.outcome()]).toEqual([undefined, undefined])
  })

  test('nothing is answered after another window did', async () => {
    await start()
    const { pending, outcome } = request('a')
    await become({ a: { pendingInteraction: pending } })
    await pass(600)
    pending.abort(new Error('answered elsewhere'))
    button('Allow once')!.click()
    await settle()
    expect(outcome()).toBe('none')
  })

  test('the time starts again when the user comes back to the page', async () => {
    await start()
    await become({ a: { pendingInteraction: request('a').pending } })
    await pass(600)
    expect(button('Reject')!.disabled).toBe(false)
    window.document.dispatchEvent(new window.Event('visibilitychange'))
    await settle()
    expect(button('Reject')!.disabled).toBe(true)
    await pass(600)
    expect(button('Reject')!.disabled).toBe(false)
  })

  test('questions can only be opened', async () => {
    await start()
    await become({ a: { pendingInteraction: { kind: 'question', key: 'q', answer: () => { throw new Error('answered') } } } })
    await pass(600)
    expect([...panel()!.querySelectorAll('button')].map(item => item.textContent)).toEqual(['×', 'Open'])
    button('Open')!.click()
    expect(opened).toEqual(['a'])
  })

  test('the open session shows its own request, and the switch turns all of them off', async () => {
    list.byId.a!.retainedBy = { mainView: 1 }
    await start()
    await become({ a: { pendingInteraction: request('a').pending } })
    expect(panel()).toBeNull()
    root.unmount()
    list.byId.a!.retainedBy = {}
    await start({ answers: false })
    expect(panel()).toBeNull()
    root.unmount()
    await start({ hidden: true })
    expect(panel()).toBeNull()
  })

  test('the longest waiting one comes first, and one of a child agent opens with its parent', async () => {
    await start()
    const [first, second] = [request('child'), request('a')]
    await become({ child: { pendingInteraction: first.pending } })
    await become({ a: { pendingInteraction: second.pending }, child: { pendingInteraction: first.pending } })
    expect(panel()!.textContent).toContain('Child')
    expect(panel()!.textContent).toContain('+1 waiting')
    button('Open')!.click()
    expect(opened).toEqual(['parent of child'])
    await become({ a: { pendingInteraction: second.pending } })
    expect(panel()!.textContent).toContain('Fix the cart')
    expect(panel()!.textContent).not.toContain('waiting')
  })

  test('Escape puts a request aside without an answer, and pointing at the pet brings it back', async () => {
    await start()
    const { pending } = request('a')
    await become({ a: { pendingInteraction: pending } })
    // Otherwise the engine would stop the agent.
    let heard = 0
    window.addEventListener('keydown', () => { heard += 1 })
    expect(key(button('Open')!, 'Escape').defaultPrevented).toBe(true)
    expect(heard).toBe(0)
    await settle()
    expect([panel(), pending.answerable]).toEqual([null, true])
    point(pet(), 'pointerenter')
    await pass(300)
    expect(button('Reject')).toBeDefined()
    await become({ a: { pendingInteraction: request('a').pending } })
    point(pet(), 'pointerleave')
    await pass(300)
    expect(button('Reject')).toBeDefined()
  })

  test('pointing at the pet lists the active sessions, most urgent first', async () => {
    for (let index = 0; index < 6; index++) list.byId[`more-${index}`] = { displayTitle: `More ${index}` }
    await start({ answers: false })
    await become({
      ...Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`more-${index}`, { completionUnread: true }])),
      b: { running: true }, child: { running: true }, a: { pendingInteraction: request('a').pending, running: true },
    })
    point(pet(), 'pointerenter', { pointerType: 'touch' })
    await pass(300)
    expect(panel()).toBeNull()
    point(pet(), 'pointerenter')
    await pass(299)
    expect(panel()).toBeNull()
    await pass(1)
    expect([...panel()!.querySelectorAll('li')].map(item => item.textContent)).toEqual(['Fix the cartshop · Needs you', 'OtherWorking', 'More 0Done', 'More 1Done', 'More 2Done', 'More 3Done'])
    expect(panel()!.textContent).toContain('6 of 8')
    // The way from the pet to its list leads over a gap.
    point(pet(), 'pointerleave')
    await pass(200)
    point(panel()!, 'pointerover')
    await pass(300)
    panel()!.querySelectorAll('button')[1]!.click()
    expect(opened).toEqual(['b'])
    await settle()
    expect(panel()).toBeNull()
  })

  test('without a session it says so, and Escape closes it', async () => {
    await start()
    point(pet(), 'pointerenter')
    await pass(300)
    expect(panel()!.textContent).toContain('Nothing is running')
    let heard = 0
    window.addEventListener('keydown', () => { heard += 1 })
    expect(key(pet(), 'Escape').defaultPrevented).toBe(true)
    await settle()
    expect([panel(), heard]).toEqual([null, 0])
    key(pet(), 'Escape')
    expect(heard).toBe(1)
  })

  test('it stays inside the window, on the side with more room', async () => {
    await start({ right: 5000, bottom: 5000 })
    await become({ a: { pendingInteraction: request('a').pending } })
    const { style } = panel()!
    expect([style.right, style.bottom, style.top]).toEqual([`${window.innerWidth - 348}px`, '', '140px'])
    Object.assign(window, { innerWidth: 300 })
    window.dispatchEvent(new window.Event('resize'))
    await settle()
    expect([panel()!.style.right, panel()!.style.width]).toEqual(['8px', '284px'])
  })
})
