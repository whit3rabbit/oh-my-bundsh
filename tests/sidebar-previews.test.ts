/** The previews show files that anyone may have written, in the page of the app. This runs their code in jsdom, from the engine's own tests. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fakeIndexedDB } from './fixtures/fake-indexeddb.ts'
import { inlineableMedia, inlineHtmlDocument } from '../packages/sidebar/src/client/editor/html-preview-inline.ts'

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(['window', 'document', 'DOMParser'].map(name => [name, globals[name]]))
let sanitize: (source: string) => string

beforeAll(async () => {
  const { window } = new JSDOM('')
  Object.assign(globals, { window, document: window.document, DOMParser: window.DOMParser })
  // DOMPurify looks for the window once, when it loads.
  sanitize = (await import('../packages/sidebar/src/client/editor/markdown-sanitize.ts')).sanitizeMarkdownHtml
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})

test('raw HTML in Markdown cannot lay itself over the app', () => {
  expect(sanitize('<div style="position:fixed;inset:0" class="overlay">text</div>')).toBe('<div>text</div>')
  expect(sanitize('<svg><rect style="position:fixed" class="overlay" width="1"></rect></svg>')).toBe('<svg><rect width="1"></rect></svg>')
  // What a README uses for its layout.
  const readme = '<p align="center"><a id="top"></a><img width="50" height="50" alt="logo" src="logo.png"></p>'
  expect(sanitize(readme)).toBe(readme)
  expect(sanitize('<details open=""><summary>more</summary><kbd>x</kbd></details>')).toBe('<details open=""><summary>more</summary><kbd>x</kbd></details>')
})

describe('the HTML preview', () => {
  const files: Record<string, [string, string]> = {
    'css/site.css': ['text/css', '@import "more.css"; body { background: url(img/red.png) }'],
    'css/more.css': ['text/css', 'p { margin: 0 }'],
    'css/img/red.png': ['image/png', 'red'],
    'logo.png': ['image/png', 'logo'],
    'app.js': ['text/javascript', 'run()'],
  }
  const page = '<link rel="stylesheet" href="css/site.css"><img src="logo.png"><img src="../above.png"><img src="/sidebar/file?path=x"><script src="app.js"></script><script defer src="app.js"></script>'
  const build = async (root: string): Promise<{ html: string, asked: string[] }> => {
    const folder = `${root}sidebar/html/session/work/site/`
    const asked: string[] = []
    const html = await inlineHtmlDocument(page, `${folder}index.html`, async (url) => {
      asked.push(url)
      const [mediaType, text] = files[url.slice(folder.length)] ?? []
      return mediaType === undefined ? undefined : { mediaType, bytes: new TextEncoder().encode(text) }
    }, `${new URL(root).pathname}sidebar/html/`)
    return { html, asked: asked.map(url => url.slice(folder.length)).sort() }
  }

  for (const root of ['http://127.0.0.1:1/', 'https://example.invalid/proxy/3080/', 'dsh-app://app/']) {
    test(`carries its own files, and asks for none outside its folder: ${root}`, async () => {
      const { html, asked } = await build(root)
      expect(asked).toEqual(Object.keys(files).sort())
      expect(html).toContain('p { margin: 0 }')
      expect(html).toContain(`url("data:image/png;base64,${btoa('red')}")`)
      expect(html).toContain(`<img src="data:image/png;base64,${btoa('logo')}">`)
      expect(html).toContain('<script>run()</script>')
      // Inline, it would run before the document is there.
      expect(html).toContain(`<script defer="" src="data:text/javascript;base64,${btoa('run()')}"></script>`)
      expect(html).toContain('src="../above.png"')
    })
  }

  // The scripts of the page can read what it is given.
  test('is given what a page shows or runs, not data', () => {
    for (const type of ['text/css', 'text/javascript', 'image/svg+xml', 'font/woff2', 'video/mp4']) expect(inlineableMedia(type)).toBe(true)
    for (const type of ['application/octet-stream', 'application/json', 'application/pdf', 'text/html', '']) expect(inlineableMedia(type)).toBe(false)
  })
})

// The real components, compiled as for the browser. Of the engine, only its buttons, dialogs and icons are stand-ins.
describe('files that are open while they change', () => {
  const plugin = join(import.meta.dir, '../packages/sidebar')
  const requireReact = createRequire(join(plugin, 'package.json'))
  const React = requireReact('react')
  const scope = { sessionId: 's', cwd: '/w' }
  const names = [
    'window', 'Window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'NodeFilter', 'Range', 'MutationObserver', 'DOMParser',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'location', 'fetch',
  ]
  const outer: Record<string, PropertyDescriptor | undefined> = {}
  let page: any
  let client: any
  let root: { render(node: unknown): void, unmount(): void }
  let files: Record<string, { content: string, mtimeMs: number }>
  /** What the page asked the host to change. */
  let asked: { method: string, path: string, body: string }[]

  const answer = (method: string, body: string, query: URLSearchParams): unknown => {
    if (method === 'write') {
      const path = query.get('path') as string
      asked.push({ method, path, body })
      const file = files[path]
      if (file === undefined || String(file.mtimeMs) !== query.get('expectedMtimeMs')) return new Error('fs-conflict')
      files[path] = { content: body, mtimeMs: file.mtimeMs + 100 }
      return { ok: true, mtimeMs: file.mtimeMs + 100 }
    }
    const { path, paths } = JSON.parse(body) as { path: string, paths: string[] }
    if (method === 'fs.read') return { kind: 'text', size: 1, ...files[path] }
    if (method === 'fs.trees') {
      return { levels: paths.map((folder) => {
        const below = Object.keys(files).filter(file => file.startsWith(`${folder}/`)).map(file => file.slice(folder.length + 1))
        const entries = [...new Set(below.map(name => name.split('/')[0] as string))].sort()
          .map(name => ({ name, path: `${folder}/${name}`, isDir: !below.includes(name), hidden: false, isSymlink: false, broken: false }))
        return { path: folder, entries, truncated: false }
      }) }
    }
    if (method === 'fs.remove') {
      asked.push({ method, path, body: '' })
      const gone = Object.keys(files).filter(file => file === path || file.startsWith(`${path}/`))
      if (gone.length === 0) return new Error('ENOENT')
      for (const file of gone) delete files[file]
      return { path }
    }
    return { isRepo: false, entries: [], repositories: [], diff: '' }
  }
  const until = async (done: () => unknown): Promise<void> => {
    for (let tries = 0; !done(); tries++) {
      if (tries > 200) throw new Error(`Not reached: ${done}\n${page.document.body.innerHTML.slice(0, 2000)}`)
      await Bun.sleep(10)
    }
    // For the effects that follow.
    await Bun.sleep(30)
  }
  const view = (): any => client.EditorView.findFromDOM(page.document.querySelector('.cm-editor'))
  const text = (): string => view().state.doc.toString()
  const type = (insert: string): void => view().dispatch({ changes: { from: 0, insert } })
  const drafts = (): Record<string, string> => Object.fromEntries(Object.keys(page.localStorage).filter(key => key.includes(':draft:'))
    .map(key => [key.split('::')[1], JSON.parse(page.localStorage.getItem(key)).text]))
  const prefs = { pluginSettings: {}, explorerExclude: [], editorExplorer: true, editorGitGutter: false }
  const store = { subscribe: () => () => {}, getSnapshot: () => ({ prefs }), getPrefs: () => prefs, tabOpen: () => true }

  beforeAll(async () => {
    page = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
    for (const name of names) {
      outer[name] = Object.getOwnPropertyDescriptor(globalThis, name)
      const value = name === 'window' ? page : page[name]
      Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: /^(?:get|request|cancel)/.test(name) ? value.bind(page) : value })
    }
    page.confirm = () => true
    page.Range.prototype.getClientRects = () => []
    page.Range.prototype.getBoundingClientRect = () => page.document.body.getBoundingClientRect()
    globals.fetch = async (url: string, init: { body: string }) => {
      const { pathname, searchParams } = new URL(url)
      const result = answer(pathname.split('/').pop() as string, init.body, searchParams)
      return Response.json(result instanceof Error ? { ok: false, error: { code: result.message, message: result.message } } : { ok: true, value: result })
    }
    const entry = 'bundsh-test-entry'
    const { outputs } = await Bun.build({
      entrypoints: [entry], format: 'cjs', target: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
      external: ['react', 'react/jsx-runtime', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives/client'],
      plugins: [{ name: 'entry', setup(build) {
        build.onResolve({ filter: /^bundsh-test-entry$/ }, () => ({ path: join(plugin, 'src/client/test-entry.ts'), namespace: 'entry' }))
        build.onResolve({ filter: /^[.@]/, namespace: 'entry' }, ({ path }) => ({ path: Bun.resolveSync(path, join(plugin, 'src/client')) }))
        build.onLoad({ filter: /.*/, namespace: 'entry' }, () => ({ loader: 'ts', contents: `
          export { EditorView } from '@codemirror/view'
          export { undo } from '@codemirror/commands'
          export { language } from '@codemirror/language'
          export { TextEditor } from './editor/text-editor.tsx'
          export { EditorHost } from './editor/editor-host.tsx'
          export { FileTree } from './explorer/file-tree.tsx'
          export { retargetPathTabs } from './explorer/tree-mutations.ts'
        ` }))
        build.onLoad({ filter: /\.css$/ }, () => ({ loader: 'js', contents: 'export default new Proxy({}, { get: (_, name) => String(name) })' }))
      } }],
    })
    const engine: Record<string, unknown> = new Proxy({
      // One component, as the engine's is: a new one for each access would draw its child anew.
      Tooltip: ({ children }: Record<string, unknown>) => children,
      Modal: ({ open, children, footer }: Record<string, unknown>) => open ? React.createElement('div', { role: 'dialog' }, children, footer) : null,
    } as Record<string, unknown>, { get: (known, name: string) => known[name] ?? (/^[A-Z]/.test(name) ? ({ children }: { children?: unknown }) => children ?? null : undefined) })
    const module = { exports: {} }
    new Function('require', 'module', 'exports', await outputs[0]!.text())((name: string) => name.startsWith('@deepseek-ai/') ? engine : requireReact(name), module, module.exports)
    client = module.exports
  }, 30_000)
  afterAll(() => {
    for (const [name, descriptor] of Object.entries(outer)) {
      if (descriptor === undefined) delete globals[name]
      else Object.defineProperty(globalThis, name, descriptor)
    }
    page.close()
  })
  beforeEach(() => {
    asked = []
    files = {}
    page.localStorage.clear()
    root = requireReact('react-dom/client').createRoot(page.document.body.appendChild(page.document.createElement('div')))
  })
  afterEach(async () => {
    root.unmount()
    await Bun.sleep(30)
    page.document.body.replaceChildren()
  })

  /** An editor tab, as the sidebar shows it. `move` changes its path as another file does, `rename` as the file tree does. */
  const openTab = async (path: string, id = 'code') => {
    const tab = { id: 'tab1', type: 'editor', title: path.split('/').pop(), path, meta: { treeOpen: false } }
    let controls: { save(): void, setMode(mode: string): void }
    let state: { dirty: boolean, saveState: string } | undefined
    const viewer = {
      id, fetchStrategy: 'fsRead',
      component: (props: any) => React.createElement(client.TextEditor, {
        ...props,
        onToolbarControls: (next: typeof controls | null) => { if (next !== null) controls = next; props.onToolbarControls(next) },
        onToolbarState: (next: typeof state) => { state = next; props.onToolbarState(next) },
      }),
    }
    const service = {
      getTabActions: () => [], subscribe: () => () => {}, matchFileViewer: () => viewer, nativePathTabs: () => [],
      updateTab: (_id: string, patch: object) => { Object.assign(tab, patch); render() },
    }
    const ctx = { get: (name: string) => name === 'betterSidebar' ? service : undefined, on: () => () => {}, effect: () => {} }
    const render = (): void => root.render(React.createElement(client.EditorHost, {
      ctx, store, scope, tab: { ...tab }, visible: true, expanded: [], revealed: [], onToggleDir: () => {}, onReferenceFile: () => {},
    }))
    const states = new Map([['s', { bottomSplits: { kind: 'leaf', id: 'pane', tabs: [tab], active: 'tab1' } }]])
    render()
    await until(() => page.document.querySelector('.cm-editor'))
    return {
      save: () => controls.save(),
      edit: () => controls.setMode('edit'),
      state: () => state,
      move: (to: string) => service.updateTab('tab1', { path: to }),
      rename: async (from: string, to: string) => {
        for (const file of Object.keys(files).filter(file => file === from || file.startsWith(`${from}/`))) {
          files[to + file.slice(from.length)] = files[file]!
          delete files[file]
        }
        client.retargetPathTabs(ctx, { ...store, getSessionStates: () => states }, from, to)
        await Bun.sleep(60)
      },
    }
  }

  test('a rename keeps an unsaved draft, and saves it under the new name', async () => {
    files['/w/a.txt'] = { content: 'ORIGINAL\n', mtimeMs: 100 }
    const tab = await openTab('/w/a.txt')
    type('DRAFT ')
    await until(() => drafts()['/w/a.txt'] !== undefined)
    await tab.rename('/w/a.txt', '/w/b.ts')
    expect(text()).toBe('DRAFT ORIGINAL\n')
    expect(tab.state()?.dirty).toBe(true)
    expect(drafts()).toEqual({ '/w/b.ts': 'DRAFT ORIGINAL\n' })
    expect(view().state.facet(client.language)?.name).toBe('typescript')
    client.undo(view())
    expect(text()).toBe('ORIGINAL\n')
    type('MORE ')
    await until(() => drafts()['/w/b.ts'] === 'MORE ORIGINAL\n')
    // The button in the header of the tab.
    tab.save()
    await until(() => asked.length > 0)
    expect(asked).toEqual([{ method: 'write', path: '/w/b.ts', body: 'MORE ORIGINAL\n' }])
    expect(drafts()).toEqual({})
  })

  test('a save keeps the editor and its cursor, and says so', async () => {
    files['/w/a.txt'] = { content: 'ORIGINAL\n', mtimeMs: 100 }
    const tab = await openTab('/w/a.txt')
    const spoken = (): string => page.document.querySelector('.editorSpoken').textContent
    const status = page.document.querySelector('.editorSpoken')
    const editor = view()
    editor.focus()
    expect(page.document.activeElement.getAttribute('aria-label')).toBe('a.txt')
    type('NEW ')
    await until(() => tab.state()?.dirty)
    expect(spoken()).toBe('')
    tab.save()
    await until(() => files['/w/a.txt']!.content === 'NEW ORIGINAL\n' && tab.state()?.saveState !== 'saving')
    // Compared here, because a failure would print the whole page.
    expect([view() === editor, page.document.activeElement === editor.contentDOM, page.document.querySelector('.editorSpoken') === status]).toEqual([true, true, true])
    expect(spoken()).not.toBe('')

    // The next save is based on what this one wrote.
    type('AND ')
    await until(() => tab.state()?.dirty)
    tab.save()
    await until(() => files['/w/a.txt']!.content === 'AND NEW ORIGINAL\n')
    expect(tab.state()?.dirty).toBe(false)
  })

  test('a rename of the folder keeps what was saved since the file was opened', async () => {
    files['/w/old/a.md'] = { content: 'ORIGINAL\n', mtimeMs: 100 }
    const tab = await openTab('/w/old/a.md', 'markdown')
    // Only here does the page not load the file again after a save.
    tab.edit()
    await until(() => page.document.querySelector('[data-editor-mode=edit]'))
    type('SAVED ')
    tab.save()
    await until(() => tab.state()?.saveState === 'saved')
    await tab.rename('/w/old', '/w/new')
    expect(text()).toBe('SAVED ORIGINAL\n')
    expect(tab.state()?.dirty).toBe(false)
    expect(drafts()).toEqual({})
    type('AGAIN ')
    // Cmd+S or Ctrl+S.
    const key = { key: 's', code: 'KeyS', keyCode: 83, bubbles: true, cancelable: true }
    for (const modifier of ['ctrlKey', 'metaKey']) view().contentDOM.dispatchEvent(new page.KeyboardEvent('keydown', { ...key, [modifier]: true }))
    await until(() => tab.state()?.dirty === false)
    expect(files).toEqual({ '/w/new/a.md': { content: 'AGAIN SAVED ORIGINAL\n', mtimeMs: 300 } })
  })

  test('a rename moves the draft of a tab whose editor is closed, but never over a newer one', async () => {
    files['/w/a.txt'] = { content: 'ORIGINAL\n', mtimeMs: 100 }
    const tab = await openTab('/w/a.txt')
    type('DRAFT ')
    // As when the user goes to another session.
    root.unmount()
    const keyOf = (path: string): string => `bundsh-sidebar:draft:s::${path}`
    const stored = page.localStorage.getItem(keyOf('/w/a.txt'))
    expect(JSON.parse(stored)).toMatchObject({ text: 'DRAFT ORIGINAL\n', baseMtimeMs: 100 })
    root = requireReact('react-dom/client').createRoot(page.document.body.appendChild(page.document.createElement('div')))
    await tab.rename('/w/a.txt', '/w/b.txt')
    // The time and the base stay too: they decide what is newer, and what a save may replace.
    expect(page.localStorage.getItem(keyOf('/w/b.txt'))).toBe(stored)
    await until(() => page.document.querySelector('.cm-editor'))
    expect(text()).toBe('DRAFT ORIGINAL\n')
    root.unmount()
    root = requireReact('react-dom/client').createRoot(page.document.body.appendChild(page.document.createElement('div')))
    const newer = JSON.stringify({ text: 'NEWER', savedAt: Date.now() + 60_000 })
    page.localStorage.setItem(keyOf('/w/c.txt'), newer)
    await tab.rename('/w/b.txt', '/w/c.txt')
    expect(page.localStorage.getItem(keyOf('/w/c.txt'))).toBe(newer)
    expect(page.localStorage.getItem(keyOf('/w/b.txt'))).toBe(stored)
  })

  test('another file in the same tab gets nothing from the one before', async () => {
    files['/w/a.txt'] = { content: 'FIRST\n', mtimeMs: 100 }
    files['/w/b.txt'] = { content: 'SECOND\n', mtimeMs: 500 }
    const tab = await openTab('/w/a.txt')
    type('DRAFT ')
    tab.move('/w/b.txt')
    await until(() => page.document.querySelector('.cm-editor') && text() === 'SECOND\n')
    expect(tab.state()?.dirty).toBe(false)
    expect(drafts()).toEqual({ '/w/a.txt': 'DRAFT FIRST\n' })
    client.undo(view())
    expect(text()).toBe('SECOND\n')
    type('NEW ')
    tab.save()
    await until(() => files['/w/b.txt']?.content === 'NEW SECOND\n')
    expect(files['/w/a.txt']).toEqual({ content: 'FIRST\n', mtimeMs: 100 })
  })

  test('closing the tab of a large file keeps the edits, or the editor said that they have no backup', async () => {
    const outer = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
    const database = fakeIndexedDB()
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: database })
    const logged = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const content = '{"key": "value"},\n'.repeat(17_000)
      files['/w/a.json'] = { content, mtimeMs: 100 }
      const reopen = async () => {
        root.unmount()
        root = requireReact('react-dom/client').createRoot(page.document.body.appendChild(page.document.createElement('div')))
        return openTab('/w/a.json')
      }
      const notice = (): any => page.document.querySelector('.editorBanner[role=status]')
      await openTab('/w/a.json')
      type('DRAFT ')
      const tab = await reopen()
      expect(text() === `DRAFT ${content}`).toBe(true)
      expect(tab.state()?.dirty).toBe(true)
      expect(notice()).toBeNull()

      database.full = true
      type('MORE ')
      await until(notice)
      expect(notice().textContent).toContain('could not be backed up')
      const again = await reopen()
      expect(text() === `MORE DRAFT ${content}`).toBe(true)
      expect(notice()).not.toBeNull()
      again.save()
      await until(() => files['/w/a.json']?.mtimeMs === 200 && page.document.querySelector('.cm-editor'))
      expect(notice()).toBeNull()
      expect(files['/w/a.json']?.content === `MORE DRAFT ${content}`).toBe(true)
      expect(database.rows.size).toBe(0)
    } finally {
      logged.mockRestore()
      if (outer) Object.defineProperty(globalThis, 'indexedDB', outer)
      else delete globals.indexedDB
    }
  })

  test('deleting a folder and rows in it goes on with the rest of the selection', async () => {
    for (const path of ['/w/folder/a.txt', '/w/folder/b.txt', '/w/z.txt']) files[path] = { content: '', mtimeMs: 1 }
    root.render(React.createElement(client.FileTree, {
      ...scope, expanded: ['/w/folder'], revealed: [], onToggle: () => {}, onOpenFile: () => {}, onReferenceFile: () => {},
      refreshTick: 0, onUploadRequest: () => {}, busy: false,
    }))
    const row = (path: string): any => page.document.querySelector(`[data-dsh-tree-path="${path}"]`)
    await until(() => row('/w/z.txt') && row('/w/folder/a.txt'))
    row('/w/folder').dispatchEvent(new page.MouseEvent('click', { bubbles: true, ctrlKey: true }))
    row('/w/z.txt').dispatchEvent(new page.MouseEvent('click', { bubbles: true, shiftKey: true }))
    await until(() => page.document.querySelector('[role=toolbar]'))
    const button = (): any => [...page.document.querySelectorAll('button')].findLast(({ textContent }) => /^Delete/.test(textContent))
    button().click()
    await until(() => page.document.querySelector('[role=dialog]'))
    button().click()
    await until(() => asked.length > 1)
    expect(asked.map(({ path }) => path)).toEqual(['/w/folder', '/w/z.txt'])
    expect(files).toEqual({})
  })
})
