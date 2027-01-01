/** The rules for each plugin's icon, picture and texts are in plugins.test.ts. This is what the gallery makes of them. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { type App, bundsh, freshEnv, launch, packages, temp } from './helpers.ts'

interface Plugin { moduleName: string; enabled: boolean; readOnlyReason?: string; diagnostic?: string; meta?: { title?: unknown; description?: unknown; icon?: string } }
interface Turned { application: string; enabled?: boolean; diagnostic?: string }
interface Result { plugins: Plugin[]; switched: Record<string, [Turned, Turned]>; error?: string }

const names = readdirSync(packages).filter(name => !['launcher', 'bundle'].includes(name))
const optIn = ['auto', 'forge', 'inbox', 'genui', 'pet', 'ssl-inspection', 'vm', 'worktree']
const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')

describe('in the Web UI', () => {
  const env = freshEnv()
  let app: App
  let result: Result
  let url: string
  let request: (path: string, init?: RequestInit) => Promise<Response>

  beforeAll(async () => {
    const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/plugin-switcher')
    mkdirSync(plugin, { recursive: true })
    copyFileSync(join(import.meta.dir, 'fixtures/plugin-switcher.js'), join(plugin, 'index.js'))
    writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/plugin-switcher", "version": "0.0.0", "type": "module", "main": "./index.js" }')
    const files = temp()
    const [output, patch] = [join(files, 'out.json'), join(files, 'patch.yml')]
    writeFileSync(patch, JSON.stringify([{ insert: [{ id: 'plugin-switcher', name: '@fixture/plugin-switcher', config: { output, leave: ['@bundsh/banner'] } }] }]))
    app = launch({ env, args: ['--patch', patch] })
    await app.until('plugins switched')
    await app.until('dsh web:')
    result = JSON.parse(readFileSync(output, 'utf8')) as Result
    if (result.error) throw new Error(result.error)
    url = /dsh web: (\S+)/u.exec(app.stdout())?.[1] ?? ''
    const cookie = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    request = (path, init) => fetch(new URL(path, url), { ...init, headers: { cookie } })
    // Each plugin takes the engine up to a second on a slow computer, so all of them take longer with every new one.
  }, 60_000 + names.length * 2_000)
  afterAll(async () => { await app.stop() })

  test('the engine finds a title, an explanation and an icon for every plugin, also for one that is off', () => {
    expect(result.plugins.map(plugin => plugin.moduleName).sort()).toEqual(names.map(name => `@bundsh/${name}`).sort())
    for (const { moduleName, meta, enabled, diagnostic } of result.plugins) {
      const { title, description } = (JSON.parse(readFileSync(join(packages, moduleName.slice('@bundsh/'.length), 'locale/en.json'), 'utf8')) as { meta: Record<string, string> }).meta
      expect(JSON.stringify(meta?.title), moduleName).toContain(JSON.stringify(title))
      expect(JSON.stringify(meta?.description), moduleName).toContain(JSON.stringify(description))
      // Part of the answer, so the page fetches nothing for it.
      expect(meta?.icon, moduleName).toStartWith('data:image/svg+xml')
      expect(enabled, moduleName).toBe(!optIn.some(name => moduleName === `@bundsh/${name}`))
      expect(diagnostic, moduleName).toBeUndefined()
    }
  })

  test('every plugin turns off and on again while bundsh runs', () => {
    for (const { moduleName, enabled, readOnlyReason } of result.plugins) {
      expect(readOnlyReason, moduleName).toBeUndefined()
      expect(result.switched[moduleName], moduleName).toEqual([{ application: 'applied', enabled: !enabled }, { application: 'applied', enabled }])
    }
  })

  test('the launcher sees a switch from the page, and undoes it', async () => {
    const state = async (): Promise<string | undefined> => /^(\S+) +banner\b/mu.exec((await bundsh(env, 'plugin', 'list')).stdout)?.[1]
    expect(await state()).toBe('off')
    expect((await bundsh(env, 'plugin', 'enable', 'banner')).code).toBe(0)
    expect(await state()).toBe('on')
  }, 30_000)

  test('every picture comes from this machine, and cannot load or run anything', async () => {
    for (const name of names) {
      const answer = await request(`/bundsh-gallery/${name}.svg`)
      expect(answer.status, name).toBe(200)
      expect(answer.headers.get('content-type')).toBe('image/svg+xml')
      expect(answer.headers.get('content-security-policy')).toStartWith("default-src 'none'")
      expect(await answer.text()).toBe(readFileSync(join(packages, name, 'preview.svg'), 'utf8'))
    }
  })

  test('the pictures are only for the signed-in user, and nothing else is given out', async () => {
    expect((await fetch(new URL('/bundsh-gallery/lsp.svg', url))).status).toBe(401)
    for (const path of ['', 'none.svg', 'lsp', 'lsp.json', 'LSP.svg', '..%2flsp.svg', 'lsp%2f..%2flsp.svg', 'lsp/icon.svg']) {
      expect((await request(`/bundsh-gallery/${path}`)).status, path).toBe(404)
    }
    expect((await request('/bundsh-gallery/lsp.svg', { method: 'POST' })).status).toBe(404)
  })

  test('the page loads the gallery', async () => {
    expect(await (await request('/')).text()).toContain('@bundsh/gallery/client.js')
  })
})

interface Shell { statusTag: string; notice?: { message: string }; primaryAction: { label: string; onClick(): void }; preview: { src: string } }
interface Group { entries: { id: string; label: string; enabled: boolean; toggle: { onChange(enabled: boolean): void } }[] }

interface Page { group(): Group; detail(id: string): Shell | null; switched: unknown[]; opened: unknown[]; document: Document; sidebarName(): unknown; stop(): void }

/** Runs client.js with stand-ins for the engine's page. `answer` is what the engine says to a switch, `engineName` what it calls itself. */
async function page(answer: object, engineName = 'DSH Local Build'): Promise<Page> {
  const { window } = new JSDOM(`<!doctype html><title>${engineName}</title>`)
  const stops: ((() => void) | undefined)[] = []
  let sidebarName!: () => unknown
  const plugins = [{ entryId: 'e1', moduleName: '@bundsh/lsp', enabled: true, meta: { title: 'Code navigation' } }, { entryId: 'e2', moduleName: '@bundsh/auto', enabled: false, meta: { title: 'Auto mode' } }, { entryId: 'e3', moduleName: '@deepseek-ai/dsh-llm', enabled: true }]
  const [switched, opened]: [unknown[], unknown[]] = [[], []]
  let source!: { getSnapshot(): Group; subscribe(listener: () => void): () => void }
  let hooks!: { gallery: { getSnapshot(): unknown } }
  let render!: (props: object) => Shell | null
  const ctx = {
    locale: { resolveText: (text: string) => text, bind: () => (key: string) => key === 'brand.localBuild' ? engineName : key },
    remote: {
      $on: () => () => {},
      pluginManager: { listPlugins: () => Promise.resolve({ ok: true, value: plugins }), setPluginEnabled: (...args: unknown[]) => { switched.push(args); return Promise.resolve(answer) } },
    },
    on: () => {},
    get: () => ({ openSection: (...args: unknown[]) => opened.push(args) }),
    effect: (start: () => (() => void) | undefined) => { stops.push(start()) },
    inject: (_: string[], start: (scope: object) => void) => { start({ ...ctx, pluginSections: { register: (section: { source: typeof source }) => { ({ source } = section) } } }) },
    slots: {
      inject: (_: string, start: () => void) => { start() },
      register: (options: { name: string; inject(): { hooks: typeof hooks } }, component: typeof render & typeof sidebarName) => {
        if (options.name === 'sidebar.brand.name') { sidebarName = component; return }
        ({ hooks } = options.inject())
        render = component
      },
    },
  }
  const load = ({ factory }: { factory(): { apply(ctx: object): void } }): void => { factory().apply(ctx) }
  new Function('window', 'document', 'MutationObserver', readFileSync(join(packages, 'gallery/client.js'), 'utf8'))({ __ModuleLoader__: { load } }, window.document, window.MutationObserver)
  source.subscribe(() => {})
  await Bun.sleep(1)
  const useGallery = (read: (view: unknown) => unknown): unknown => read(hooks.gallery.getSnapshot())
  return { group: () => source.getSnapshot(), detail: entryId => render({ entryId, useGallery, renderFactorySlot: (_: string, shell: Shell) => shell }), switched, opened, document: window.document, sidebarName, stop: () => { for (const stop of stops) stop?.() } }
}

describe('client.js', () => {
  test('lists only our plugins, with a switch in the list and a button on each page', async () => {
    const { group, detail, switched, opened } = await page({ ok: true, value: { application: 'applied' } })
    expect(group().entries).toMatchObject([{ id: 'auto', label: 'Auto mode', enabled: false }, { id: 'lsp', label: 'Code navigation', enabled: true }])
    expect(detail('lsp')).toMatchObject({ statusTag: 'On', primaryAction: { label: 'Turn off' }, preview: { src: '/bundsh-gallery/lsp.svg' } })
    expect(detail('dsh-llm')).toBeNull()
    group().entries[1]?.toggle.onChange(false)
    // A second click before the answer changes nothing.
    group().entries[1]?.toggle.onChange(false)
    await Bun.sleep(1)
    detail('auto')?.primaryAction.onClick()
    await Bun.sleep(1)
    expect(switched).toEqual([['e1', false], ['e2', true]])
    expect(opened).toEqual([])
    expect(detail('lsp')?.notice).toBeUndefined()
  })

  test.each([
    [{ ok: false }, 'could not be turned off'],
    [{ ok: true, value: { application: 'failed', error: { diagnostic: 'Disk full.' } } }, 'Disk full.'],
    [{ ok: true, value: { application: 'overridden' } }, 'cordis.patch.yml'],
    [{ ok: true, value: { application: 'restart-required' } }, 'Restart bundsh'],
  ])('says so when a switch did not work: %j', async (answer, message) => {
    const { group, detail, opened } = await page(answer)
    group().entries[1]?.toggle.onChange(false)
    await Bun.sleep(1)
    expect(detail('lsp')?.notice?.message).toContain(message)
    expect(detail('auto')?.notice).toBeUndefined()
    expect(opened).toEqual([['bundsh', 'lsp']])
  })

  // The second name ends ours, so replacing it without a check would never stop.
  test.each(['DSH Local Build', 'DSH'])('names the app in the sidebar and the tab, in place of %j', async (engineName) => {
    const { document, sidebarName, stop } = await page({ ok: true }, engineName)
    const titled = async (title: string): Promise<string> => {
      document.title = title
      await Bun.sleep(1)
      return document.title
    }
    expect(sidebarName()).toBe('Oh My BunDSH')
    expect(document.title).toBe('Oh My BunDSH')
    expect(await titled(`Fix the login — ${engineName}`)).toBe('Fix the login — Oh My BunDSH')
    expect(await titled(engineName)).toBe('Oh My BunDSH')
    // Only the name at the end is the engine's. The rest belongs to the session.
    expect(await titled(`${engineName} crashes — ${engineName}`)).toBe(`${engineName} crashes — Oh My BunDSH`)
    expect(await titled('Something else')).toBe('Something else')
    stop()
    expect(await titled(engineName)).toBe(engineName)
  })
})
