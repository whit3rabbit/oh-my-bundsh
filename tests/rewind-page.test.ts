/** The button and panel of `/undo` below an answer, in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { packages } from './helpers.ts'

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const React = requireReact('react')
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))

let window: Window & typeof globalThis
let root: { render(node: unknown): void; unmount(): void }
let RewindTail: unknown
let undone: boolean
/** What a click on Undo gets. */
let undo: () => Promise<Response>

beforeAll(async () => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    fetch: async (url: string) => {
      if (url.includes('/turn?')) return Response.json({ undone })
      if (url.includes('/files?')) return Response.json({ undone, files: [{ index: 0, path: 'a.txt', action: 'restore' }], omitted: 0, again: { attachments: false } })
      return undo()
    },
  })
  const { outputs } = await Bun.build({
    entrypoints: [join(packages, 'commands/src/client/RewindTail.tsx')], format: 'cjs', target: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
    external: ['react', 'react/jsx-runtime', '@deepseek-ai/*'],
    plugins: [{ name: 'css', setup(build) { build.onLoad({ filter: /\.css$/ }, () => ({ loader: 'js', contents: 'export default {}' })) } }],
  })
  const engine = { Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }) }
  const module = { exports: {} as { RewindTail?: unknown } }
  new Function('require', 'module', 'exports', await outputs[0]!.text())((name: string) => name.startsWith('@deepseek-ai/') ? engine : requireReact(name), module, module.exports)
  RewindTail = module.exports.RewindTail
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})
beforeEach(() => {
  undone = false
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
})
afterEach(() => {
  root.unmount()
  window.document.body.replaceChildren()
})

const refuse = async (): Promise<Response> => Response.json({ error: 'A turn is running.' }, { status: 409 })
const said = (): string => window.document.querySelector('[role=status]')?.textContent ?? ''
const buttons = (): HTMLButtonElement[] => [...window.document.querySelectorAll('button')]
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${window.document.body.textContent}`)
}
/** Opens the panel, which then has the button that opens it, Undo, and Undo and try again. */
const open = async (again = async (): Promise<void> => {}): Promise<void> => {
  const turn = { end: {}, data: new Map([['deliverables', { changes: { seq: 1 } }]]) }
  root.render(React.createElement(RewindTail, { turn, session: 's', again }))
  ;(await until(() => buttons()[0])).click()
  await until(() => buttons().length === 3 && !buttons()[1]!.disabled)
}

test('says why an undo was refused', async () => {
  undo = refuse
  await open()
  buttons()[1]!.click()
  await until(() => said() === 'A turn is running.')
})

test('says why the turn could not be sent again after the undo', async () => {
  undo = async () => { undone = true; return Response.json({ done: ['a.txt'], failed: [], lostExecutable: [] }) }
  await open(async () => { throw new Error('No new session.') })
  buttons()[2]!.click()
  await until(() => said() === 'No new session.')
})

test('the button below the answer is right also when the panel was closed during the undo', async () => {
  let finish = (): void => {}
  undo = async () => {
    await new Promise<void>((resolve) => { finish = resolve })
    undone = true
    return Response.json({ done: ['a.txt'], failed: [], lostExecutable: [] })
  }
  await open()
  const label = buttons()[0]!.textContent
  buttons()[1]!.click()
  await Bun.sleep(20)
  buttons()[0]!.click()
  await until(() => buttons().length === 1)
  finish()
  await until(() => buttons()[0]!.textContent !== label)
})
