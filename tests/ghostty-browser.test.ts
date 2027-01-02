import { expect, test } from 'bun:test'
import { chromium } from 'playwright-core'
import { freshEnv, launch, temp } from './helpers.ts'

interface Write { data: string; typed?: boolean; encoding?: string }

async function until(check: () => boolean, message: string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (!check()) {
    if (Date.now() > deadline) throw new Error(message)
    await Bun.sleep(20)
  }
}

// Use the host's Chrome. A browser download must never be part of the install.
test.concurrent.skipIf(process.platform === 'win32').each([
  ['this engine', false],
  ['an engine that only transports text', true],
])('Ghostty routes input through the Web UI to a real PTY: %s', async (_name, textOnly) => {
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  const cwd = temp()
  const app = launch({ cwd, env: freshEnv({ HOME: cwd, ZDOTDIR: cwd }) })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!
    const page = await browser.newPage({ viewport: { width: 2800, height: 920 }, locale: 'en-US' })
    const errors: string[] = []
    const writes: Write[] = []
    let output = ''
    page.on('pageerror', error => errors.push(error.message))
    page.on('websocket', socket => {
      socket.on('framesent', ({ payload }) => {
        const frame = payload.toString()
        if (!frame.includes('"type":"write"')) return
        const { value } = JSON.parse(frame)
        if (value?.type === 'write') writes.push(value)
      })
      socket.on('framereceived', ({ payload }) => {
        const frame = payload.toString()
        if (!frame.includes('"type":"output"')) return
        const { value } = JSON.parse(frame)
        if (value?.type === 'output') output += value.data
      })
    })
    await page.addInitScript(() => {
      // Use the same shortcut map on Linux CI and mimic a remote HTTP page.
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' })
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
      document.addEventListener('copy', event => {
        document.documentElement.dataset.copied = event.clipboardData?.getData('text/plain') ?? ''
        event.clipboardData?.clearData()
        event.preventDefault()
      })
    })
    if (textOnly) {
      // Hide the engine's method for bytes from the terminal, as if it did not exist.
      await page.route('**/ghostty/client.terminal.js*', async route => {
        const response = await route.fetch()
        const body = await response.text()
        expect(body).toContain('.writeBinary')
        await route.fulfill({ response, body: body.replaceAll('.writeBinary', '.missing') })
      })
    }
    await page.goto(url)
    await page.getByText('Select model', { exact: true }).first().waitFor()
    const later = page.getByText('Later', { exact: true })
    const input = page.locator('.gespenst textarea[data-terminal-input]')
    await page.keyboard.press('Control+Backquote')
    await Promise.race([input.waitFor({ state: 'attached' }), later.waitFor()])
    const onboarding = await later.isVisible()
    if (onboarding) {
      await later.click()
      if (!await input.count()) await page.keyboard.press('Control+Backquote')
    }
    await input.focus()
    await page.waitForFunction(() => document.activeElement?.matches('.gespenst textarea:read-write'))

    // Read in raw mode so neither echo nor UTF-8 conversion can hide an incorrect byte.
    // "u" and "l" turn UTF-8 mouse coordinates on and off.
    const command = String.raw`python3 -c 'import tty,os; tty.setraw(0); print("READY\x1b[?1000h\x1b[>11u\x1b[6n",flush=True); m={b"u":"\x1b[?1005h\x1b[6n",b"l":"\x1b[?1005l\x1b[6n"}; [print("bytes",b.hex()+m.get(b,""),flush=True) for b in (os.read(0,64) for _ in range(80))]'`
    await page.keyboard.insertText(command)
    await page.keyboard.press('Enter')
    await until(() => output.includes('bytes 1b5b'), 'The PTY did not receive the cursor position report')
    expect(writes.find(w => w.data === command)?.typed).toBe(true)
    const reply = writes.find(w => /^\x1b\[\d+;\d+R$/u.test(w.data))
    expect(reply).toBeDefined()
    expect(reply?.typed).toBeUndefined()

    const box = (await page.locator('.gespenst').boundingBox())!
    await page.mouse.click(box.x + 40, box.y + 80)
    await until(() => output.includes('bytes 1b5b4d20'), 'Missing legacy mouse press')
    const click = writes.find(w => w.data.startsWith('\x1b[M '))!
    expect(click.typed).toBe(true)
    expect(click.data.length).toBe(6)
    if (textOnly) expect(click.encoding).toBeUndefined()
    if (click.encoding === 'binary') {
      await page.mouse.click(box.x + box.width - 40, box.y + 80)
      await until(() => writes.some(w => w.data.startsWith('\x1b[M ') && w.data.charCodeAt(4) > 127), 'Missing wide mouse coordinate')
      const wide = writes.find(w => w.data.startsWith('\x1b[M ') && w.data.charCodeAt(4) > 127)!
      const hex = Buffer.from(wide.data, 'latin1').toString('hex')
      await until(() => output.includes(hex), 'The PTY received a different mouse coordinate')
    } else {
      // The press fits in one byte and the release does not. The program must still learn that the button is up.
      await page.mouse.move(box.x + 40, box.y + 80)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 40, box.y + 80)
      await page.mouse.up()
      await until(() => writes.some(w => w.data.startsWith('\x1b[M#\x7f')), 'Missing the release of a wide drag')
      const sent = writes.length
      await page.mouse.click(box.x + box.width - 40, box.y + 80)
      await Bun.sleep(100)
      expect(writes.slice(sent)).toEqual([])
      await page.mouse.move(box.x + 40, box.y + 80)
    }

    // With mode 1005 a wide coordinate is a character of two bytes, which a text-only engine transports too.
    const setUtf8 = async (on: boolean): Promise<void> => {
      const replies = () => writes.filter(w => /^\x1b\[\d+;\d+R$/u.test(w.data)).length
      const before = replies()
      await page.keyboard.insertText(on ? 'u' : 'l')
      // The terminal answers in order, so by then it knows the new mode.
      await until(() => replies() > before, 'The mouse mode did not change')
    }
    await setUtf8(true)
    let start = writes.length
    await page.mouse.click(box.x + box.width - 40, box.y + 80)
    const reports = () => writes.slice(start).filter(w => w.data.startsWith('\x1b[M'))
    await until(() => reports().length === 2, 'Missing a click with UTF-8 coordinates')
    expect(reports().map(w => [w.data[3], w.data.length, w.data.charCodeAt(4) > 127, w.typed, w.encoding]))
      .toEqual([[' ', 6, true, true, undefined], ['#', 6, true, undefined, undefined]])
    for (const { data } of reports()) {
      await until(() => output.includes(Buffer.from(data).toString('hex')), 'The PTY received different UTF-8 coordinates')
    }

    // The program saw this press, so it must also get the release, although that no longer fits after the change of the mode.
    const received = (hex: string) => output.split(hex).length
    const before = received('bytes 1b5b4d20')
    await page.mouse.down()
    // Otherwise the program can read the press and the "l" at once, and then it does not know the "l".
    await until(() => received('bytes 1b5b4d20') > before, 'The PTY did not receive the press')
    await setUtf8(false)
    start = writes.length
    await page.mouse.up()
    await until(() => reports().length === 1, 'A change of the mouse mode lost a release')
    expect(reports()[0]!.data.startsWith(click.encoding === 'binary' ? '\x1b[M#' : '\x1b[M#\x7f')).toBe(true)
    await page.mouse.move(box.x + 40, box.y + 80)

    await page.mouse.wheel(0, 30)
    const wheel = () => writes.find(w => w.data.startsWith('\x1b[Ma'))
    await until(() => wheel() !== undefined, 'Missing mouse wheel report')
    expect(wheel()?.typed).toBeUndefined()

    // A composition-aware keyboard may commit a character without a compositionend event.
    await input.evaluate(element => {
      element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, keyCode: 229, key: 'Process' }))
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '界' }))
      element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, keyCode: 229, key: 'Process' }))
    })
    await until(() => output.includes('e7958c'), 'The IME fallback did not reach the PTY')
    expect(writes.filter(w => w.data === '界').map(w => w.typed)).toEqual([true])

    // Kitty reports releases. A normal arrow is a positive control for the suppressed shortcut.
    // The release of a key that went down before the terminal had the focus is suppressed too.
    await input.evaluate(element => element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, code: 'ArrowDown', key: 'ArrowDown', keyCode: 40 })))
    await page.keyboard.press('Meta+ArrowUp')
    await page.keyboard.press('ArrowUp')
    await until(() => writes.some(w => w.data === '\x1b[1;1:3A'), 'Missing ArrowUp release')
    expect(writes.some(w => w.data === '\x1b[1;9:3A')).toBe(false)
    expect(writes.some(w => w.data === '\x1b[1;1:3B')).toBe(false)

    // A click takes the focus away for a moment. The program must still learn that a key held during it went up.
    await page.keyboard.down('ArrowLeft')
    await page.mouse.move(box.x + 40, box.y + 80)
    await page.mouse.down()
    await Bun.sleep(100)
    await page.keyboard.up('ArrowLeft')
    await page.mouse.up()
    await until(() => writes.some(w => w.data === '\x1b[1;1:3D'), 'A click lost the release of a held key')

    // With Cmd down, the repeats of a held key are shortcuts, but the program saw the key go down.
    await page.keyboard.down('ArrowRight')
    await page.keyboard.down('Meta')
    await page.keyboard.down('ArrowRight')
    await page.keyboard.up('Meta')
    await page.keyboard.up('ArrowRight')
    await until(() => writes.some(w => w.data === '\x1b[1;1:3C'), 'Cmd lost the release of a held key')

    // A key that is still down when the focus leaves is over. A later release belongs to another key press.
    await page.keyboard.down('ArrowDown')
    await input.evaluate(async element => {
      (element as HTMLElement).blur()
      // The terminal looks at the focus a moment later. Timers with the same delay run in order.
      await new Promise(done => setTimeout(done))
    })
    await page.keyboard.up('ArrowDown')
    await input.focus()
    await input.evaluate(element => element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, code: 'ArrowDown', key: 'ArrowDown', keyCode: 40 })))
    await page.keyboard.press('ArrowUp')
    expect(writes.some(w => w.data === '\x1b[1;1:3B')).toBe(false)

    await input.evaluate(element => element.dispatchEvent(new Event('dsh-terminal-select-all')))
    await page.keyboard.press('Control+Shift+C')
    expect(await page.locator('html').getAttribute('data-copied')).toContain('bytes 1b5b')

    // A failed lazy load must hand this same PTY back to the engine after reload.
    let blocked = false
    await page.route('**/ghostty/client.terminal.js*', route => {
      blocked = true
      return route.abort()
    })
    await page.reload()
    const fallback = page.locator('[data-sidebar-terminal] textarea[data-terminal-input]')
    await fallback.waitFor({ state: 'attached', timeout: 10000 })
    expect(blocked).toBe(true)
    expect(await input.count()).toBe(0)
    if (onboarding) await later.click()
    await page.locator('[data-sidebar-terminal] .xterm-rows').filter({ hasText: 'bytes 1b5b' }).waitFor({ timeout: 10000 })
    await fallback.focus()
    await page.keyboard.press('x')
    await until(() => output.includes('bytes 78'), 'The fallback did not reconnect to the running shell')
    expect(errors).toEqual([])
  } finally {
    await Promise.all([browser.close(), app.stop()])
  }
}, 90_000)
