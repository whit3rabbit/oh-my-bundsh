/** Uses the sidebar's file tree and diffs with the keyboard, in jsdom, from the engine's own tests. The engine's menu and dialog are stand-ins. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
const plugin = join(import.meta.dir, '../packages/sidebar')
const requireReact = createRequire(join(plugin, 'package.json'))
const React = requireReact('react')
const names = ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'location', 'fetch', 'requestAnimationFrame']
const outer: Record<string, PropertyDescriptor | undefined> = {}
let page: any
let client: any
let root: { render(node: unknown): void, unmount(): void }
/** Every file, and every folder with a slash at the end. */
let files: string[]
let calls: { method: string, path: string, name?: string }[]
/** What is in the trash, and what cannot go there. */
let trash: { id: string, path: string, isDir: boolean, deletedAt: number, held: string[] }[]
let tooLarge: string[]
let opened: string[]
let referenced: string[]
/** How often the row of a path was rendered: the tree asks for its icon each time. */
let rendered: Record<string, number>

const list = (folder: string): object => {
  const below = files.filter(file => file.startsWith(`${folder}/`) && file !== `${folder}/`).map(file => file.slice(folder.length + 1))
  const entries = [...new Set(below.map(name => name.split('/')[0] as string))]
    .map(name => ({ name, path: `${folder}/${name}`, isDir: !below.includes(name), hidden: false, isSymlink: false, broken: false }))
    .sort((a, b) => Number(b.isDir) - Number(a.isDir) || (a.name < b.name ? -1 : 1))
  return { path: folder, entries, truncated: false }
}
const answer = (method: string, { path, paths, name, id, permanent }: { path: string, paths: string[], name: string, id: string, permanent?: boolean }): unknown => {
  if (method === 'fs.trees') return { levels: paths.map(list) }
  if (method === 'fs.trash.list') return { items: trash.map(({ held, ...item }) => item).reverse() }
  if (method.startsWith('fs.trash.')) {
    const item = trash.find(item => item.id === id)!
    trash = trash.filter(other => other !== item)
    if (method === 'fs.trash.restore') files.push(...item.held)
    calls.push({ method, path: item.path })
    return item
  }
  if (!/^fs\.(?:rename|remove|mkdir|createFile)$/.test(method)) return { isRepo: false, entries: [], repositories: [], diff: '' }
  if (method === 'fs.remove' && tooLarge.includes(path) && permanent !== true) throw new Error('trash-unavailable')
  calls.push({ method: permanent === true ? 'for good' : method, path, ...name === undefined ? {} : { name } })
  const target = method === 'fs.rename' ? `${path.slice(0, path.lastIndexOf('/'))}/${name}` : `${path}/${name}`
  if (method === 'fs.rename') files = files.map(file => file === path || file.startsWith(`${path}/`) ? target + file.slice(path.length) : file)
  else if (method === 'fs.remove') {
    const held = files.filter(file => file === path || file.startsWith(`${path}/`))
    files = files.filter(file => !held.includes(file))
    if (permanent === true) return { path }
    trash.push({ id: `id-${path}`, path, isDir: !held.includes(path), deletedAt: Date.now(), held })
    return { path, trashId: `id-${path}` }
  }
  else files.push(method === 'fs.mkdir' ? `${target}/` : target)
  return { path: target }
}

beforeAll(async () => {
  page = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  for (const name of names) {
    outer[name] = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === 'window' ? page : page[name] })
  }
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    try {
      return Response.json({ ok: true, value: answer(new URL(url).pathname.split('/').pop() as string, JSON.parse(init.body)) })
    } catch (error) {
      return Response.json({ ok: false, error: { code: (error as Error).message, message: 'refused' } }, { status: 409 })
    }
  }) as unknown as typeof fetch
  const { outputs } = await Bun.build({
    entrypoints: ['bundsh-test-entry'], format: 'cjs', target: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
    external: ['react', 'react/jsx-runtime', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives/client'],
    plugins: [{ name: 'entry', setup(build) {
      build.onResolve({ filter: /^bundsh-test-entry$/ }, () => ({ path: join(plugin, 'src/client/test-entry.ts'), namespace: 'entry' }))
      build.onResolve({ filter: /^\./, namespace: 'entry' }, ({ path }) => ({ path: Bun.resolveSync(path, join(plugin, 'src/client')) }))
      build.onLoad({ filter: /.*/, namespace: 'entry' }, () => ({ loader: 'ts', contents: `
        export { FileTree } from './explorer/file-tree.tsx'
        export { DiffRows } from './diff/diff-rows.tsx'
        export { TasksTree } from './tasks/tasks-tree.tsx'
        export { TimelineTree } from './timeline/timeline-tree.tsx'
        export { AnchoredPopover } from './shell/anchored-popover.tsx'
        export { FloatingWindow } from './shell/floating-window.tsx'
        export { menuByKey } from './shell/own-focus.ts'
        export { Workbench } from './shell/workbench.tsx'
        export * as layout from './shell/state.ts'
        export { useSelectionPopup } from './sidechat/selection-popup.ts'
        export { useDirectoryWatch } from './explorer/use-dir-watch.ts'
      ` }))
      build.onLoad({ filter: /\.css$/ }, () => ({ loader: 'js', contents: 'export default new Proxy({}, { get: (_, name) => String(name) })' }))
    } }],
  })
  const engine: Record<string, unknown> = new Proxy({
    // One component, as the engine's is: a new one for each access would draw its child anew.
    Tooltip: ({ children }: any) => children,
    Modal: ({ open, children, footer }: any) => open ? React.createElement('div', { role: 'dialog' }, children, footer) : null,
    // Like the engine's, it takes the focus only if asked, and gives it back to the control that it is told.
    Menu: ({ open, items, onSelect, onClose, autoFocus, returnFocus }: any) => {
      React.useEffect(() => { if (open && autoFocus) page.document.querySelector('[role=menuitem]')?.focus() }, [open])
      if (!open) return null
      return React.createElement('div', { role: 'menu', onKeyDown: (event: any) => { if (event.key === 'Escape') { onClose(); returnFocus?.()?.focus() } } },
        items.filter(({ type }: any) => type !== 'separator').map(({ id }: any) => React.createElement('button', {
          key: id, role: 'menuitem', 'data-id': id,
          onClick: () => { onSelect(id); setTimeout(() => { if (page.document.activeElement === page.document.body) returnFocus?.()?.focus() }) },
        })))
    },
  } as Record<string, unknown>, { get: (known, name: string) => known[name] ?? (/^[A-Z]/.test(name) ? ({ children }: { children?: unknown }) => children ?? null : undefined) })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', await outputs[0]!.text())((name: string) => name.startsWith('@deepseek-ai/') ? engine : requireReact(name), module, module.exports)
  client = module.exports
}, 30_000)
afterAll(() => {
  for (const [name, descriptor] of Object.entries(outer)) {
    if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name]
    else Object.defineProperty(globalThis, name, descriptor)
  }
  page.close()
})
beforeEach(() => {
  files = ['/w/dir/a.txt', '/w/dir/b.txt', '/w/one.txt', '/w/two.txt']
  calls = []
  trash = []
  tooLarge = []
  opened = []
  referenced = []
  rendered = {}
  root = requireReact('react-dom/client').createRoot(page.document.body.appendChild(page.document.createElement('div')))
})
afterEach(async () => {
  root.unmount()
  await Bun.sleep(30)
  page.document.body.replaceChildren()
})

const all = (selector: string): any[] => [...page.document.querySelectorAll(selector)]
const active = (): any => page.document.activeElement
const until = async (done: () => unknown): Promise<void> => {
  for (let tries = 0; !done(); tries++) {
    if (tries > 200) throw new Error(`Not reached: ${done}\nFocus: ${active()?.outerHTML.slice(0, 300)}\n${page.document.body.innerHTML.slice(0, 3000)}`)
    await Bun.sleep(5)
  }
  await Bun.sleep(20)
}
/** A key as the browser handles it: on a button, Enter is a click unless a handler took it. */
const press = async (key: string, more: object = {}): Promise<void> => {
  const target = active()
  const free = target.dispatchEvent(new page.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))
  if (free && key === 'Enter' && target.tagName === 'BUTTON') target.click()
  await Bun.sleep(20)
}

describe('the file tree', () => {
  const at = (): string | undefined => active()?.dataset.dshTreePath
  const row = (path: string): any => all('[role=treeitem]').find(element => element.dataset.dshTreePath === path)
  const type = async (value: string): Promise<void> => {
    Object.getOwnPropertyDescriptor(page.HTMLInputElement.prototype, 'value')!.set!.call(active(), value)
    active().dispatchEvent(new page.Event('input', { bubbles: true }))
    await Bun.sleep(20)
  }
  const choose = async (id: string): Promise<void> => {
    await press('F10', { shiftKey: true })
    expect(active().getAttribute('role')).toBe('menuitem')
    all(`[data-id="${id}"]`)[0].focus()
    await press('Enter')
  }
  const show = async (): Promise<void> => {
    const count = (path: string): null => { rendered[path] = (rendered[path] ?? 0) + 1; return null }
    const service = { subscribe: () => () => {}, getFileActions: () => [], fileIcon: count, folderIcon: count }
    const Tree = (): unknown => {
      const [expanded, setExpanded] = React.useState([])
      return React.createElement(client.FileTree, {
        sessionId: 's', cwd: '/w', expanded, revealed, refreshTick: 0, busy: false, service,
        onToggle: (path: string) => setExpanded((now: string[]) => now.includes(path) ? now.filter(open => open !== path) : [...now, path]),
        onOpenFile: (path: string) => { opened.push(path) }, onReferenceFile: (path: string) => { referenced.push(path) }, onUploadRequest: () => {},
      })
    }
    root.render(React.createElement(Tree))
    await until(() => row('/w/two.txt'))
    // As the Tab key does, which jsdom does not know.
    all('[role=tree] [tabindex="0"]')[0].focus()
    await Bun.sleep(20)
  }
  const revealed: string[] = []

  test('is one Tab stop, and the arrow keys go through it', async () => {
    await show()
    const stops = (): string[] => all('[role=tree] *').filter(element => element.tabIndex === 0).map(element => element.dataset.dshTreePath)
    expect(stops()).toEqual(['/w'])
    expect(row('/w/dir').getAttribute('aria-expanded')).toBe('false')
    expect(row('/w/one.txt').hasAttribute('aria-expanded')).toBe(false)
    const visited: (string | undefined)[] = []
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'End', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'End', 'Home']) {
      await press(key)
      visited.push(at())
      expect(stops()).toEqual([at() as string])
    }
    expect(visited).toEqual(['/w', '/w/dir', '/w/dir', '/w/dir/a.txt', '/w/dir/a.txt', '/w/dir/b.txt', '/w/two.txt', '/w/two.txt', '/w/one.txt', '/w/dir/b.txt', '/w/dir', '/w/dir', '/w', '/w', '/w/two.txt', '/w'])
    // The arrows only move. Nothing was opened or selected.
    expect(opened).toEqual([])
    expect(all('[aria-selected=true]')).toEqual([])
  })

  test('says how deep a row is, and whether it is open and selected', async () => {
    await show()
    await press('ArrowDown')
    await press('Enter')
    await until(() => row('/w/dir/a.txt'))
    expect(row('/w/dir').getAttribute('aria-expanded')).toBe('true')
    expect(['/w', '/w/dir', '/w/dir/a.txt'].map(path => row(path).getAttribute('aria-level'))).toEqual(['1', '2', '3'])
    expect(row('/w/one.txt').getAttribute('aria-label')).toBe('one.txt')
    await press('ArrowRight')
    await press('Enter')
    expect(opened).toEqual(['/w/dir/a.txt'])
    await press('Enter', { metaKey: true })
    expect(row('/w/dir/a.txt').getAttribute('aria-selected')).toBe('true')
    await press('End')
    await press('Enter', { shiftKey: true })
    expect(all('[aria-selected=true]').map(element => element.dataset.dshTreePath)).toEqual(['/w/dir/a.txt', '/w/dir/b.txt', '/w/one.txt', '/w/two.txt'])
  })

  test('a key renders only the two rows that it concerns', async () => {
    await show()
    rendered = {}
    await press('End')
    expect(rendered).toEqual({ '/w': 1, '/w/two.txt': 1 })
    rendered = {}
    await press('ArrowUp')
    expect(rendered).toEqual({ '/w/two.txt': 1, '/w/one.txt': 1 })
  })

  test('the menu opens by key and by button, and gives the focus back', async () => {
    await show()
    await press('End')
    await press('F10', { shiftKey: true })
    expect(active().getAttribute('role')).toBe('menuitem')
    await press('Escape')
    expect(at()).toBe('/w/two.txt')
    await choose('reference')
    expect(referenced).toEqual(['/w/two.txt'])
    expect(at()).toBe('/w/two.txt')
    row('/w/one.txt').querySelector('[aria-haspopup=menu]').click()
    await until(() => active().getAttribute('role') === 'menuitem')
    await press('Escape')
    expect(at()).toBe('/w/one.txt')
    // The menu key of Windows and Linux: the browser sends the event of a right click.
    await press('ContextMenu')
    active().dispatchEvent(new page.MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    await until(() => active().getAttribute('role') === 'menuitem')
    await press('Escape')
    expect(at()).toBe('/w/one.txt')
  })

  test('a right click keeps its menu as it was', async () => {
    await show()
    row('/w/one.txt').dispatchEvent(new page.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    await until(() => all('[role=menu]').length)
    expect(all('[data-id=reference]')).toEqual([])
    expect(active().getAttribute('role')).not.toBe('menuitem')
  })

  test('what was created or renamed gets the focus, and Escape goes back', async () => {
    await show()
    await choose('new-file')
    await type('zero.txt')
    await press('Enter')
    await until(() => at() === '/w/zero.txt')
    await choose('rename')
    await type('no.txt')
    await press('Escape')
    expect(at()).toBe('/w/zero.txt')
    await choose('rename')
    await type('new.txt')
    await press('Enter')
    await until(() => at() === '/w/new.txt')
    await press('Home')
    await press('ArrowDown')
    await choose('new-folder')
    await type('inner')
    await press('Enter')
    await until(() => at() === '/w/dir/inner')
    expect(calls).toEqual([
      { method: 'fs.createFile', path: '/w', name: 'zero.txt' },
      { method: 'fs.rename', path: '/w/zero.txt', name: 'new.txt' },
      { method: 'fs.mkdir', path: '/w/dir', name: 'inner' },
    ])
  })

  test('a new row does not take the focus from a user who went on', async () => {
    await show()
    await choose('new-file')
    await type('zero.txt')
    void press('Enter')
    await Promise.resolve()
    row('/w/two.txt').focus()
    await until(() => row('/w/zero.txt'))
    expect(at()).toBe('/w/two.txt')
  })

  test('after a deletion, the focus is on the next row of the folder, or else on the one above', async () => {
    await show()
    const remove = async (): Promise<void> => {
      const path = at()
      await choose('delete')
      await until(() => all('[role=dialog]').length)
      all('[role=dialog] button').at(-1).click()
      await until(() => !row(path as string) && row('/w/dir') && at())
    }
    await press('End')
    await press('ArrowUp')
    await remove()
    expect(at()).toBe('/w/two.txt')
    await remove()
    expect(at()).toBe('/w/dir')
    expect(calls.map(({ path }) => path)).toEqual(['/w/one.txt', '/w/two.txt'])
  })

  const button = (name: string): any => all('button').find(element => (element.getAttribute('aria-label') ?? element.textContent) === name)
  const use = async (name: string): Promise<void> => {
    button(name).focus()
    await press('Enter')
  }
  const said = (): string[] => all('[role=status]').map(element => element.textContent)
  const confirm = async (): Promise<void> => {
    await until(() => all('[role=dialog]').length)
    all('[role=dialog] button').at(-1).focus()
    await press('Enter')
  }

  test('what was deleted comes back with the keyboard, and the focus is on it', async () => {
    await show()
    // There before there is anything to say, or a screen reader would miss it.
    expect(said()).toEqual([''])
    await press('End')
    await choose('delete')
    await confirm()
    await until(() => !row('/w/two.txt') && at() === '/w/one.txt')
    expect(said()).toEqual(['Moved "two.txt" to the trash.'])
    await use('Restore')
    await until(() => at() === '/w/two.txt')
    expect(said()).toEqual(['Restored "two.txt".'])
    expect(button('Restore')).toBeUndefined()
    await use('Dismiss')
    expect(said()).toEqual([''])
    expect(at()).toBe('/w/two.txt')
  })

  test('a selection comes back with one key', async () => {
    await show()
    await press('ArrowDown')
    await press('Enter', { metaKey: true })
    await press('End')
    await press('Enter', { metaKey: true })
    await use('Delete selected')
    await confirm()
    await until(() => !row('/w/dir') && !row('/w/two.txt'))
    expect(said()).toEqual(['Moved 2 items to the trash.'])
    await use('Restore')
    await until(() => row('/w/dir') && row('/w/two.txt') && at())
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(['fs.remove /w/dir', 'fs.remove /w/two.txt', 'fs.trash.restore /w/dir', 'fs.trash.restore /w/two.txt'])
  })

  test('what cannot go to the trash is deleted only after a second question', async () => {
    tooLarge = ['/w/dir', '/w/one.txt']
    await show()
    await press('ArrowDown')
    await press('Enter', { metaKey: true })
    await press('End')
    await press('Enter', { shiftKey: true })
    await use('Delete selected')
    await confirm()
    await until(() => button('Delete permanently'))
    expect(calls.map(({ path }) => path)).toEqual(['/w/two.txt'])
    expect(all('[role=dialog]')[0].textContent).toContain('cannot be undone')
    await use('Cancel')
    expect(files).toContain('/w/dir/a.txt')
    expect(all('[aria-selected=true]').map(element => element.dataset.dshTreePath)).toEqual(['/w/dir', '/w/one.txt'])
    await use('Delete selected')
    await confirm()
    await until(() => button('Delete permanently'))
    await use('Delete permanently')
    await until(() => !row('/w/dir') && !row('/w/one.txt') && at())
    expect(calls.slice(1).map(({ method, path }) => `${method} ${path}`)).toEqual(['for good /w/dir', 'for good /w/one.txt'])
  })

  test('the list of what was deleted works with the keyboard, and asks before it deletes for good', async () => {
    await show()
    for (const path of ['/w/two.txt', '/w/one.txt']) {
      await press('End')
      await choose('delete')
      await confirm()
      await until(() => files.length + trash.length === 4 && !all('[role=dialog]').length && at() && at() !== path)
    }
    await press('Home')
    await choose('trash')
    await until(() => button('Restore: one.txt'))
    await use('Delete permanently: one.txt')
    expect(active().getAttribute('aria-label')).toBe('Cancel: one.txt')
    expect(page.document.getElementById(active().getAttribute('aria-describedby')).textContent).toContain('cannot be undone')
    await press('Enter')
    expect(active().getAttribute('aria-label')).toBe('Delete permanently: one.txt')
    expect(trash).toHaveLength(2)
    await press('Enter')
    await use('Delete permanently: one.txt')
    await until(() => active()?.getAttribute('aria-label') === 'Restore: two.txt')
    expect(said()).toContain('Permanently deleted "one.txt".')
    await press('Enter')
    await until(() => row('/w/two.txt') && !button('Restore: two.txt'))
    expect(active().getAttribute('role')).toBe('group')
    expect(trash).toEqual([])
    await use('Close')
    expect(all('[role=dialog]')).toEqual([])
  })

  test('without the row that had the focus, the Tab key still gets in', async () => {
    await show()
    await press('ArrowDown')
    await press('ArrowRight')
    await press('ArrowRight')
    row('/w/dir').click()
    await until(() => !row('/w/dir/a.txt'))
    expect(all('[role=tree] [tabindex="0"]').map(element => element.dataset.dshTreePath)).toEqual(['/w/dir'])
  })
})

test('the file tree shows the new folder when the session moves to another one', async () => {
  const service = { subscribe: () => () => {}, getFileActions: () => [], fileIcon: () => null, folderIcon: () => null }
  const show = (sessionId: string, cwd: string | undefined): void => {
    root.render(React.createElement(client.FileTree, {
      sessionId, cwd, expanded: [], revealed: [], refreshTick: 0, busy: false, service,
      onToggle: () => {}, onOpenFile: () => {}, onReferenceFile: () => {}, onUploadRequest: () => {},
    }))
  }
  const paths = (): string[] => all('[role=treeitem]').map(element => element.dataset.dshTreePath)
  // The folder can come late, change, and stay the same for another session.
  show('s', undefined)
  await Bun.sleep(20)
  show('s', '/w')
  await until(() => paths().includes('/w/one.txt'))
  show('s', '/w/dir')
  await until(() => paths().includes('/w/dir/a.txt'))
  expect(paths()).not.toContain('/w/one.txt')
  files.push('/w/dir/c.txt')
  show('other', '/w/dir')
  await until(() => paths().includes('/w/dir/c.txt'))
})

test('a folder that the host could not watch is asked for again once another one is collapsed', async () => {
  const sent: string[] = []
  let socket: any
  class FakeSocket {
    static readonly OPEN = 1
    readyState = 0
    constructor() { socket = this }
    send(text: string): void { const { op, path } = JSON.parse(text); sent.push(`${op} ${path}`) }
    close(): void {}
  }
  const before = globalThis.WebSocket
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
  try {
    const onStale = (): void => {}
    const Watch = ({ dirs }: { dirs: string[] }): null => { client.useDirectoryWatch({ sessionId: 's', root: '/w', dirs, onStale }); return null }
    const show = async (dirs: string[]): Promise<void> => { root.render(React.createElement(Watch, { dirs })); await Bun.sleep(20) }
    const say = (frame: object): void => { socket.onmessage({ data: JSON.stringify(frame) }) }
    await show(['/w/a', '/w/b'])
    socket.readyState = 1
    socket.onopen()
    expect(sent.splice(0)).toEqual(['watch /w', 'watch /w/a', 'watch /w/b'])
    say({ dir: '/w', ok: true })
    say({ dir: '/w/a', ok: true })
    say({ dir: '/w/b', ok: false })
    await show(['/w/b'])
    expect(sent.splice(0).sort()).toEqual(['unwatch /w/a', 'unwatch /w/a', 'watch /w/b'])
    // The answer comes only after the folder was collapsed, and then it is opened again.
    await show([])
    say({ dir: '/w/b', ok: true })
    sent.length = 0
    await show(['/w/b'])
    expect(sent).toEqual(['watch /w/b'])
  } finally {
    globalThis.WebSocket = before
  }
})

describe('a diff', () => {
  const long = 'x'.repeat(200)
  const context = (from: number, count: number, text = 'line'): object[] => Array.from({ length: count }, (_, index) => ({ kind: 'context', text, oldLine: from + index, newLine: from + index }))
  const show = async (props: object): Promise<void> => {
    root.render(React.createElement(client.DiffRows, props))
    await until(() => all('.rows').length)
  }
  const fold = (): any => all('.foldRow button')[0]

  test('shows and hides the hidden lines with one button, which keeps the focus', async () => {
    let resolve: (rows: object[]) => void = () => {}
    await show({
      segments: [{ kind: 'hunk', rows: context(1, 2) }, { kind: 'fold', count: 20 }],
      resolveFold: () => new Promise((done) => { resolve = done }),
    })
    const button = fold()
    button.focus()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await press('Enter')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    resolve(context(3, 20))
    await until(() => all('.row').length === 22)
    expect(active()).toBe(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.textContent).toBe('Collapse 20 lines')
    await press('Enter')
    expect(all('.row').length).toBe(2)
    expect(active()).toBe(button)
    // A click beside the button still works.
    button.parentElement.click()
    await until(() => all('.row').length === 22)
  })

  test('keeps the focus when the hidden lines cannot be read', async () => {
    await show({ segments: [{ kind: 'fold', count: 20 }], resolveFold: async () => { throw new Error('gone') } })
    const button = fold()
    button.focus()
    await press('Enter')
    await until(() => button.textContent === 'Context unavailable')
    expect(active()).toBe(button)
  })

  test('opens long lines, with one Tab stop for all of them', async () => {
    await show({ segments: [{ kind: 'hunk', rows: [...context(1, 1), ...context(2, 3, long)] }] })
    const buttons = all('.lineButton')
    expect(buttons.map(button => [button.tabIndex, button.getAttribute('aria-label')])).toEqual([[0, 'Whole line 2'], [-1, 'Whole line 3'], [-1, 'Whole line 4']])
    buttons[0].focus()
    await press('ArrowDown')
    expect(active()).toBe(buttons[1])
    await press('Enter')
    expect(all('.row').map(row => row.dataset.folded)).toEqual([undefined, 'true', undefined, 'true'])
    expect(buttons[1].getAttribute('aria-expanded')).toBe('true')
    all('.row')[2].click()
    await until(() => all('.row')[2].dataset.folded === 'true')
  })

  test('a long line among shown lines opens without hiding them', async () => {
    await show({ segments: [{ kind: 'fold', count: 9, rows: context(1, 9, long) }] })
    fold().focus()
    await press('Enter')
    all('.lineButton')[0].focus()
    await press('Enter')
    expect(all('.row').length).toBe(9)
    expect(all('.row')[0].dataset.folded).toBeUndefined()
  })
})

describe('the trees of Tasks and Timeline', () => {
  const nothing = (): void => {}
  const noted = (what: string) => (id: unknown): void => { calls.push({ method: what, path: String((id as { id?: string }).id ?? id) }) }
  const node = { weightShare: 0, hasEqualSiblingWeights: true, effectivePriority: null, estimatedRemainingMs: null, count: 0, previews: [] }
  const task = (id: string, title: string): object => ({ id, title, note: '', mode: 'serial' })
  const trees: [string, string, () => unknown][] = [
    ['Tasks', '[data-tasks-row]', () => React.createElement(client.TasksTree, {
      nodes: [
        { kind: 'workflow', id: 'a', parentId: '', depth: 0, run: { name: 'First', status: 'running', phases: [], agents: [], logs: [] } },
        { kind: 'fold', foldKind: 'done', id: 'below', parentId: 'a', depth: 1, count: 1, doneCount: 1, idleCount: 0, errorCount: 0, memberIds: ['x'], previews: ['x'] },
      ],
      folded: false, collapsedIds: new Set(), mode: 'tree', onToggleCollapse: noted('fold'), onWorkflowInfo: noted('open'), onExpandGroup: noted('expand'),
      onCollapseAll: nothing, onExpandAll: nothing, onNodeInfo: nothing, onOpenTask: nothing, onToggleFold: nothing, onModeChange: nothing,
    })],
    ['Timeline', '[data-timeline-row]', () => React.createElement(client.TimelineTree, {
      treeId: 't', decimals: 0, onSelectTarget: ({ task: id }: { task: string }) => { noted('open')(id) }, onToggleCollapse: noted('fold'), onExpandGroup: noted('expand'),
      nodes: [
        { ...node, kind: 'task', id: 'a', depth: 1, isGroup: true, collapsed: false, task: task('a', 'First'), measure: { status: 'active', progress: 0.5 } },
        { ...node, kind: 'fold', id: 'below', parentId: 'a', depth: 2, count: 1, previews: ['x'] },
      ],
    })],
  ]
  test.each(trees)('%s: a button in a row keeps its own keys', async (_name, rows, tree) => {
    root.render(tree())
    await until(() => all(rows).length === 2)
    const [first, second] = all(rows)
    first.focus()
    await press('Enter')
    expect(calls).toEqual([{ method: 'open', path: 'a' }])
    calls = []
    first.querySelector('button').focus()
    await press('Enter')
    expect(calls).toEqual([{ method: 'fold', path: 'a' }])
    // From the button, the arrow keys go on from its row.
    await press('ArrowDown')
    expect(active()).toBe(second)
  })

  test.each(trees)('%s: is one Tab stop, with the buttons of its row', async (_name, rows, tree) => {
    const stops = (): any[] => all('[role=tree] *').filter(element => element.tabIndex === 0).map(element => element.closest(rows))
    root.render(tree())
    await until(() => all(rows).length === 2)
    const [first, second] = all(rows)
    const buttons = first.querySelectorAll('button').length
    expect(buttons).toBeGreaterThan(0)
    expect(stops()).toEqual(Array(buttons + 1).fill(first))
    first.focus()
    await press('ArrowDown')
    expect(new Set(stops())).toEqual(new Set([second]))
    // Also after it was drawn again, and after the keyboard left.
    active().blur()
    root.render(tree())
    await Bun.sleep(30)
    expect(new Set(stops())).toEqual(new Set([second]))
  })
})

describe('windows and menus', () => {
  const open = (kind: string, more: object, closed = false): unknown => React.createElement('div', null,
    React.createElement('button', { id: 'opener' }), React.createElement('input', { id: 'field' }),
    closed ? null : React.createElement(client[kind], { onClose: () => {}, title: 'Log', anchor: page.document.body, ...more }, React.createElement('button', null, 'Inside')))
  const start = async (kind: string, more: object, from: string): Promise<void> => {
    root.render(open(kind, more, true))
    await until(() => all('#opener')[0])
    all(from)[0].focus()
    root.render(open(kind, more))
    await until(() => page.document.body.textContent.includes('Inside'))
  }

  test.each([['FloatingWindow', {}], ['AnchoredPopover', { label: 'Log' }]] as const)('%s takes the keyboard and gives it back', async (kind, more) => {
    await start(kind, more, '#opener')
    expect(active().getAttribute('role')).toBe('dialog')
    expect(active().getAttribute('aria-label')).toBe('Log')
    root.render(open(kind, more, true))
    await until(() => active() === all('#opener')[0])
  })

  test('the arrow keys on its title move a window, and with Shift they resize it', async () => {
    await start('FloatingWindow', { initialSize: { width: 400, height: 300 } }, '#opener')
    const box = (): number[] => ['left', 'top', 'width', 'height'].map(side => Number.parseFloat(all('[role=dialog]')[0].style[side]))
    const [left, top, width, height] = box() as [number, number, number, number]
    all('[role=dialog] [role=group]')[0].focus()
    // It opens at the left edge, and stays in the window.
    await press('ArrowLeft')
    expect(box()[0]).toBe(left)
    await press('ArrowRight')
    await press('ArrowDown')
    expect(box()).toEqual([left + 24, top + 24, width, height])
    await press('ArrowLeft', { shiftKey: true })
    await press('ArrowDown', { shiftKey: true })
    expect(box()).toEqual([left + 24, top + 24, width - 24, height + 24])
    await press('ArrowRight', { altKey: true })
    expect(box()[0]).toBe(left + 24)
  })

  test('Alt+F10 goes into the menu of selected text, and Escape goes back', async () => {
    const Editor = (): unknown => {
      const controls = client.useSelectionPopup({ getSurface: () => null, onCommit: () => {} })
      return React.createElement('div', null,
        React.createElement('button', { id: 'text', onClick: () => controls.show('x', 100, 100) }),
        controls.popup && React.createElement('div', { ref: controls.popupRef }, React.createElement('button', { id: 'first' })))
    }
    root.render(React.createElement(Editor))
    await until(() => all('#text')[0])
    all('#text')[0].focus()
    await press('F10', { altKey: true })
    expect(active().id).toBe('text')
    await press('Enter')
    await press('F10', { altKey: true })
    expect(active().id).toBe('first')
    await press('Escape')
    expect([active().id, all('#first').length]).toEqual(['text', 0])
    // The button that had the focus can be gone before the menu closes.
    await press('Enter')
    await press('F10', { altKey: true })
    all('#first')[0].blur()
    await press('Escape')
    expect(active().id).toBe('text')
  })

  test('a window does not take the keyboard out of a field, and a card on hover takes it from nowhere', async () => {
    await start('FloatingWindow', {}, '#field')
    expect(active().id).toBe('field')
    root.render(open('FloatingWindow', {}, true))
    await start('AnchoredPopover', {}, '#opener')
    expect(active().id).toBe('opener')
    expect(all('[role=dialog]')).toEqual([])
  })

  test('Shift+F10 opens what a right click opens', async () => {
    let opened = 0
    root.render(React.createElement('button', { id: 'row', onKeyDown: client.menuByKey, onContextMenu: () => { opened++ } }))
    await until(() => all('#row')[0])
    all('#row')[0].focus()
    await press('F10')
    expect(opened).toBe(0)
    await press('F10', { shiftKey: true })
    expect(opened).toBe(1)
  })
})

describe('the bottom panel', () => {
  let state: any
  const panes = (): string[][] => client.layout.allLeaves(state.bottomSplits).map((leaf: any) => leaf.tabs.map((tab: any) => tab.id))
  const start = async (): Promise<void> => {
    const leaf = { kind: 'leaf', id: 'p', active: 'a', tabs: ['a', 'b', 'c'].map(id => ({ id, type: 'x', title: id })) }
    const App = (): unknown => {
      const [now, set] = React.useState({ bottomSplits: leaf, activePane: 'p', expanded: [] })
      state = now
      return React.createElement(client.Workbench, {
        state: now, newTabOptions: [], onNewTab: () => {}, renderTab: () => null,
        actions: {
          closeTab: () => {}, activateTab: () => {}, focusPane: () => {},
          moveTabToEdge: ({ paneId, tabId }: any, to: string, zone: string) => { set((before: any) => client.layout.moveTabToEdge(before, paneId, tabId, to, zone)) },
          moveTabBefore: ({ paneId, tabId }: any, to: string, before: string) => {
            set((old: any) => client.layout.moveTab(old, paneId, tabId, to, client.layout.leafWithTab(old.bottomSplits, before).tabs.findIndex((tab: any) => tab.id === before)))
          },
          resizeSplit: (id: string, index: number, by: number) => { set((before: any) => client.layout.resizeSplitIn(before, id, index, by)) },
        },
      })
    }
    root.render(React.createElement(App))
    await until(() => all('[role=tab]').length === 3)
  }
  const choose = async (tab: string, id: string): Promise<void> => {
    all('[role=tab]').find(element => element.id.endsWith(`-${tab}`)).focus()
    await press('F10', { shiftKey: true })
    all(`[data-id="${id}"]`)[0].click()
    await until(() => active()?.id.endsWith(`-${tab}`))
  }

  test('the menu of a tab moves it, and the keyboard stays on it', async () => {
    await start()
    await choose('a', 'moveRight')
    expect(panes()).toEqual([['b', 'a', 'c']])
    await choose('a', 'moveRight')
    expect(panes()).toEqual([['b', 'c', 'a']])
    await choose('c', 'moveLeft')
    expect(panes()).toEqual([['c', 'b', 'a']])
    await press('F10', { shiftKey: true })
    expect(all('[data-id=nextPane]')).toEqual([])
    await press('Escape')
    await choose('b', 'splitRight')
    expect(panes()).toEqual([['c', 'a'], ['b']])
    await choose('b', 'nextPane')
    expect(panes()).toEqual([['c', 'a', 'b']])
  })

  test('the arrow keys move the line between two panes', async () => {
    await start()
    await choose('b', 'splitRight')
    const [line] = all('[role=separator]')
    expect([line.tabIndex, line.getAttribute('aria-orientation'), line.getAttribute('aria-valuenow')]).toEqual([0, 'vertical', '50'])
    line.focus()
    await press('ArrowRight')
    await press('ArrowRight')
    expect(line.getAttribute('aria-valuenow')).toBe('60')
    // Not its direction
    await press('ArrowUp')
    await press('ArrowLeft')
    expect(line.getAttribute('aria-valuenow')).toBe('55')
  })
})
