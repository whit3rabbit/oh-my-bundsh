/** The route in the real engine, the pictures that come with it, and client.js in jsdom with a stand-in for the engine and for time. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { pictureOf } from '../packages/pet/src/picture.ts'
import { drawWhale } from '../scripts/draw-whale.ts'
import { bundsh, freshEnv, open, packages, temp } from './helpers.ts'

const root = join(packages, 'pet')
const bundled = readdirSync(join(root, 'pets'), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
const sheetOf = (id: string): string => join(root, 'pets', id, id === 'whale' ? 'spritesheet.png' : 'spritesheet.webp')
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
  const preview = Buffer.from(good)
  // The size in the header of a lossless WebP: 1152x208.
  preview.writeUInt32LE((1152 - 1 | 208 - 1 << 14 | preview.readUInt32LE(21) & 0xF0000000) >>> 0, 21)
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
    expect(picture).toEqual({ type: id === 'whale' ? 'image/png' : 'image/webp', width: 1536, height: 1872 })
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
      if (id === 'whale') {
        expect(pet.license).toBe('MIT')
        continue
      }
      expect(pet).toMatchObject({ author: 'devkancheti4-design', license: 'Apache-2.0' })
      const hash = createHash('sha256').update(readFileSync(sheetOf(id))).digest('hex')
      expect(notices.split('\n').find(line => line.includes(hash)), id).toContain(id)
    }
  })

  test('the whale is what the script draws', () => {
    expect(readFileSync(sheetOf('whale')).equals(drawWhale())).toBe(true)
  })

  test('it stays small', () => {
    expect(statSync(join(root, 'client.js')).size).toBeLessThan(26_000)
    expect(bundled.reduce((sum, id) => sum + statSync(sheetOf(id)).size, 0)).toBeLessThan(100_000)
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
        register: (_slot: unknown, component: () => { type: string; props: Record<string, any> }) => {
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

  test('the whale replaces a pet that is gone, and a stored value that is not a pet', async () => {
    missing = ['/bundsh-pet/petdex/gone']
    await settled({ pet: 'petdex/gone' })
    expect(pet().querySelector('i')!.style.backgroundImage).toContain('/bundled/whale')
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
  const stored = (): { pet: string } => JSON.parse(window.localStorage.getItem('bundsh-pet') ?? '{}')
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
    const input = window.document.querySelector('input')!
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
})
