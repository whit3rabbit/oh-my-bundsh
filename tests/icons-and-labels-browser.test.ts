/** What only a browser can show: in a real Chrome, icons stand out from their tile and labels do not cover each other. */
import { expect, test } from 'bun:test'
import { chromium, type Page } from 'playwright-core'
import { freshEnv, launch, scripted } from './helpers.ts'

/** With "Provider default", which the plugin adds without a default, these are the most steps that each get a label. */
const reasoningEfforts = { minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh' }
const rows = [
  // Nothing is sent to it.
  { id: 'llm-pi-ai', config: { providers: { local: { api: 'openai-completions', baseURL: 'http://127.0.0.1:9/v1', keyless: true, models: [{ id: 'thinker', reasoningEfforts }] } } } },
  { id: 'agent-default-model', config: { provider: 'local', model: 'thinker' } },
]

/** The free space between each label below the slider and the next one, beside or below it. */
const gaps = (page: Page, menu: string): Promise<number[]> => page.getByRole('dialog', { name: menu }).evaluate((menu) => {
  const boxes = [...menu.querySelectorAll('button')].map((label) => {
    const text = document.createRange()
    text.selectNodeContents(label)
    return text.getBoundingClientRect()
  })
  return boxes.slice(1).map((box, i) => Math.max(box.left - boxes[i]!.right, boxes[i]!.top - box.bottom))
})

/** How bright the tile behind an icon is, from 0 to 255. */
const tile = async (page: Page, id: string, tone: string): Promise<number> => {
  const image = page.locator(`img[src$="/${id}.svg"]`).first()
  // It loads only when it comes into view, and its tone is known after that.
  await image.scrollIntoViewIfNeeded()
  return page.locator(`.bpv-icon[data-tone=${tone}]`, { has: image }).first().evaluate(element => Math.max(...getComputedStyle(element).backgroundColor.match(/\d+/gu)!.slice(0, 3).map(Number)))
}

test('provider icons stand out in both modes, and no label of the effort slider covers another', async () => {
  const env = freshEnv()
  const { args } = scripted(env, {}, rows)
  const app = launch({ env, args })
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
    const open = async (locale: string, menu: string): Promise<Page> => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale, colorScheme: 'light' })
      page.setDefaultTimeout(10_000)
      await page.goto(url)
      await page.getByRole('button', { name: new RegExp(`^${menu}`, 'u') }).first().click()
      const space = await gaps(page, menu)
      expect(space).toHaveLength(Object.keys(reasoningEfforts).length)
      expect(Math.min(...space)).toBeGreaterThan(0)
      await page.keyboard.press('Escape')
      return page
    }
    // Spanish has the longest word for the provider's default.
    await (await open('es-ES', 'Nivel de razonamiento')).close()
    const page = await open('en-US', 'Thinking effort')

    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Providers', exact: true }).click()
    // A white icon and a black one. Each needs another tile in one of the modes.
    expect(await tile(page, 'ollama', 'light')).toBeLessThan(100)
    expect(await tile(page, 'xai', 'dark')).toBeGreaterThan(200)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.locator('body[data-ds-dark-theme]').waitFor()
    expect(await tile(page, 'ollama', 'light')).toBeLessThan(100)
    expect(await tile(page, 'xai', 'dark')).toBeGreaterThan(200)
  } finally {
    await browser.close()
    await app.stop()
  }
}, 60_000)
