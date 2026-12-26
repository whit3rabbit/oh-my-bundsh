/** The previews show files that anyone may have written, in the page of the app. This runs their code in jsdom, from the engine's own tests. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createRequire } from 'node:module'
import { join } from 'node:path'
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
