import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Locator, type Page } from 'playwright-core'
import { freshEnv, launch, packages, temp } from './helpers.ts'

test('both plugins that draw terminals have the same commands for them', () => {
  const read = (path: string): string => readFileSync(join(packages, path), 'utf8')
  for (const file of ['terminal-access.ts', 'locales.ts']) expect(read(`sidebar/src/client/terminal/${file}`)).toBe(read(`ghostty/src/client/${file}`))
})

// The engine has other shortcuts on each system, so a Mac alone would not show what is missing on Linux.
test.concurrent.skipIf(process.platform === 'win32').each([
  ['a Mac', 'MacIntel', 'Meta'],
  ['Linux', 'Linux x86_64', 'Control'],
])('a terminal says how to leave it, lets the keyboard out, and can be read by a screen reader, with the keys of %s', async (_name, platform, primary) => {
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  const cwd = temp()
  const app = launch({ cwd, env: freshEnv({ HOME: cwd, ZDOTDIR: cwd }) })
  try {
    await app.until('dsh web: http')
    const page = await browser.newPage({ viewport: { width: 1600, height: 920 }, locale: 'en-US' })
    await page.addInitScript((value) => { Object.defineProperty(navigator, 'platform', { value }) }, platform)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    // What the shell wrote since the last terminal was opened. Keys that come before it are lost.
    let output = ''
    page.on('websocket', socket => socket.on('framereceived', ({ payload }) => { if (payload.toString().includes('"type":"output"')) output += payload.toString() }))
    const shell = async (): Promise<void> => {
      const deadline = Date.now() + 10_000
      while (output === '' && Date.now() < deadline) await Bun.sleep(50)
      expect(output).not.toBe('')
    }
    await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!)
    const later = page.getByText('Later', { exact: true })
    await later.waitFor().then(() => later.click())

    const use = async (input: Locator, page: Page, mirror: string): Promise<void> => {
      await shell()
      await input.focus()
      const name = await input.getAttribute('aria-label')
      expect(name).toMatch(/^.+\. Leave with .*Period\. Screen reader mode: .*Comma$/u)

      // Off at first: what the terminal shows is only a picture.
      const readable = (): Promise<string> => page.locator(mirror).allInnerTexts().then(texts => texts.join('\n'))
      await page.keyboard.type('echo spoken$((40+2))')
      await page.keyboard.press('Enter')
      await Bun.sleep(1_000)
      expect(await readable()).not.toContain('spoken42')
      await page.keyboard.press(`${primary}+Shift+Comma`)
      await page.getByRole('status').getByText('Screen reader mode on').waitFor({ state: 'attached' })
      const deadline = Date.now() + 10_000
      while (!(await readable()).includes('spoken42') && Date.now() < deadline) await Bun.sleep(50)
      expect(await readable()).toContain('spoken42')
      expect(await input.getAttribute('aria-label')).toBe(name)
      await page.keyboard.press(`${primary}+Shift+Comma`)
      await page.getByRole('status').getByText('Screen reader mode off').waitFor({ state: 'attached' })

      expect(await input.evaluate(element => document.activeElement === element)).toBe(true)
      await page.keyboard.press(`${primary}+Shift+Period`)
      expect(await page.evaluate(() => document.activeElement !== document.body && document.activeElement?.closest('[data-bundsh-terminal]') === null)).toBe(true)
    }

    // By its buttons, because the engine has no shortcut for it in a browser on Linux.
    await page.getByRole('button', { name: 'Open right sidebar' }).first().click()
    await page.getByRole('button', { name: /^New terminal/u }).last().click()
    const ghostty = page.locator('.gespenst textarea[data-terminal-input]')
    await ghostty.waitFor({ state: 'attached' })
    await use(ghostty, page, '.gespenst [role]')

    // The sidebar's own, in the bottom panel
    await page.getByRole('button', { name: 'Expand bottom panel' }).first().click()
    output = ''
    await page.getByRole('button', { name: 'Terminal', exact: true }).last().click()
    const own = page.locator('[data-dsh-bottom-terminal] textarea')
    await own.waitFor({ state: 'attached' })
    await use(own, page, '[data-dsh-bottom-terminal] .xterm-accessibility')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    await app.stop()
  }
}, 120_000)
