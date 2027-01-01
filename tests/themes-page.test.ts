/** Uses the committed Themes page in jsdom, from the engine's own tests. The plugin's real library answers, without the engine around it. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { ExportFormat, ThemeFile } from '../packages/themes/src/import.ts'
import { ThemeLibrary } from '../packages/themes/src/library.ts'
import { ThemeStore } from '../packages/themes/src/store.ts'
import { packages, temp } from './helpers.ts'
import { makeZip } from './make-zip.ts'

type Component = () => unknown
type Layer = Record<string, { light: string; dark: string }>

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node', 'FileReader', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'matchMedia', 'addEventListener', 'removeEventListener']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let factory: (require: (name: string) => unknown) => { apply(ctx: unknown): void }
let primitives: Record<string, unknown>
let page: Component
let root: { render(node: unknown): void; unmount(): void }
let library: ThemeLibrary
/** The engine's theme service: the layers on it, how often one was set, and who listens. */
let layers: Map<string, Layer>
let applied: number
let scheme: 'light' | 'dark'
let listeners: (() => void)[]
let effects: (() => void)[]
/** The plugin's English dictionary, which the engine's locale service would read. */
let texts: Record<string, string>
/** While this is set, the answers to `inspect` and `choose` wait for it. */
let hold: Promise<void> | undefined
let held: number

const mine = { format: 'bundsh-theme/v1', name: 'Mine', author: 'Someone', colors: { dark: { bg: '#101418', surface: '#181e24', accent: '#7cc4ff' } } }
const background = (): string | undefined => layers.get('bundsh-themes')?.['--dsw-alias-bg-base']?.[scheme]

async function engine(url: string, init?: RequestInit): Promise<Response> {
  const path = new URL(url).pathname.replace('/api/bundsh-themes/', '')
  const body = (init?.body ? JSON.parse(init.body as string) : {}) as { id: string; files: ThemeFile[]; format: ExportFormat; choice: unknown }
  try {
    if (hold && (path === 'inspect' || path === 'choose')) { held++; await hold }
    const data = path === 'state' ? library.state()
      : path === 'select' ? await library.select(body.id)
        : path === 'choose' ? await library.choose(body.choice)
        : path === 'inspect' ? library.inspect(body.files)
          : path === 'import' ? await library.save(body.files)
            : path === 'delete' ? await library.remove(body.id)
              : library.export(body.id, body.format)
    return Response.json({ ok: true, data })
  } catch (error) {
    return Response.json({ ok: false, error: (error as Error).message }, { status: 400 })
  }
}

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, FileReader: window.FileReader, fetch: engine })
  // jsdom draws nothing, so what the background looks like is tested in Chrome, in themes-browser.test.ts.
  window.HTMLCanvasElement.prototype.getContext = () => null
  for (const name of ['requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'addEventListener', 'removeEventListener'] as const) globals[name] = window[name].bind(window)
  globals.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  const React = requireReact('react')
  primitives = {
    Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', props),
    Modal: ({ open, title, children, footer }: Record<string, unknown>) => open ? React.createElement('div', { role: 'dialog' }, React.createElement('h3', {}, title), children, footer) : null,
  }
  Object.assign(window, { __ModuleLoader__: { load: (module: { factory: typeof factory }) => { factory = module.factory } } })
  new Function('window', readFileSync(join(packages, 'themes/lib/client.js'), 'utf8'))(window)
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})

/** What the engine does when the page is opened: it starts the plugin, and shows its settings page. */
function openPage(): void {
  ;[layers, applied, listeners, effects] = [new Map(), 0, [], []]
  const changed = (): void => { for (const listener of listeners) listener() }
  factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    effect: (run: () => (() => void) | undefined) => { const end = run(); if (end) effects.push(end) },
    on: (_event: string, listener: () => void) => { listeners.push(listener) },
    locale: { register: (_ns: string, dicts: Record<string, Record<string, string>>) => { texts = dicts.en! }, bind: () => (key: string, params: Record<string, string | number> = {}) => (texts[key] ?? key).replace(/\{(\w+)\}/gu, (whole, name: string) => String(params[name] ?? whole)) },
    slots: { inject: (_name: string, add: () => void) => { add() }, register: ({ name }: { name: string }, component: Component) => { if (name === 'settings.section') page = component } },
    theme: {
      getTheme: () => ({ active: { colorScheme: scheme } }),
      // Like the engine's, it tells everyone before it returns.
      overrideTokens: (source: string, layer: Layer) => {
        if (++applied > 50) throw new Error('The page changes the theme without an end')
        layers.set(source, layer)
        changed()
        return () => { if (layers.get(source) === layer) { layers.delete(source); changed() } }
      },
    },
  })
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root.render(requireReact('react').createElement(page))
}
function closePage(): void {
  root.unmount()
  for (const end of effects) end()
  window.document.body.replaceChildren()
}

beforeEach(() => {
  library = new ThemeLibrary(new ThemeStore(temp()))
  scheme = 'dark'
  hold = undefined
  held = 0
  openPage()
})
afterEach(closePage)

async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 200; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent?.slice(0, 600)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const button = (text: string, within = '') => until(() => all<HTMLButtonElement>(`${within} button`).find(element => element.textContent === text && !element.disabled))
const card = (name: string) => until(() => all('.bth-card').find(element => element.querySelector('.bth-name span')?.textContent === name))
const pick = async (name: string): Promise<void> => { (await until(() => all<HTMLButtonElement>('.bth-pick').find(element => element.querySelector('.bth-name span')?.textContent === name && !element.disabled))).click() }
const used = (): (string | null | undefined)[] => all('.bth-card-on').map(element => element.querySelector('.bth-name span')!.textContent)
async function paste(value: unknown): Promise<void> {
  const field = await until(() => all<HTMLTextAreaElement>('textarea')[0])
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, JSON.stringify(value))
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
  ;(await button('Preview the text')).click()
}

test('a theme is used at once, in the mode that is on, and the engine default brings the own look back', async () => {
  await until(() => used()[0] === 'Engine default')
  expect(layers.size).toBe(0)
  await pick('Nord')
  await until(() => used()[0] === 'Nord')
  expect(background()).toBe('#2e3440')
  scheme = 'light'
  for (const listener of listeners) listener()
  expect(background()).toBe('#eceff4')
  await pick('Engine default')
  await until(() => used()[0] === 'Engine default')
  expect(layers.size).toBe(0)
  expect(library.state().selected).toBeNull()
})

test('the chosen theme is there after a reload, and takes the place of the style for the first paint', async () => {
  closePage()
  await library.select('nord')
  window.document.head.insertAdjacentHTML('beforeend', '<style id="bundsh-themes-boot"></style>')
  openPage()
  await until(() => background() === '#2e3440')
  expect(window.document.getElementById('bundsh-themes-boot')).toBeNull()
  // Turned off on the Plugins page, it leaves nothing behind.
  for (const end of effects.splice(0)) end()
  expect(layers.size).toBe(0)
  expect(window.document.getElementById('bundsh-themes-style')).toBeNull()
})

test('an import is shown before it is kept, and closing it goes back', async () => {
  await pick('Nord')
  await until(() => background() === '#2e3440')
  ;(await button('Import')).click()
  await paste(mine)
  await until(() => background() === '#101418')
  const found = (await until(() => all('.bth-found')[0])).textContent
  expect(found).toContain('Mine')
  expect(found).toContain('dark mode only')
  expect(library.list().some(({ id }) => id === 'mine')).toBe(false)
  ;(await button('Cancel', '[role=dialog]')).click()
  await until(() => background() === '#2e3440')
  expect(used()).toEqual(['Nord'])

  ;(await button('Import')).click()
  await paste(mine)
  ;(await button('Save and use')).click()
  await until(() => used()[0] === 'Mine')
  expect(background()).toBe('#101418')
  expect((await card('Mine')).textContent).toContain('By Someone · Dark only')
  // It has no light colors, so the engine shows its own.
  scheme = 'light'
  for (const listener of listeners) listener()
  expect(layers.size).toBe(0)
})

test('files that are selected together are read as one skin', async () => {
  ;(await button('Import')).click()
  const input = await until(() => all<HTMLInputElement>('[role=dialog] input[type=file]')[0])
  const css = 'body[data-ds-dark-theme] { --dsw-alias-bg-base: #14130f; --dsw-alias-label-primary: #f5f0e0; --dsw-alias-brand-primary: #d0a060 }'
  Object.defineProperty(input, 'files', { value: [new File(['{"skinManifestVersion":1,"name":"Paper"}'], 'skin.json'), new File([css], 'skin.css')] })
  input.dispatchEvent(new window.Event('change', { bubbles: true }))
  await until(() => background() === '#14130f')
  expect(all('.bth-found')[0]?.textContent).toContain('Skin Center skin')
  ;(await button('Save')).click()
  // Kept, but not used.
  await card('Paper')
  await until(() => layers.size === 0)
  expect(library.state().selected).toBeNull()
})

test('a ZIP file is shown before it is kept, whatever type the system gives it', async () => {
  ;(await button('Import')).click()
  const input = await until(() => all<HTMLInputElement>('[role=dialog] input[type=file]')[0])
  const choose = (name: string, content: BlobPart): void => {
    // jsdom reads only files of its own.
    Object.defineProperty(input, 'files', { configurable: true, value: [new window.File([content], name, { type: 'application/x-zip-compressed' })] })
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
  }
  choose('mine.ZIP', makeZip([{ name: 'mine/theme.json', data: JSON.stringify(mine), method: 8 }]) as Uint8Array<ArrayBuffer>)
  await until(() => background() === '#101418')
  expect(library.list().some(({ id }) => id === 'mine')).toBe(false)
  choose('large.zip', new Uint8Array(11 * 1024 * 1024 + 1))
  expect((await until(() => all('[role=dialog] [role=alert]')[0])).textContent).toContain('11 MB')
  choose('mine.zip', makeZip([{ name: 'theme.json', data: JSON.stringify(mine) }]) as Uint8Array<ArrayBuffer>)
  await until(() => all('[role=dialog] [role=alert]').length === 0)
  ;(await button('Save and use')).click()
  await until(() => used()[0] === 'Mine')
})

test('a refused theme says why, and cannot be saved', async () => {
  ;(await button('Import')).click()
  await paste({ ...mine, colors: { dark: { ...mine.colors.dark, text: '#101418' } } })
  expect((await until(() => all('[role=dialog] [role=alert]')[0])).textContent).toContain('cannot be read')
  expect(all<HTMLButtonElement>('[role=dialog] button').filter(element => /^Save/u.test(element.textContent)).every(element => element.disabled)).toBe(true)
  expect(layers.size).toBe(0)
})

test('an answer that comes after the dialog was closed changes nothing', async () => {
  const waiting = Promise.withResolvers<void>()
  hold = waiting.promise
  ;(await button('Import')).click()
  await paste(mine)
  ;(await button('Cancel', '[role=dialog]')).click()
  await until(() => all('[role=dialog]').length === 0)
  waiting.resolve()
  await Bun.sleep(50)
  expect(layers.size).toBe(0)
})

test('only own themes can be deleted, after a question, and the engine default follows', async () => {
  await library.save([{ name: 'mine.json', text: JSON.stringify(mine) }])
  await library.select('mine')
  closePage()
  openPage()
  await until(() => used()[0] === 'Mine')
  expect((await card('Nord')).textContent).not.toContain('Delete')
  ;[...(await card('Mine')).querySelectorAll('button')].find(element => element.textContent === 'Delete')!.click()
  expect(library.state().selected).toBe('mine')
  ;(await button('Delete', '[role=dialog]')).click()
  await until(() => used()[0] === 'Engine default')
  expect(layers.size).toBe(0)
  expect(library.list().some(({ id }) => id === 'mine')).toBe(false)
})

const option = (group: string, name: string) => until(() => all<HTMLButtonElement>(`[role=group][aria-label="${group}"] button`).find(element => element.textContent === name && !element.disabled))
const pressed = (group: string): (string | null)[] => all(`[role=group][aria-label="${group}"] button[aria-pressed=true]`).map(element => element.textContent)
const backdrop = () => window.document.getElementById('bundsh-themes-backdrop')

test('a background is off until it is chosen, and stays when the theme changes', async () => {
  await until(() => pressed('Page')[0] === 'From the theme')
  expect(all('.bth-background')[0]?.textContent).toContain('This theme has no background')
  expect(all('[role=group][aria-label=Motion], .bth-background input[type=range]')).toEqual([])
  expect(backdrop()).toBeNull()

  ;(await option('Page', 'Effect')).click()
  ;(await option('Effect', 'Waves')).click()
  ;(await option('Sidebar', "Continue the page's")).click()
  ;(await option('Motion', 'Still')).click()
  await until(() => library.state().choice.motion === 'still')
  expect(library.state().choice).toEqual({ page: 'effect', effect: 'waves', sidebar: 'page', motion: 'still' })
  await until(backdrop)
  await pick('Nord')
  await until(() => used()[0] === 'Nord')
  expect(pressed('Effect')).toEqual(['Waves'])
  expect(backdrop()).not.toBeNull()

  closePage()
  expect(backdrop()).toBeNull()
  openPage()
  await until(() => pressed('Effect')[0] === 'Waves')
  await until(backdrop)
  ;(await option('Page', 'None')).click()
  await until(() => !backdrop())
  ;(await button('Reset')).click()
  await until(() => library.state().choice.page === 'theme')
  expect(library.state().choice).toEqual({ page: 'theme', sidebar: 'theme', motion: 'once' })
})

test('the last of two quick choices is the one that is kept, also if the first takes longer to save', async () => {
  const slow = Promise.withResolvers<void>()
  hold = slow.promise
  ;(await option('Page', 'None')).click()
  await until(() => held === 1)
  hold = undefined
  ;(await button('Reset')).click()
  await until(() => pressed('Page')[0] === 'From the theme')
  // Time in which a request that does not wait for the first one would be done.
  await Bun.sleep(100)
  slow.resolve()
  await Bun.sleep(100)
  await until(() => library.state().choice.page === 'theme')
})

test("a theme's background is shown before it is kept, and the user can turn it off", async () => {
  ;(await button('Import')).click()
  await paste({ ...mine, background: { dark: { effect: 'dots' } } })
  await until(backdrop)
  ;(await button('Cancel', '[role=dialog]')).click()
  await until(() => !backdrop())
  ;(await button('Import')).click()
  await paste({ ...mine, background: { dark: { effect: 'dots' } } })
  ;(await button('Save and use')).click()
  await until(() => used()[0] === 'Mine')
  expect((await card('Mine')).textContent).toContain('With background')
  await until(backdrop)
  ;(await option('Page', 'None')).click()
  await until(() => !backdrop())
  expect(library.state().choice.page).toBe('none')
})

test('built-in animations can be picked and reset, and mode changes update the theme background hint', async () => {
  await until(() => pressed('Page')[0] === 'From the theme')
  ;(await option('Page', 'Animation')).click()
  await until(() => library.state().choice.animation === 'tide')
  expect(pressed('Animation')).toEqual(['Tide'])
  ;(await option('Animation', 'Orbit')).click()
  await until(() => library.state().choice.animation === 'orbit')
  ;(await option('Animation', 'Rain')).click()
  await until(() => library.state().choice.animation === 'rain')
  expect(library.state().choice).toEqual({ page: 'animation', animation: 'rain', sidebar: 'theme', motion: 'once' })
  ;(await button('Reset')).click()
  await until(() => library.state().choice.page === 'theme')
  expect(library.state().choice).toEqual({ page: 'theme', sidebar: 'theme', motion: 'once' })

  // A theme with a dark-only background updates the hint live when switching light <-> dark.
  await library.save([{ name: 'dark-bg.json', text: JSON.stringify({ ...mine, id: 'dark-bg', name: 'DarkBG', colors: { light: { bg: '#fafafa', surface: '#ffffff', accent: '#1f5fa8' }, dark: mine.colors.dark }, background: { dark: { effect: 'dots' } } }) }])
  closePage()
  openPage()
  await pick('DarkBG')
  await until(() => used()[0] === 'DarkBG')
  expect(all('.bth-background')[0]?.textContent).not.toContain('This theme has no background')
  scheme = 'light'
  for (const listener of listeners) listener()
  await until(() => all('.bth-background')[0]?.textContent?.includes('This theme has no background'))
  scheme = 'dark'
  for (const listener of listeners) listener()
  await until(() => !all('.bth-background')[0]?.textContent?.includes('This theme has no background'))
})

test('overlays appear when a page background is active, keep blur on still pictures, and clear on reset', async () => {
  await until(() => pressed('Page')[0] === 'From the theme')
  expect(all('[role=group][aria-label=Overlay]')).toEqual([])
  const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
  await library.save([{ name: 'still-bg.json', text: JSON.stringify({ ...mine, id: 'still-bg', name: 'StillBG', background: { dark: { picture: pngData } } }) }])
  closePage()
  openPage()
  await pick('StillBG')
  await until(() => used()[0] === 'StillBG')
  await until(() => pressed('Overlay')[0] === 'None')
  expect(all('[role=group][aria-label=Motion]')).toEqual([])
  expect(all('.bth-background input[type=range]').length).toBe(2)

  ;(await option('Overlay', 'Rain')).click()
  await until(() => library.state().choice.overlay === 'rain')
  expect(pressed('Overlay')).toEqual(['Rain'])
  expect(all('[role=group][aria-label=Motion]').length).toBe(1)
  // Blur stays available on a still picture even while an animated overlay plays over it.
  expect(all('.bth-background input[type=range]').length).toBe(2)

  ;(await option('Overlay', 'Lens flares')).click()
  await until(() => library.state().choice.overlay === 'flares')
  expect(pressed('Overlay')).toEqual(['Lens flares'])

  ;(await button('Reset')).click()
  await until(() => library.state().choice.overlay === undefined)
  expect(library.state().choice).toEqual({ page: 'theme', sidebar: 'theme', motion: 'once' })
})
