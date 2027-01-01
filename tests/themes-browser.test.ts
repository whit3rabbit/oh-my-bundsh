import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { chromium, type Page } from 'playwright-core'
import type { Choice } from '../packages/themes/src/background.ts'
import { type App, freshEnv, launch, packages, scripted, temp } from './helpers.ts'

const whale = readFileSync(join(import.meta.dir, '../upstream/dsh-bun/packages/client/ui-brand-official/src/client/assets/breach-atlas.webp'))
const template = JSON.parse(readFileSync(join(packages, 'themes/template/theme.json'), 'utf8')) as Record<string, unknown>
const animation = { atlas: `data:image/webp;base64,${whale.toString('base64')}`, width: 192, height: 108, columns: 12, frames: 137, fps: 24, ink: true }

/** A PNG with one frame for each color, 100 ms each. */
function moving(width: number, height: number, colors: number[][]): Buffer {
  const u32 = (...values: number[]): Buffer => { const bytes = Buffer.alloc(4 * values.length); values.forEach((value, i) => { bytes.writeUInt32BE(value, 4 * i) }); return bytes }
  const chunk = (type: string, ...parts: Buffer[]): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), ...parts])
    return Buffer.concat([u32(body.length - 4), body, u32(crc32(body))])
  }
  let sequence = 0
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', u32(width, height), Buffer.from([8, 2, 0, 0, 0])), chunk('acTL', u32(colors.length, 0)),
    ...colors.flatMap((color, i) => {
      const row = Buffer.from([0, ...Array.from({ length: width }, () => color).flat()])
      const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))
      return [chunk('fcTL', u32(sequence++, width, height, 0, 0), Buffer.from([0, 100, 3, 232, 0, 0])), i === 0 ? chunk('IDAT', pixels) : chunk('fdAT', u32(sequence++), pixels)]
    }),
    chunk('IEND'),
  ])
}

const post = (page: Page, path: string, body: unknown): Promise<unknown> => page.evaluate(async ([at, text]) => {
  const response = await fetch(`/api/bundsh-themes/${at}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bundsh-themes': '1' }, body: text })
  if (!response.ok) throw new Error(await response.text())
}, [path, JSON.stringify(body)] as const)

async function inChrome(app: App, work: (page: Page, visit: () => Promise<void>) => Promise<void>, clock = false): Promise<void> {
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  try {
    await app.until('dsh web: http')
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US', colorScheme: 'dark' })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      // How often the player drew
      const { drawImage } = CanvasRenderingContext2D.prototype
      const counted = window as unknown as { drawn: number }
      counted.drawn = 0
      CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
        if (this.canvas.parentElement?.id === 'bundsh-themes-backdrop') {
          counted.drawn++
          this.canvas.setAttribute('data-drawn', '')
        }
        return Reflect.apply(drawImage, this, args) as void
      }
    })
    if (clock) await page.clock.install()
    const later = page.getByText('Later', { exact: true })
    const visit = async (): Promise<void> => {
      await page.reload()
      await page.getByText('New Session', { exact: true }).waitFor()
      // The engine shows its question only after up to 4 seconds on a busy computer, and not at all where a model is set.
      // Going on too early leaves it over the page, and the next click never lands.
      await later.waitFor({ timeout: 10_000 }).then(() => later.click(), () => {})
    }
    await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string)
    await page.getByText('New Session', { exact: true }).waitFor()
    await later.waitFor().then(() => later.click())
    await work(page, visit)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    await app.stop()
  }
}
const drawn = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { drawn: number }).drawn)
const layer = '#bundsh-themes-backdrop'

test.concurrent.skipIf(process.platform === 'win32')('a background shows through the page and the sidebar, and through nothing that must be read on a solid color', async () => {
  const cwd = temp()
  const env = freshEnv()
  const { args } = scripted(env, { look: { cwd, stays: true, permissions: 'workspace-write', steps: [
    { say: 'Some words\n\n```ts\nconst code = 1\n```\n' },
    { call: ['bash', { command: 'rm -rf build', description: 'Remove the build', sandbox_permissions: 'danger-full-access', justification: 'Outside the sandbox' }] },
  ], then: ['Remove it'] } })
  await inChrome(launch({ env, args, cwd }), async (page, visit) => {
    expect(await page.locator(layer).count()).toBe(0)
    await post(page, 'choose', { choice: { page: 'effect', effect: 'aurora', sidebar: 'page', motion: 'still' } satisfies Choice })
    await visit()
    await page.getByText('Ungrouped', { exact: true }).click()
    await page.getByText('Title', { exact: true }).first().click()
    await page.getByText('Waiting for approval').last().waitFor()
    await page.locator(`${layer} canvas`).waitFor({ state: 'attached' })

    /** What stands between a text and the layer: how much of it can be seen. */
    const covered = (selector: string): Promise<number> => page.evaluate((wanted) => {
      let open = 1
      for (let node = document.querySelector(wanted); node && node !== document.documentElement; node = node.parentElement) {
        const [, , , alpha = '1'] = /[\d.]+/gu[Symbol.match](getComputedStyle(node).backgroundColor.replace(/^color\(srgb/u, '')) ?? []
        open *= 1 - Number(alpha)
      }
      return 1 - open
    }, selector)
    // The surfaces of the page, by the class names of the engine
    for (const surface of ['[class*="_centerCol"]', '[class*="_root"][data-phase=active]']) expect(await covered(surface), surface).toBe(0)
    const sidebar = await covered('[data-sidebar-scrollport]')
    expect(sidebar).toBeGreaterThan(0.2)
    expect(sidebar).toBeLessThan(0.9)
    expect(await covered('.md-code-block')).toBe(1)
    await page.getByRole('button', { name: 'Allow once' }).evaluate((button) => {
      let card = button.parentElement
      while (card && !card.textContent?.includes('Outside the sandbox')) card = card.parentElement
      card?.setAttribute('data-test-approval', '')
    })
    expect(await covered('[data-test-approval]')).toBe(1)

    // It takes no clicks, and the narrow window's drawer lies over the chat, so it is solid.
    expect(await page.locator(layer).evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none')
    await page.setViewportSize({ width: 600, height: 900 })
    await page.locator('[data-sidebar-drawer]').waitFor()
    expect(await page.locator('[class*="_sidebarCol"]').evaluate(node => getComputedStyle(node).backgroundImage + getComputedStyle(node).backgroundColor)).toMatch(/^none(?:rgb\(|color\(srgb [\d. ]+\)$)/u)

    // Nothing is left of it once it is off.
    await page.setViewportSize({ width: 1280, height: 900 })
    await post(page, 'choose', { choice: null })
    await visit()
    await page.waitForTimeout(500)
    expect(await page.locator(`${layer}, ${layer}-style`).count()).toBe(0)
  })
}, 90_000)

test.concurrent.skipIf(process.platform === 'win32')("DeepSeek's whale plays from a theme, once, and stops whenever nobody needs it", async () => {
  await inChrome(launch({ env: freshEnv() }), async (page, visit) => {
    await post(page, 'import', { files: [{ name: 'whale.json', text: JSON.stringify({ ...template, id: 'whale', name: 'Whale', background: { dark: { animation } } }) }] })
    await post(page, 'select', { id: 'whale' })
    const canvas = page.locator(`${layer} canvas`)
    const run = async (seconds: number): Promise<number> => {
      const before = await drawn(page)
      // Each second on its own, so that the film can be decoded in between.
      for (let i = 0; i < seconds; i++) await page.clock.runFor(1000)
      return await drawn(page) - before
    }
    const start = async (motion: Choice['motion']): Promise<void> => {
      await post(page, 'choose', { choice: { page: 'theme', sidebar: 'theme', motion } satisfies Choice })
      await visit()
      for (let i = 0; i < 100 && await drawn(page) === 0; i++) { await page.clock.runFor(50); await Bun.sleep(20) }
      expect(await canvas.count()).toBe(1)
      expect(await drawn(page)).toBeGreaterThan(0)
    }

    await start('once')
    expect(await run(2)).toBeGreaterThan(35)
    await run(5)
    expect(await run(5)).toBe(0)
    await page.mouse.move(300, 300)
    expect(await run(2)).toBe(0)

    await start('loop')
    const each = await run(4)
    // Half the rate of the film
    expect(each).toBeGreaterThan(36)
    expect(each).toBeLessThan(60)
    // Another strength does not start it again.
    await canvas.evaluate(node => { node.setAttribute('data-test-same', '') })
    const opacity = (): Promise<string> => canvas.evaluate(node => getComputedStyle(node).opacity)
    const strong = await opacity()
    await page.getByText('Settings', { exact: true }).last().click()
    await page.getByText('Themes', { exact: true }).first().click()
    await page.getByLabel('Strength').fill('20')
    await run(1)
    expect(Number(await opacity())).toBeLessThan(Number(strong) / 2)
    expect(await page.locator(`${layer} canvas[data-test-same]`).count()).toBe(1)
    expect(await run(2)).toBeGreaterThan(15)
    await run(60)
    expect(await run(3)).toBe(0)
    await page.mouse.move(400, 400)
    await Bun.sleep(500)
    expect(await run(2)).toBeGreaterThan(15)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await run(1)
    expect(await run(3)).toBe(0)

    await start('still')
    expect(await run(3)).toBe(0)
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
    await start('loop')
    expect(await run(3)).toBe(0)
  }, true)
}, 120_000)

test.concurrent.skipIf(process.platform === 'win32')('the settings page takes a picture and an animation of the user', async () => {
  await inChrome(launch({ env: freshEnv() }), async (page) => {
    await page.getByText('Settings', { exact: true }).last().click()
    await page.getByText('Themes', { exact: true }).first().click()
    const choice = (): Promise<Choice> => page.evaluate(async () => ((await (await fetch('/api/bundsh-themes/state')).json()) as { data: { choice: Choice } }).data.choice)
    const until = async (check: (now: Choice) => boolean): Promise<Choice> => {
      for (let i = 0; i < 200; i++) {
        const now = await choice()
        if (check(now)) return now
        await Bun.sleep(50)
      }
      throw new Error(`Never saved: ${JSON.stringify(await choice())}`)
    }
    const colors = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255]]
    const file = { name: 'moving.png', mimeType: 'image/png', buffer: moving(500, 300, colors) }
    await page.getByLabel('Picture for the page').setInputFiles(file)
    const { picture } = await until(now => now.page === 'picture')
    // Five frames of 100 ms at 10 a second, small enough for the limits.
    expect(picture?.atlas).toMatchObject({ frames: 5, fps: 10 })
    expect((picture?.atlas?.width ?? 0) * (picture?.atlas?.height ?? 0)).toBeLessThanOrEqual(384 * 216)
    const pixels = await page.evaluate(async ({ id, atlas }) => {
      const image = await createImageBitmap(await (await fetch(`/api/bundsh-themes/background?id=${id}`)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D
      pen.drawImage(image, 0, 0)
      const { width, height, columns, frames } = atlas ?? { width: 1, height: 1, columns: 1, frames: 1 }
      return Array.from({ length: frames }, (_, i) => [...pen.getImageData((i % columns + 0.5) * width, (Math.floor(i / columns) + 0.5) * height, 1, 1).data].slice(0, 3).map((value): number => value > 127 ? 255 : 0))
    }, picture as NonNullable<Choice['picture']>)
    expect(pixels).toEqual(colors)

    // The sidebar has still pictures only.
    await page.getByLabel('Picture for the sidebar').setInputFiles(file)
    expect((await until(now => now.sidebar === 'picture')).sidebarPicture).toEqual({ id: expect.stringMatching(/^[a-f\d]{64}$/u) })
    await page.getByLabel('Picture for the page').setInputFiles({ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') })
    await page.getByRole('alert').getByText('A video cannot be a background').waitFor()
    await page.getByRole('button', { name: 'Reset' }).click()
    expect(await until(now => now.page === 'theme')).toEqual({ page: 'theme', sidebar: 'theme', motion: 'once' })
  })
}, 60_000)

test.concurrent.skipIf(process.platform === 'win32')('a built-in animation loops, resumes cleanly without a blank frame, and plays when switching from still to once', async () => {
  await inChrome(launch({ env: freshEnv() }), async (page, visit) => {
    const run = async (seconds: number): Promise<number> => {
      const before = await drawn(page)
      for (let i = 0; i < seconds; i++) await page.clock.runFor(1000)
      return await drawn(page) - before
    }
    const waitDrawn = async (): Promise<void> => {
      for (let i = 0; i < 100 && await drawn(page) === 0; i++) { await page.clock.runFor(50); await Bun.sleep(20) }
    }
    await post(page, 'choose', { choice: { page: 'animation', animation: 'tide', sidebar: 'page', motion: 'loop' } satisfies Choice })
    await visit()
    await waitDrawn()
    expect(await page.locator(`${layer} canvas`).count()).toBe(1)
    expect(await page.locator(`${layer} .bth-dots`).count()).toBe(1)
    // Advance past one full 4-second cycle (96 frames @ 24fps), go idle for 60s, then resume.
    expect(await run(5)).toBeGreaterThan(40)
    await run(60)
    expect(await run(2)).toBe(0)
    await page.mouse.move(320, 320)
    await Bun.sleep(300)
    await page.clock.runFor(100)
    const nonZeroAlpha = await page.evaluate((sel) => {
      const canvas = document.querySelector<HTMLCanvasElement>(`${sel} canvas`)
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return 0
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let count = 0
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) count++
      return count
    }, layer)
    expect(nonZeroAlpha).toBeGreaterThan(100)

    // Switching Still -> Play once must actually play frames instead of staying frozen.
    await page.getByText('Settings', { exact: true }).last().click()
    await page.getByText('Themes', { exact: true }).first().click()
    // Each has a canvas of its own, and draws on it, Still too, once the picture is loaded. That takes real time, not the clock's.
    const choose = async (motion: string): Promise<void> => {
      await page.locator(`${layer} canvas`).evaluate((canvas) => { canvas.setAttribute('data-before', '') })
      await page.locator('[role=group][aria-label="Motion"] button', { hasText: motion }).click()
      const next = page.locator(`${layer} canvas[data-drawn]:not([data-before])`)
      for (let i = 0; i < 300 && await next.count() === 0; i++) { await page.clock.runFor(50); await Bun.sleep(20) }
      expect(await next.count()).toBe(1)
    }
    await choose('Still')
    expect(await run(2)).toBe(0)
    await choose('Play once')
    expect(await run(2)).toBeGreaterThan(20)
  }, true)
}, 120_000)

test.concurrent.skipIf(process.platform === 'win32')('a still picture supports animated overlays with blur, idle pause, resume, and live strength updates', async () => {
  const stillPng = (width: number, height: number, [r, g, b]: number[]): Buffer => {
    const chunk = (type: string, data: Buffer): Buffer => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
      const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
      size.writeUInt32BE(data.length)
      sum.writeUInt32BE(crc32(body))
      return Buffer.concat([size, body, sum])
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(width, 0)
    head.writeUInt32BE(height, 4)
    head.set([8, 2], 8)
    const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: width }, () => Buffer.from([r ?? 0, g ?? 0, b ?? 0])))])
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))])
  }
  await inChrome(launch({ env: freshEnv() }), async (page) => {
    await page.getByText('Settings', { exact: true }).last().click()
    await page.getByText('Themes', { exact: true }).first().click()
    await page.getByLabel('Picture for the page').setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: stillPng(320, 180, [18, 24, 38]) })
    const overlayBtn = page.locator('[role=group][aria-label="Overlay"] button', { hasText: 'Rain' })
    await overlayBtn.waitFor()
    await overlayBtn.click()
    await page.locator('[role=group][aria-label="Motion"] button', { hasText: 'Keep moving' }).click()
    await page.getByLabel('Blur').fill('8')

    const overlayCanvas = page.locator(`${layer} canvas.bth-overlay`)
    await overlayCanvas.waitFor({ state: 'attached' })
    const bgDiv = page.locator(`${layer} > div`).first()
    for (let i = 0; i < 40; i++) {
      await page.clock.runFor(50)
      const blur = await bgDiv.evaluate(node => getComputedStyle(node).filter)
      if (blur.includes('blur(8px)')) break
      await Bun.sleep(20)
    }
    expect(await bgDiv.evaluate(node => getComputedStyle(node).filter)).toContain('blur(8px)')

    const snapshot = (): Promise<{ nonZero: number; sum: number }> => overlayCanvas.evaluate((node) => {
      const canvas = node as HTMLCanvasElement
      const ctx = canvas.getContext('2d')
      if (!ctx) return { nonZero: 0, sum: 0 }
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let nonZero = 0
      let sum = 0
      for (let i = 3; i < data.length; i += 4) {
        const a = data[i] ?? 0
        if (a > 0) {
          nonZero++
          sum += a * ((i >> 2) % 97)
        }
      }
      return { nonZero, sum }
    })

    for (let i = 0; i < 40 && (await snapshot()).nonZero === 0; i++) { await page.clock.runFor(100); await Bun.sleep(20) }
    const first = await snapshot()
    expect(first.nonZero).toBeGreaterThan(20)
    await page.clock.runFor(1000)
    const second = await snapshot()
    expect(second.nonZero).toBeGreaterThan(20)
    expect(second.sum).not.toBe(first.sum)

    // Adjusting Strength updates opacity without recreating the overlay canvas.
    await overlayCanvas.evaluate((node) => { node.setAttribute('data-test-same', '') })
    const initialOpacity = Number(await overlayCanvas.evaluate(node => getComputedStyle(node).opacity))
    expect(initialOpacity).toBeGreaterThan(0)
    await page.getByLabel('Strength').fill('20')
    for (let i = 0; i < 20; i++) {
      await page.clock.runFor(50)
      const now = Number(await overlayCanvas.evaluate(node => getComputedStyle(node).opacity))
      if (now < initialOpacity / 2) break
      await Bun.sleep(20)
    }
    expect(Number(await overlayCanvas.evaluate(node => getComputedStyle(node).opacity))).toBeLessThan(initialOpacity / 2)
    expect(await page.locator(`${layer} canvas.bth-overlay[data-test-same]`).count()).toBe(1)

    // Idle pause stops redrawing, and pointer movement resumes.
    await page.clock.runFor(61_000)
    const paused = await snapshot()
    await page.clock.runFor(2000)
    expect((await snapshot()).sum).toBe(paused.sum)
    await page.mouse.move(300, 300)
    await Bun.sleep(300)
    await page.clock.runFor(500)
    expect((await snapshot()).sum).not.toBe(paused.sum)
  }, true)
}, 120_000)

test.concurrent.skipIf(process.platform === 'win32')('Ink Lake keeps the 4K picture behind moving mist and reflected sunlight', async () => {
  const env = freshEnv()
  await inChrome(launch({ env }), async (page, visit) => {
    await page.setViewportSize({ width: 3440, height: 1440 })
    await post(page, 'select', { id: 'ink-lake' })
    await visit()
    const canvas = page.locator(`${layer} canvas`)
    const frame = () => canvas.evaluate(node => {
      const pen = (node as HTMLCanvasElement).getContext('2d')!
      const band = (x: number, y: number, width: number, height: number) => pen.getImageData(x, y, width, height).data.reduce((sum, byte, i) => i % 4 === 3 ? sum + byte * i : sum, 0)
      return {
        mist: band(0, 70, 120, 42), bridge: band(178, 120, 24, 3),
        left: band(0, 125, 64, 50), center: band(130, 136, 64, 40), right: band(256, 145, 64, 30),
      }
    })
    const first = await frame()
    expect(await canvas.evaluate(async node => {
      const image = new Image()
      image.src = getComputedStyle(node.parentElement!).backgroundImage.slice(5, -2)
      await image.decode()
      return [image.naturalWidth, image.naturalHeight, node.clientWidth, node.clientHeight]
    })).toEqual([3840, 2160, 3440, 1440])
    await page.clock.runFor(1000)
    const moving = await frame()
    expect(moving.mist).not.toBe(first.mist)
    for (const side of ['left', 'center', 'right'] as const) expect(moving[side]).not.toBe(first[side])
    expect(moving.bridge).toBe(0)
    // The browser reports the change in real time, which the test's clock does not move. The player listened first, so it has drawn its still frame by then.
    const calmed = await page.evaluateHandle(() => ({
      done: new Promise(resolve => matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', resolve, { once: true })),
    }))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await calmed.evaluate(async ({ done }) => { await done })
    const still = await frame()
    await page.clock.runFor(1000)
    expect(await frame()).toEqual(still)

    // Switching palettes replaces the canvas after the picture decodes.
    const dark = await canvas.elementHandle()
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.clock.runFor(500)
    await dark.waitForElementState('hidden')
    const light = await frame()
    expect(light.center).toBeGreaterThan(0)
    expect(light.mist).toBeGreaterThan(0)
    await page.clock.runFor(1000)
    expect(await frame()).toEqual(light)
    await post(page, 'select', { id: null })
    await visit()
    expect(await page.locator(layer).count()).toBe(0)
  }, true)
}, 90_000)
