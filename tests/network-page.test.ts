/** Uses the committed browser half of the network plugin in jsdom, with a stand-in for the engine. */
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown
interface Registration { name: string; key?: string; id?: string; inject?: () => object }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const slots = new Map<string, { options: Registration; component: Component }>()
const selected: string[] = []
let window: Window & typeof globalThis

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node })
  const React = requireReact('react')
  const primitives = {
    Tooltip: ({ children }: Record<string, unknown>) => children,
    IconGlobeOutlineRegular: ({ size }: Record<string, unknown>) => React.createElement('svg', { width: size }),
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'network/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    layout: { selectPanel: (id: string) => { selected.push(id) } },
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: (options: Registration, component: Component) => { slots.set(options.name, { options, component }) },
    },
  })
})
afterAll(() => {
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})

test('is an icon at the foot of the sidebar that opens the page, and no row among the pages', async () => {
  expect([...slots.keys()].sort()).toEqual(['main', 'sidebar.footer.action'])
  const { options, component } = slots.get('sidebar.footer.action')!
  const root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  const show = async (wide: boolean, activePanelId: string | null): Promise<HTMLButtonElement> => {
    root.render(requireReact('react').createElement(component, {
      ...options.inject!(), wide, usePanelInfo: (select: (info: object) => unknown) => select({ activePanelId }),
    }))
    await Bun.sleep(20)
    return window.document.querySelector('button')!
  }
  const button = await show(true, null)
  // The icon has no text beside it, in either width.
  expect([button.getAttribute('aria-label'), button.textContent, button.getAttribute('aria-current')]).toEqual(['Network', '', null])
  button.click()
  expect(selected).toEqual([slots.get('main')!.options.key!])
  expect((await show(false, slots.get('main')!.options.key!)).getAttribute('aria-current')).toBe('page')
  root.unmount()
})
