/**
 * What makes the plugins usable without a mouse, without sight or without motion. The first part reads the sources, the second
 * opens our pages in Chrome. What is still wrong is in the lists below. They may only get shorter: a test fails for an entry
 * that is no longer needed, and for a new problem. Fix a new problem instead of adding it.
 */
import { describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright-core'
import { bundsh, freshEnv, launch, packages, scripted, temp } from './helpers.ts'

/** What shows the focus in another way, on purpose. */
const OTHER_SIGN = [
  // A popup that takes the focus itself when it opens. Its appearance is the sign.
  'context/src/client/ContextControl.module.css .menu',
  'git/src/client/RequestLabel.module.css .menu',
  // The caret.
  'sidebar/src/client/editor/editor.module.css .editorCm :global(.cm-content)',
  'sidebar/src/client/editor/editor.module.css .editorCm :global(.cm-editor.cm-focused)',
  // The frame around the field has the ring, or the thumb of the slider.
  'sidebar/src/client/changes/changes.module.css .commitInput',
  'sidebar/src/client/changes/changes.module.css .commitInputWrap .commitInput',
  'sidebar/src/client/ui/search-field.module.css .input',
  'thinking/src/client/EffortControl.module.css .range',
]
/** Files with a status that comes with its text. Most only say that something loads. */
const LATE = [
  'genui/src/client/Card.tsx',
  'ghostty/src/client/terminal.tsx',
  'model-switch/src/client/ModelPicker.tsx',
  'sidebar/src/client/builtins/media-preview.tsx',
  'sidebar/src/client/changes/diff-pane.tsx',
  'sidebar/src/client/changes/git-graph-section.tsx',
  'sidebar/src/client/changes/git-lens.tsx',
  'sidebar/src/client/editor/editor-host.tsx',
  'sidebar/src/client/editor/large-file-view.tsx',
  'sidebar/src/client/editor/text-editor.tsx',
  'sidebar/src/client/explorer/file-tree.tsx',
  'sidebar/src/client/native/guide.tsx',
  'sidebar/src/client/shell/floating-window.tsx',
  'sidebar/src/client/terminal/terminal-view.tsx',
  'sidebar/src/client/ui/patterns.tsx',
]
/** What goes on moving for a user who asked for less motion. */
const MOVES: string[] = []
/** Labels that name nothing. */
const LONE_LABELS: string[] = []
/** Looks of a button that the engine does not have, so it looks like text. */
const UNKNOWN_LOOKS: string[] = []
/** Controls with a native `title`. It never shows on keyboard focus or touch. */
const TITLED = [
  // They repeat the name, which the row below or the list shows in full.
  'model-switch/src/client/ModelPicker.tsx button',
  // One on each line. Its name for screen readers is the same.
  'sidebar/src/client/diff/diff-rows.tsx button',
]
/** What axe-core finds on our pages. */
const FOUND: string[] = []

const sorted = (values: Iterable<string>): string[] => [...new Set(values)].sort()

describe('sources', () => {
  /** Copies of the engine's files. What is wrong in them must be fixed there. */
  const copied = /(?:^|\/)(?:lib|vendor|engine)\//u
  const files = (pattern: string): { path: string; text: string }[] => [...new Bun.Glob(pattern).scanSync({ cwd: packages })]
    .filter(path => !copied.test(path) && !path.includes('node_modules')).sort()
    .map(path => ({ path, text: readFileSync(join(packages, path), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//gu, '') }))

  interface Rule { selectors: string[]; body: string; media: string }
  /** The rules of a style sheet, with the conditions around them. */
  function rules(css: string, media = ''): Rule[] {
    const found: Rule[] = []
    let start = 0
    for (let at = 0; at < css.length; at++) {
      if (css[at] === ';') start = at + 1
      if (css[at] !== '{') continue
      const head = css.slice(start, at).trim()
      let end = at + 1
      for (let depth = 1; depth > 0 && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0
      const body = css.slice(at + 1, end - 1)
      if (/^@(?:media|supports|layer|container)/u.test(head)) found.push(...rules(body, `${media} ${head}`))
      else if (!head.startsWith('@')) found.push({ selectors: head.split(',').map(selector => selector.replace(/\s+/gu, ' ').trim()), body, media })
      at = end - 1
      start = end
    }
    return found
  }
  /** Style sheets, and those that a script holds as a string. */
  const sheets = [
    ...files('*/src/**/*.css'),
    ...[...files('*/src/**/styles.ts'), ...files('{gallery,pet}/client.js')].map(({ path, text }) => ({
      path, text: [...text.matchAll(/`([^`]*\{[^`]*:[^`]*)`/gu)].map(match => match[1]!.replaceAll(/\$\{[^}]*\}/gu, 'x')).join('\n'),
    })),
  ].map(({ path, text }) => ({ path, rules: rules(text) }))

  test('the style sheets are found', () => {
    for (const path of ['providers/src/client/styles.ts', 'pet/client.js', 'thinking/src/client/EffortControl.module.css']) {
      expect(sheets.find(sheet => sheet.path === path)?.rules.length, path).toBeGreaterThan(20)
    }
  })

  test('whatever hides the focus ring of the browser shows one of its own, as an outline, which also survives forced colors', () => {
    const hidden = /(?:^|[;\s])outline:\s*(?:none|0)\b/u
    const shown = /(?:^|[;\s])outline(?:-color|-width|-style)?:(?!\s*(?:none|0\b))/u
    /** The element itself, without its states. */
    const bare = (selector: string): string => selector.replaceAll(/:(?:focus(?:-visible|-within)?|hover|active)\b|:not\([^)]*\)/gu, '')
    const wrong = sheets.flatMap(({ path, rules }) => {
      const own = new Set(rules.filter(({ body }) => shown.test(body)).flatMap(({ selectors }) => selectors.filter(selector => selector.includes(':focus')).map(bare)))
      return rules.filter(({ body }) => hidden.test(body)).flatMap(({ selectors }) => selectors.filter(selector => !own.has(bare(selector))).map(selector => `${path} ${bare(selector)}`))
    })
    expect(sorted(wrong)).toEqual(sorted(OTHER_SIGN))
  })

  test('a focus ring has a color that can be seen, not that of a background or a border', () => {
    const faint = sheets.flatMap(({ path, rules }) => rules.filter(({ selectors, body }) => selectors.some(selector => selector.includes(':focus')) && /(?:^|[;\s])outline(?:-color)?:[^;]*--dsw-alias-(?:[a-z-]*bg|border)-/u.test(body))
      .map(({ selectors }) => `${path} ${selectors.join(', ')}`))
    expect(faint).toEqual([])
  })

  test('a status is there before its text, because screen readers ignore one that comes with it', () => {
    const late = files('*/src/**/*.tsx').flatMap(({ path, text }) => [...text.matchAll(/(?:&&|\?|:)\s*\(?\s*<\w+[^<>]*role="status"/gu)].map(() => path))
    expect(sorted(late)).toEqual(sorted(LATE))
  })

  test('whatever moves stands still for a user who asked for less motion', () => {
    const moves = /(?:^|[;\s])animation(?:-name)?:(?!\s*none)/u
    const wrong = sheets.flatMap(({ path, rules }) => {
      const reduced = rules.filter(({ media }) => media.includes('prefers-reduced-motion: reduce'))
      const all = reduced.some(({ selectors, body }) => selectors.some(selector => /^(?:.* )?\*$/u.test(selector)) && /animation[^;]*!important/u.test(body))
      const still = new Set(reduced.filter(({ body }) => /animation(?:-name)?:\s*none/u.test(body)).flatMap(({ selectors }) => selectors))
      // With `!important`, a rule for the same element is enough.
      const element = (selector: string): string => selector.split(' ').at(-1)!.replaceAll(/\[[^\]]*\]|:not\([^)]*\)/gu, '')
      const forced = new Set(reduced.filter(({ body }) => /animation:\s*none\s*!important/u.test(body)).flatMap(({ selectors }) => selectors.map(element)))
      return rules.filter(({ body, media }) => moves.test(body) && !media.includes('prefers-reduced-motion'))
        // The same selector, because one that is less specific does nothing.
        .flatMap(({ selectors }) => selectors.filter(selector => !all && !still.has(selector) && !forced.has(element(selector))).map(selector => `${path} ${selector}`))
    })
    expect(sorted(wrong)).toEqual(sorted(MOVES))
  })

  /** Each use of an element, from `<` to the end of its first tag. */
  function* tags(text: string, name: string): Generator<{ tag: string; end: number }> {
    for (const { index } of text.matchAll(new RegExp(`<${name}\\b(?!>?\\()`, 'gu'))) {
      let end = index
      for (let depth = 0; end < text.length && !(depth === 0 && text[end] === '>'); end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0
      yield { tag: text.slice(index, end + 1), end }
    }
  }

  test('a label belongs to a field', () => {
    const wrong = files('*/src/**/*.tsx').flatMap(({ path, text }) => [...tags(text, 'label')]
      .filter(({ tag, end }) => !/\bhtmlFor=/u.test(tag) && !/<(?:input|select|textarea|Input|Select|Textarea|Switch|Checkbox|TextArea)\b|\{children\}/u.test(text.slice(end, text.indexOf('</label>', end))))
      .map(({ tag }) => `${path} ${tag.replaceAll(/\s+/gu, ' ')}`))
    expect(sorted(wrong)).toEqual(sorted(LONE_LABELS))
  })

  test('a button has a look that the engine knows', () => {
    const engine = readFileSync(join(packages, '../upstream/dsh-bun/packages/client/ui-primitives/src/client/Button.tsx'), 'utf8')
    const known = [.../type ButtonVariant\s*=\s*([^\n]+)/u.exec(engine)![1]!.matchAll(/'(\w+)'/gu)].map(match => match[1]!)
    expect(known).toContain('outline')
    // genui compares with the looks of its own format there.
    const wrong = files('*/src/**/*.tsx').filter(({ path }) => path !== 'genui/src/client/views.tsx')
      .flatMap(({ path, text }) => [...tags(text, 'Button'), ...tags(text, 'ui.Button')]
      .flatMap(({ tag }) => [.../\bvariant=(?:"\w+"|\{[^}]*\})/u.exec(tag)?.[0].matchAll(/["'](\w+)["']/gu) ?? []].map(match => match[1]!))
      .filter(look => !known.includes(look)).map(look => `${path} ${look}`))
    expect(sorted(wrong)).toEqual(sorted(UNKNOWN_LOOKS))
  })

  test('a control has no native title, which never shows on keyboard focus or touch', () => {
    const wrong = files('*/src/**/*.tsx').flatMap(({ path, text }) => ['button', 'Button', 'ui.Button', 'a', 'input', 'Input', 'select', 'textarea', 'summary', 'Switch', 'ui.Switch']
      .flatMap(name => [...tags(text, name)].filter(({ tag }) => /\stitle=/u.test(tag)).map(() => `${path} ${name}`)))
    expect(sorted(wrong)).toEqual(sorted(TITLED))
  })

  test('no text is smaller than 11px', () => {
    const wrong = sheets.flatMap(({ path, rules }) => rules.filter(({ body }) => [...body.matchAll(/(?:^|[;\s])font(?:-size)?:[^;]*?\b([\d.]+)px/gu)].some(match => Number(match[1]) < 11))
      .map(({ selectors }) => `${path} ${selectors.join(', ')}`))
    expect(wrong).toEqual([])
  })
})

const chrome = (): Promise<Browser> => chromium.launch({
  executablePath: process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined,
})

describe.skipIf(process.platform === 'win32')('in Chrome', () => {
  /** What axe-core finds in our part of the page, as its rules. */
  const look = async (page: Page, name: string, found: Set<string>): Promise<void> => {
    // Its first answer from the engine
    await page.waitForTimeout(400)
    const { part, wrong } = await page.evaluate(async () => {
      const ours = '[data-plugin^="@bundsh/"]'
      const { axe } = window as unknown as { axe: { run(context: object, options: object): Promise<{ violations: { id: string; nodes: { html: string; any: { message: string }[] }[] }[] }> } }
      const { violations } = await axe.run({ include: [[ours]] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'target-size': { enabled: true } } })
      return {
        part: [...document.querySelectorAll('h1, h2')].some(title => title.getClientRects().length > 0 && title.closest(ours) !== null),
        wrong: violations.map(({ id, nodes }) => ({ id, first: `${nodes[0]!.html.slice(0, 200)} ${nodes[0]!.any.map(({ message }) => message).join(' ')}` })),
      }
    })
    // Without the attribute of the engine, this would look at nothing and find nothing.
    expect(part, `${name} has no title of ours`).toBe(true)
    for (const { id, first } of wrong) {
      if (!FOUND.includes(`${name}: ${id}`)) console.error(`${name}: ${id}: ${first}`)
      found.add(`${name}: ${id}`)
    }
  }
  /** Go through our part with the Tab key. Each stop must show where the keyboard is. */
  const walk = async (page: Page, name: string, found: Set<string>): Promise<void> => {
    await page.evaluate(() => {
      const title = [...document.querySelectorAll<HTMLElement>('h1, h2')].find(title => title.getClientRects().length > 0 && title.closest('[data-plugin^="@bundsh/"]'))!
      title.tabIndex = -1
      title.focus()
    })
    for (let stops = 0; stops < 40; stops++) {
      await page.keyboard.press('Tab')
      const at = await page.evaluate(() => {
        const element = document.activeElement
        if (!element?.closest('[data-plugin^="@bundsh/"]')) return undefined
        const ring = (of: Element | null, pseudo?: string): boolean => {
          if (!of) return false
          const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(of, pseudo)
          return outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2 && !/, 0\)$|transparent/u.test(outlineColor)
        }
        // The engine's own field colors its border.
        const engines = /(?:^| )(?!bundsh)[\w-]{6,8}_input(?: |$)/u.test(element.className)
        // Or its frame, or what is drawn in place of a hidden checkbox
        return engines || ring(element) || ring(element.parentElement) || ring(element.nextElementSibling) ? '' : element.outerHTML.slice(0, 160)
      })
      if (at === undefined) return
      if (at !== '') {
        console.error(`${name}: no focus ring: ${at}`)
        found.add(`${name}: no focus ring`)
      }
    }
  }
  const main = ['Skills', 'MCP', 'Kanban', 'Inbox', 'SSL inspection', 'Network']
  const settings = ['Themes', 'Providers', 'Smart routes', 'Model switch', 'Auto mode', 'System prompt', 'Memory', 'Speech', 'Prices', 'Git', 'Pet', 'Side card']

  /** Every page of ours, with every plugin on. */
  async function visit(scheme: 'light' | 'dark', theme?: string): Promise<Set<string>> {
    const home = temp()
    const env = freshEnv({ HOME: home })
    for (const name of ['inbox', 'auto', 'pet', 'ssl-inspection']) expect((await bundsh(env, 'plugin', 'enable', name)).code).toBe(0)
    const app = launch({ env, cwd: home })
    const browser = await chrome()
    const found = new Set<string>()
    try {
      await app.until('dsh web: http')
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, locale: 'en-US', colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!)
      const later = page.getByText('Later', { exact: true })
      await later.waitFor().then(() => later.click())
      await page.addScriptTag({ path: join(import.meta.dir, '../node_modules/axe-core/axe.min.js') })
      const open = (name: string): Promise<void> => page.getByRole('button', { name, exact: true }).last().click()
      await open('Settings')
      if (theme !== undefined) {
        await open('Themes')
        await page.getByRole('button', { name: new RegExp(`^${theme}`, 'u') }).first().click()
        await page.locator('.bth-card-on', { hasText: theme }).waitFor()
      }
      // The walk may change the layout, so it comes after all of the looks.
      for (const check of [look, walk]) for (const name of settings) {
        await open(name)
        await check(page, name, found)
      }
      // `keep-focus.ts` of `commands`, in the real app
      await open('Git')
      const kept = await page.evaluate(async () => {
        const button = [...document.querySelectorAll<HTMLButtonElement>('[data-plugin="@bundsh/git"] button:not(:disabled)')].at(-1)!
        button.focus()
        for (const disabled of [true, false]) {
          button.disabled = disabled
          await new Promise(done => setTimeout(done, 200))
          if (disabled && document.activeElement === button) return 'Chrome kept it'
        }
        return document.activeElement === button
      })
      expect(kept).toBe(true)
      await page.keyboard.press('Escape')
      for (const check of [look, walk]) for (const name of main) {
        await page.getByRole('button', { name, exact: true }).first().click()
        await check(page, name, found)
      }
    } finally {
      await browser.close()
      await app.stop()
    }
    return found
  }

  test('axe-core finds nothing new on our pages, in light, dark and High contrast', async () => {
    const found = await Promise.all([visit('light'), visit('dark'), visit('dark', 'High contrast')])
    expect(sorted(found.flatMap(pages => [...pages]))).toEqual(sorted(FOUND))
  }, 120_000)

  test('the menu of a tab in the bottom panel can be seen, and splits it', async () => {
    const home = temp()
    const app = launch({ env: freshEnv({ HOME: home, ZDOTDIR: home }), cwd: home })
    const browser = await chrome()
    try {
      await app.until('dsh web: http')
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, locale: 'en-US' })
      await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!)
      await page.getByText('Later', { exact: true }).click()
      await page.getByRole('button', { name: 'Expand bottom panel' }).first().click()
      const panel = page.locator('[data-dsh-bottom-panel]')
      for (const kind of ['Files', 'Tasks']) {
        if (kind === 'Tasks') await panel.getByRole('button', { name: 'New tab' }).click()
        await (kind === 'Files' ? panel.getByRole('button', { name: kind, exact: true }).last() : page.getByRole('menuitem', { name: kind })).click()
      }
      const tab = panel.getByRole('tab', { name: 'Files' })
      await tab.focus()
      await page.keyboard.press('Shift+F10')
      // Playwright calls an element visible that the browser does not paint, because its anchor is off screen.
      const split = page.getByRole('menuitem', { name: 'Split Right' })
      await split.waitFor()
      await page.waitForTimeout(300)
      expect(await split.evaluate((item) => {
        const { x, y, width, height } = item.getBoundingClientRect()
        return item.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      })).toBe(true)
      await split.press('Enter')
      // The focus goes to the tab a moment later. Before that, the next key could still land there.
      await panel.locator('[role=tab]:focus', { hasText: 'Files' }).waitFor()
      const line = panel.getByRole('separator', { name: 'Resize the panes' })
      await line.press('ArrowRight')
      expect(await line.getAttribute('aria-valuenow')).toBe('55')
      const edge = page.getByRole('separator', { name: 'Resize the bottom panel' })
      const before = Number(await edge.getAttribute('aria-valuenow'))
      await edge.press('ArrowUp')
      expect(Number(await edge.getAttribute('aria-valuenow'))).toBe(before + 24)
      expect(await panel.getByRole('tab').count()).toBe(2)
    } finally {
      await browser.close()
      await app.stop()
    }
  }, 120_000)

  test('the start page of the right sidebar hides no link, and the key beside each one opens it', async () => {
    const home = temp()
    const env = freshEnv({ HOME: home, ZDOTDIR: home })
    const folder = join(home, 'mine')
    const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/workspace')
    for (const path of [folder, plugin]) mkdirSync(path, { recursive: true })
    writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/workspace", "version": "0.0.0", "type": "module", "main": "./index.js" }')
    writeFileSync(join(plugin, 'index.js'), `export const name = 'workspace'\nexport const inject = ['workspaceRegistry']\nexport async function apply(ctx) { await ctx.workspaceRegistry.create(${JSON.stringify(folder)}) }`)
    // A setting of older versions, which put all but the first links under "More". It is still in the profiles of users.
    const { args } = scripted(env, {}, [
      { id: 'bundsh-sidebar', config: { guideRows: 1 } },
      { insert: [{ id: 'fixture-workspace', name: '@fixture/workspace' }] },
    ])
    const app = launch({ env, args, cwd: home })
    const browser = await chrome()
    try {
      await app.until('dsh web: http')
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, locale: 'en-US' })
      // The engine allows almost no key in a browser on Linux, where the tests run.
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }))
      await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!)
      await page.getByText('Later', { exact: true }).click()
      await page.getByText('mine', { exact: true }).first().hover()
      await page.getByRole('button', { name: /new session.*mine|mine.*new session/iu }).first().click()
      await page.getByRole('button', { name: 'Open right sidebar' }).first().click()
      await page.setViewportSize({ width: 900, height: 700 })
      const links = page.locator('[data-sidebar-right-guide-entry] > :first-child')
      await links.first().waitFor()
      const shown = (): Promise<(string | null)[][]> => links.evaluateAll(all => all.map(link => [link.firstElementChild!.nextElementSibling!.textContent, link.getAttribute('aria-keyshortcuts')]))
      const all = [['Files', 'Alt+Meta+P'], ['Git', 'Shift+Meta+D'], ['Tasks', 'Shift+Meta+M'], ['New terminal', 'Control+`'], ['Agent browser', null], ['Session info', 'Shift+Meta+S']]
      expect(await shown()).toEqual(all)
      // A tab that is switched off has neither a link nor a key.
      await page.locator('[data-guide-more]').click()
      await page.getByRole('menuitem', { name: 'Reorder' }).click()
      const dialog = page.getByRole('dialog', { name: 'Reorder' })
      const tasks = dialog.getByRole('switch', { name: /Tasks/u })
      await tasks.click()
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      expect(await shown()).toEqual(all.filter(([name]) => name !== 'Tasks'))
      const tab = (name: string) => page.locator('[role=tab][aria-selected=true] [data-sidebar-right-tab]').getByText(name, { exact: true })
      await page.keyboard.press('Shift+Meta+KeyS')
      await tab('Session info').first().waitFor({ timeout: 10_000 })
      await page.keyboard.press('Shift+Meta+KeyM')
      await page.keyboard.press('Shift+Meta+KeyD')
      await tab('Git').first().waitFor()
      await page.keyboard.press('Alt+Meta+KeyP')
      await tab('Files').first().waitFor()
      expect((await page.locator('[role=tab] [data-sidebar-right-tab]').allInnerTexts()).map(name => name.trim())).toEqual(['Session info', 'Git', 'Files'])
    } finally {
      await browser.close()
      await app.stop()
    }
  }, 120_000)

  test('the model picker keeps the keyboard from one list to the next', async () => {
    const { outputs, success } = await Bun.build({
      entrypoints: ['bundsh-test-entry'], target: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [{ name: 'entry', setup(build) {
        const from = join(packages, 'sidebar/package.json')
        build.onResolve({ filter: /^bundsh-test-entry$/ }, () => ({ path: 'entry.tsx', namespace: 'entry' }))
        build.onResolve({ filter: /^react/ }, ({ path }) => ({ path: Bun.resolveSync(path, from) }))
        build.onResolve({ filter: /ModelPicker/, namespace: 'entry' }, () => ({ path: join(packages, 'model-switch/src/client/ModelPicker.tsx') }))
        build.onLoad({ filter: /.*/, namespace: 'entry' }, () => ({ loader: 'tsx', contents: `
          import { useState } from 'react'
          import { createRoot } from 'react-dom/client'
          import { ModelPicker } from './ModelPicker.tsx'
          const model = (id) => ({ id, name: id, reasoning: { defaultEffort: 'low', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } })
          const access = { loadCatalog: async () => ({ groups: [{ id: 'p', name: 'P', models: [model('one'), model('two')] }] }), currentSelection: () => undefined }
          function App() {
            const [value, setValue] = useState({ provider: 'p', model: 'one', reasoningEffort: 'high' })
            return <ModelPicker sessionId={undefined} access={access} value={value} onChange={setValue} t={key => key} />
          }
          createRoot(document.getElementById('root')).render(<App />)
        ` }))
      } }],
    })
    expect(success).toBe(true)
    const browser = await chrome()
    try {
      const page = await browser.newPage()
      await page.setContent('<div id="root"></div>')
      await page.addScriptTag({ type: 'module', content: await outputs.find(({ path }) => path.endsWith('.js'))!.text() })
      const at = (): Promise<string | undefined> => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? undefined)
      await page.getByRole('button', { name: 'one · High' }).focus()
      const press = async (...keys: string[]): Promise<void> => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(50) } }
      await press('Enter', 'ArrowDown', 'ArrowDown')
      expect(await at()).toStartWith('effortLabel')
      await press('Enter')
      expect(await at()).toBe('High')
      await press('Escape')
      expect(await at()).toStartWith('effortLabel')
      await press('ArrowUp', 'Enter')
      expect(await at()).toBe('searchModels')
      await press('ArrowDown', 'ArrowDown', 'Enter')
      expect(await at()).toBe('two · Low')
    } finally {
      await browser.close()
    }
  }, 30_000)
})
