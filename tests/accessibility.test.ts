/**
 * What makes the plugins usable without a mouse, without sight or without motion. The first part reads the sources, the second
 * opens our pages in Chrome. What is still wrong is in the lists below. They may only get shorter: a test fails for an entry
 * that is no longer needed, and for a new problem. Fix a new problem instead of adding it.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright-core'
import { bundsh, freshEnv, launch, packages, temp } from './helpers.ts'

/** Elements without a ring when the keyboard is on them. */
const NO_RING = [
  'auto/src/client/AutoPage.module.css .choice',
  'auto/src/client/AutoPage.module.css .input',
  'context/src/client/ContextControl.module.css .list summary',
  'context/src/client/ContextControl.module.css .menu',
  'context/src/client/ContextControl.module.css .select',
  'context/src/client/ContextControl.module.css .trigger',
  'git/src/client/GitPage.module.css .input',
  'git/src/client/GitPage.module.css .tab',
  'git/src/client/GitPage.module.css .textarea',
  'git/src/client/RequestLabel.module.css .menu',
  'git/src/client/RequestLabel.module.css .trigger',
  'model-switch/src/client/ModelPicker.module.css .option',
  'model-switch/src/client/ModelPicker.module.css .searchInput',
  'model-switch/src/client/ModelPicker.module.css .trigger',
  'model-switch/src/client/styles.module.css .mode',
  'providers/src/client/styles.ts .bpv-input',
  'providers/src/client/styles.ts .bpv-search',
  'providers/src/client/styles.ts .bpv-select',
  'router/src/client/RouteLabel.module.css .label',
  'router/src/client/RoutesPage.module.css .choice',
  'router/src/client/RoutesPage.module.css .input',
  'router/src/client/RoutesPage.module.css .select',
  'router/src/client/RoutesPage.module.css .small',
  'sidebar/src/client/changes/changes.module.css .commitInput',
  'sidebar/src/client/editor/editor.module.css .editorCm :global(.cm-editor.cm-focused)',
  'sidebar/src/client/ui/workbench-stack.module.css .sash',
  'skills-manager/src/client/styles.ts .bsm-input',
  'skills-manager/src/client/styles.ts .bsm-select',
  'skills-manager/src/client/styles.ts .bsm-textarea',
  'system-prompt/src/client/PromptPage.module.css .text',
  'thinking/src/client/EffortControl.module.css .range',
  'thinking/src/client/EffortControl.module.css .scaleLabel',
  'thinking/src/client/EffortControl.module.css .trigger',
]
/** What goes on moving for a user who asked for less motion. */
const MOVES: string[] = []
/** Labels that name nothing. */
const LONE_LABELS: string[] = []
/** Looks of a button that the engine does not have, so it looks like text. */
const UNKNOWN_LOOKS = ['themes/src/client/BackgroundSection.tsx secondary', 'themes/src/client/ThemesPage.tsx danger', 'themes/src/client/ThemesPage.tsx secondary']
/** What axe-core finds on our pages. */
const FOUND = [
  'Git: color-contrast', 'Providers: aria-required-children', 'Providers: color-contrast', 'Side card: color-contrast',
  'Side card: label-content-name-mismatch', 'Skills: aria-valid-attr-value', 'Themes: color-contrast',
]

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
    const shown = /(?:^|[;\s])outline(?:-color|-width|-style)?:\s*(?!none|0\b)/u
    /** The element itself, without its states. */
    const bare = (selector: string): string => selector.replaceAll(/:(?:focus(?:-visible|-within)?|hover|active)\b/gu, '')
    const wrong = sheets.flatMap(({ path, rules }) => {
      const own = new Set(rules.filter(({ body }) => shown.test(body)).flatMap(({ selectors }) => selectors.filter(selector => selector.includes(':focus')).map(bare)))
      return rules.filter(({ body }) => hidden.test(body)).flatMap(({ selectors }) => selectors.filter(selector => !own.has(bare(selector))).map(selector => `${path} ${selector}`))
    })
    expect(sorted(wrong)).toEqual(sorted(NO_RING))
  })

  test('whatever moves stands still for a user who asked for less motion', () => {
    const moves = /(?:^|[;\s])animation(?:-name)?:\s*(?!none)/u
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
      const { violations } = await axe.run({ include: [[ours]] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })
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
  const main = ['Skills', 'MCP', 'Kanban', 'Inbox', 'SSL inspection', 'Network']
  const settings = ['Themes', 'Providers', 'Smart routes', 'Model switch', 'Auto mode', 'System prompt', 'Prices', 'Git', 'Pet', 'Side card']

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
      for (const name of settings) {
        await open(name)
        await look(page, name, found)
      }
      await page.keyboard.press('Escape')
      for (const name of main) {
        await page.getByRole('button', { name, exact: true }).first().click()
        await look(page, name, found)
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
